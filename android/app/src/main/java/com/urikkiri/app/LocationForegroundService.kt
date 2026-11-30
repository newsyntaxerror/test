package com.urikkiri.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.Looper
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors

/**
 * 화면이 꺼지거나 앱이 백그라운드에 있어도 위치를 계속 보내 주는 포그라운드 서비스.
 * 표준 LocationManager(GPS·네트워크) 로 위치를 받아 Supabase RPC(friend_publish) 로 전송합니다.
 * 구글 플레이 서비스 없이 동작합니다.
 */
class LocationForegroundService : Service() {

    companion object {
        private const val TAG = "UrkkiriLoc"
        private const val CH_ID = "urikkiri_location"
        private const val NOTI_ID = 4323
        const val ACTION_START = "com.urikkiri.app.action.START"
        const val ACTION_STOP = "com.urikkiri.app.action.STOP"

        @Volatile
        var isRunning = false

        fun start(ctx: Context) {
            val i = Intent(ctx, LocationForegroundService::class.java).setAction(ACTION_START)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ctx.startForegroundService(i)
                } else {
                    ctx.startService(i)
                }
            } catch (e: Exception) {
                Log.w(TAG, "서비스 시작 실패", e)
            }
        }

        fun stop(ctx: Context) {
            try {
                ctx.stopService(Intent(ctx, LocationForegroundService::class.java))
            } catch (e: Exception) {
            }
        }
    }

    private lateinit var prefs: SharedPreferences
    private lateinit var lm: LocationManager
    private val exec = Executors.newSingleThreadExecutor()
    private var listening = false
    private var lastPostAt = 0L
    private var lastHistAt = 0L

    private val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            onFix(location)
        }

        override fun onProviderEnabled(provider: String) {}
        override fun onProviderDisabled(provider: String) {}

        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    }

    override fun onCreate() {
        super.onCreate()
        prefs = getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
        lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        createChannel()
        try {
            startInForeground(getString(R.string.noti_text))
        } catch (e: Exception) {
            Log.w(TAG, "포그라운드 전환 실패", e)
            stopSelf()
            return
        }
        isRunning = true
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            prefs.edit().putBoolean("enabled", false).apply()
            stopSelf()
            return START_NOT_STICKY
        }
        if (!prefs.getBoolean("enabled", false)) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!hasFineLocation()) {
            Log.w(TAG, "위치 권한 없음 — 서비스를 멈춥니다")
            stopSelf()
            return START_NOT_STICKY
        }
        if (prefs.getString("uid", "").isNullOrEmpty() || prefs.getString("secret", "").isNullOrEmpty()) {
            // 아직 웹앱 로그인 정보를 못 받았습니다.
            stopSelf()
            return START_NOT_STICKY
        }
        begin()
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        isRunning = false
        try {
            if (listening) lm.removeUpdates(listener)
        } catch (e: Exception) {
        }
        listening = false
        try {
            exec.shutdownNow()
        } catch (e: Exception) {
        }
        super.onDestroy()
    }

    /* ── 위치 수집 ── */

    private fun intervalMs(): Long = (prefs.getInt("interval", 10).coerceIn(10, 120) * 1000L).coerceAtLeast(15000L)

    private fun begin() {
        if (listening) return
        var ok = false
        try {
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, intervalMs(), 5f, listener, Looper.getMainLooper())
                ok = true
            }
        } catch (e: SecurityException) {
            Log.w(TAG, "GPS 권한 거부", e)
        } catch (e: Exception) {
        }
        try {
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, intervalMs(), 10f, listener, Looper.getMainLooper())
                ok = true
            }
        } catch (e: Exception) {
        }
        if (!ok) {
            try {
                lm.requestLocationUpdates(LocationManager.PASSIVE_PROVIDER, intervalMs(), 0f, listener, Looper.getMainLooper())
                ok = true
            } catch (e: Exception) {
            }
        }
        listening = ok
        pushKnownLocation()
    }

    private fun pushKnownLocation() {
        try {
            val best = listOf(
                LocationManager.GPS_PROVIDER,
                LocationManager.NETWORK_PROVIDER,
                LocationManager.PASSIVE_PROVIDER
            ).mapNotNull { p ->
                try {
                    lm.getLastKnownLocation(p)
                } catch (e: Exception) {
                    null
                }
            }.maxByOrNull { it.time }
            if (best != null) onFix(best) else updateNotification(getString(R.string.noti_text))
        } catch (e: Exception) {
        }
    }

    private fun onFix(loc: Location) {
        val now = System.currentTimeMillis()
        if (lastPostAt > 0 && now - lastPostAt < intervalMs()) return
        lastPostAt = now

        val acc: Double? = if (loc.hasAccuracy()) loc.accuracy.toDouble() else null
        val spd: Double? = if (loc.hasSpeed()) loc.speed * 3.6 else null
        val batt = batteryState()

        val body = JSONObject()
        body.put("p_user", prefs.getString("uid", ""))
        body.put("p_secret", prefs.getString("secret", ""))
        body.put("p_lat", loc.latitude)
        body.put("p_lng", loc.longitude)
        body.put("p_accuracy", acc ?: JSONObject.NULL)
        body.put("p_battery", batt.first ?: JSONObject.NULL)
        body.put("p_charging", batt.second)
        body.put("p_speed_kmh", spd ?: JSONObject.NULL)
        body.put("p_stay_since", JSONObject.NULL)

        val histDue = now - lastHistAt > 60_000L
        if (histDue) lastHistAt = now

        exec.execute {
            val ok = rpc("friend_publish", body)
            if (ok) {
                updateNotification(clock(now) + " 위치 전송됨" + accuracyText(acc))
            } else {
                updateNotification("전송하지 못했어요 — 인터넷·로그인을 확인해 주세요")
            }
            if (ok && histDue) {
                val h = JSONObject()
                h.put("p_user", prefs.getString("uid", ""))
                h.put("p_secret", prefs.getString("secret", ""))
                h.put("p_lat", loc.latitude)
                h.put("p_lng", loc.longitude)
                h.put("p_accuracy", acc ?: JSONObject.NULL)
                h.put("p_speed_kmh", spd ?: JSONObject.NULL)
                h.put("p_stay_since", JSONObject.NULL)
                h.put("p_recorded_at", isoTime(now))
                rpc("friend_log_point", h)
            }
        }
    }

    /* ── 서버 전송 ── */

    private fun rpc(fn: String, body: JSONObject): Boolean {
        val base = prefs.getString("url", "").orEmpty().trim().trimEnd('/')
        val key = prefs.getString("key", "").orEmpty().trim()
        if (base.isEmpty() || key.isEmpty()) return false
        var conn: HttpURLConnection? = null
        return try {
            val c = URL("$base/rest/v1/rpc/$fn").openConnection() as HttpURLConnection
            conn = c
            c.requestMethod = "POST"
            c.connectTimeout = 15000
            c.readTimeout = 15000
            c.doOutput = true
            c.setRequestProperty("apikey", key)
            c.setRequestProperty("Authorization", "Bearer $key")
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            c.outputStream.use { out -> out.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            if (code !in 200..299) {
                val msg = try {
                    c.errorStream?.bufferedReader()?.use { it.readText() }
                } catch (e: Exception) {
                    null
                }
                Log.w(TAG, "rpc $fn → $code ${msg.orEmpty().take(200)}")
            }
            code in 200..299
        } catch (e: Exception) {
            Log.w(TAG, "rpc $fn 실패", e)
            false
        } finally {
            try {
                conn?.disconnect()
            } catch (e: Exception) {
            }
        }
    }

    private fun batteryState(): Pair<Int?, Boolean> {
        var pct: Int? = null
        var charging = false
        try {
            val bm = getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            val v = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            if (v in 0..100) pct = v
        } catch (e: Exception) {
        }
        try {
            val i = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val st = i?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            charging = st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL
        } catch (e: Exception) {
        }
        return pct to charging
    }

    private fun hasFineLocation(): Boolean =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    /* ── 알림 ── */

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CH_ID) == null) {
            val ch = NotificationChannel(CH_ID, getString(R.string.noti_channel), NotificationManager.IMPORTANCE_LOW)
            ch.description = getString(R.string.noti_text)
            ch.setShowBadge(false)
            nm.createNotificationChannel(ch)
        }
    }

    private fun startInForeground(text: String) {
        val n = buildNotification(text)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTI_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else {
            startForeground(NOTI_ID, n)
        }
    }

    private fun buildNotification(text: String): Notification {
        val open = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = PendingIntent.getService(
            this, 1,
            Intent(this, LocationForegroundService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CH_ID)
        } else {
            Notification.Builder(this)
        }
        return b
            .setContentTitle(getString(R.string.noti_title))
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_pin)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setContentIntent(open)
            .addAction(
                Notification.Action.Builder(
                    android.R.drawable.ic_menu_close_clear_cancel,
                    getString(R.string.noti_stop),
                    stopIntent
                ).build()
            )
            .build()
    }

    private fun updateNotification(text: String) {
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTI_ID, buildNotification(text))
        } catch (e: Exception) {
        }
    }

    private fun clock(t: Long): String = SimpleDateFormat("HH:mm:ss", Locale.KOREA).format(Date(t))

    private fun accuracyText(acc: Double?): String =
        if (acc == null) "" else " · 정확도 ±" + Math.round(acc) + "m"

    private fun isoTime(t: Long): String {
        val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        f.timeZone = TimeZone.getTimeZone("UTC")
        return f.format(Date(t))
    }
}
