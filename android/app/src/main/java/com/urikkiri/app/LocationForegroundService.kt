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
import org.json.JSONArray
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
 *
 * v24 — 실시간 이동 개선
 *  · 전송 간격을 '이동 중 3초 / 정지 중 20초'로 나눴습니다. (v23은 15~20초 고정 → 핀이 15초씩 튐)
 *  · GPS 가 속도를 안 주면 이전 좌표와의 거리·시간으로 계산합니다(평활 포함).
 *  · 체류(5분 이상 같은 자리) 판정을 네이티브에서도 해서 p_stay_since 를 보냅니다.
 *  · 전송에 성공하면 Realtime REST broadcast 로 "새 위치 있음" 신호(sig-{내id})만 쏩니다.
 *    (좌표는 신호에 담지 않습니다 — v21부터 지켜온 규칙 그대로)
 */
class LocationForegroundService : Service() {

    companion object {
        private const val TAG = "UrkkiriLoc"
        private const val CH_ID = "urikkiri_location"
        private const val NOTI_ID = 4323
        const val ACTION_START = "com.urikkiri.app.action.START"
        const val ACTION_STOP = "com.urikkiri.app.action.STOP"

        private const val STAY_RADIUS_M = 60.0      // 같은 장소로 보는 반경(웹앱과 동일)
        private const val MOVE_KMH = 2.0            // 이 속도 이상이면 '이동 중'
        private const val IDLE_POST_MS = 20000L     // 정지 중 하트비트
        private const val MAX_POST_MS = 5000L       // 이동 중 최대 전송 간격
        private const val SLOW_AFTER_MS = 180000L   // 3분 넘게 안 움직이면 위치 요청을 느리게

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
    private var slowMode = false

    private var lastPostAt = 0L
    private var lastHistAt = 0L
    private var lastFixAt = 0L
    private var lastLat = Double.NaN
    private var lastLng = Double.NaN
    private var smoothKmh = 0.0
    private var moveFixes = 0
    private var staySince: String? = null
    private var stayLat = Double.NaN
    private var stayLng = Double.NaN
    private var lastSignalAt = 0L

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

    /** 서버로 보내는 간격 — 이동 중 3초(설정값) / 정지 중 20초. */
    private fun moveIntervalMs(): Long =
        (prefs.getInt("interval", 3).coerceIn(2, 10) * 1000L).coerceAtMost(MAX_POST_MS)

    /** OS 에 위치를 물어보는 간격. 오래 멈춰 있으면 느리게(배터리) 받습니다. */
    private fun requestIntervalMs(): Long = if (slowMode) 10000L else 2000L

    private fun begin() {
        if (listening) return
        requestUpdates()
        pushKnownLocation()
    }

    /** 현재 모드(빠름/느림)에 맞춰 위치 요청을 다시 겁니다. */
    private fun requestUpdates() {
        try {
            if (listening) lm.removeUpdates(listener)
        } catch (e: Exception) {
        }
        listening = false
        val every = requestIntervalMs()
        var ok = false
        try {
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, every, 0f, listener, Looper.getMainLooper())
                ok = true
            }
        } catch (e: SecurityException) {
            Log.w(TAG, "GPS 권한 거부", e)
        } catch (e: Exception) {
        }
        try {
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, every * 2, 5f, listener, Looper.getMainLooper())
                ok = true
            }
        } catch (e: Exception) {
        }
        if (!ok) {
            try {
                lm.requestLocationUpdates(LocationManager.PASSIVE_PROVIDER, every, 0f, listener, Looper.getMainLooper())
                ok = true
            } catch (e: Exception) {
            }
        }
        listening = ok
    }

    private fun setSlowMode(slow: Boolean) {
        if (slowMode == slow) return
        slowMode = slow
        requestUpdates()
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

    private fun distanceMeters(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
        val r = 6371000.0
        val p1 = Math.toRadians(lat1)
        val p2 = Math.toRadians(lat2)
        val dp = Math.toRadians(lat2 - lat1)
        val dl = Math.toRadians(lng2 - lng1)
        val a = Math.sin(dp / 2) * Math.sin(dp / 2) +
            Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2)
        return 2 * r * Math.asin(Math.min(1.0, Math.sqrt(a)))
    }

    private fun onFix(loc: Location) {
        val now = System.currentTimeMillis()
        val lat = loc.latitude
        val lng = loc.longitude

        /* 1) 이동 거리·시간 — 속도가 없을 때 계산에 씁니다 */
        val d = if (!lastLat.isNaN() && lastFixAt > 0) distanceMeters(lastLat, lastLng, lat, lng) else 0.0
        val dt = if (lastFixAt > 0) (now - lastFixAt) / 1000.0 else 0.0
        val moved = d >= 2.0
        if (moved || lastLat.isNaN()) {
            lastLat = lat
            lastLng = lng
            lastFixAt = now
        }

        /* 2) 속도 — GPS 값 우선, 없으면 거리/시간. 튀는 값은 버립니다. */
        var raw: Double? = if (loc.hasSpeed() && loc.speed >= 0f) loc.speed * 3.6 else null
        if ((raw == null || raw < MOVE_KMH) && moved && dt in 0.8..120.0) {
            val calc = d / dt * 3.6
            if (calc <= 220) raw = calc
        }
        smoothKmh = when {
            raw == null -> if (moved) smoothKmh else 0.0
            raw < 1.2 -> 0.0
            else -> if (smoothKmh <= 0.0) raw else smoothKmh * 0.45 + raw * 0.55
        }
        smoothKmh = smoothKmh.coerceIn(0.0, 160.0)
        if (!moved && lastFixAt > 0 && now - lastFixAt > 8000) smoothKmh = 0.0

        /* 3) 체류 판정 — 웹앱과 같은 규칙(반경 60m, 이동이 두 번 잡히면 끊김) */
        val moving = smoothKmh >= MOVE_KMH
        if (moving) {
            moveFixes += 1
            if (staySince == null || moveFixes >= 2) {
                staySince = null
                stayLat = lat
                stayLng = lng
            }
        } else {
            moveFixes = 0
            if (staySince == null || stayLat.isNaN()) {
                staySince = isoTime(now)
                stayLat = lat
                stayLng = lng
            } else if (distanceMeters(stayLat, stayLng, lat, lng) > STAY_RADIUS_M) {
                staySince = isoTime(now)
                stayLat = lat
                stayLng = lng
            }
        }

        /* 4) 오래 멈춰 있으면 위치 요청을 느리게(배터리) */
        setSlowMode(!moving && lastFixAt > 0 && now - lastFixAt > SLOW_AFTER_MS)

        /* 5) 서버 전송 — 이동 중 3초, 정지 중 20초 */
        val gap = if (moving) moveIntervalMs() else IDLE_POST_MS
        if (lastPostAt > 0 && now - lastPostAt < gap) return
        lastPostAt = now

        val acc: Double? = if (loc.hasAccuracy()) loc.accuracy.toDouble() else null
        val batt = batteryState()

        val body = JSONObject()
        body.put("p_user", prefs.getString("uid", ""))
        body.put("p_secret", prefs.getString("secret", ""))
        body.put("p_lat", lat)
        body.put("p_lng", lng)
        body.put("p_accuracy", acc ?: JSONObject.NULL)
        body.put("p_battery", batt.first ?: JSONObject.NULL)
        body.put("p_charging", batt.second)
        body.put("p_speed_kmh", if (smoothKmh > 0) smoothKmh else JSONObject.NULL)
        body.put("p_stay_since", staySince ?: JSONObject.NULL)

        val histDue = now - lastHistAt > 60_000L
        if (histDue) lastHistAt = now

        exec.execute {
            val ok = rpc("friend_publish", body)
            if (ok) {
                updateNotification(clock(now) + " 위치 전송됨" + speedText() + accuracyText(acc))
                /* 친구 앱이 즉시 새 위치를 받아가도록 '신호'만 쏩니다(좌표 없음) */
                if (now - lastSignalAt > 2500) {
                    lastSignalAt = now
                    signal("sig-" + prefs.getString("uid", ""))
                }
            } else {
                updateNotification("전송하지 못했어요 — 인터넷·로그인을 확인해 주세요")
            }
            if (ok && histDue) {
                val h = JSONObject()
                h.put("p_user", prefs.getString("uid", ""))
                h.put("p_secret", prefs.getString("secret", ""))
                h.put("p_lat", lat)
                h.put("p_lng", lng)
                h.put("p_accuracy", acc ?: JSONObject.NULL)
                h.put("p_speed_kmh", if (smoothKmh > 0) smoothKmh else JSONObject.NULL)
                h.put("p_stay_since", staySince ?: JSONObject.NULL)
                h.put("p_recorded_at", isoTime(now))
                rpc("friend_log_point", h)
            }
        }
    }

    /* ── 서버 전송 ── */

    private fun baseUrl(): String = prefs.getString("url", "").orEmpty().trim().trimEnd('/')
    private fun apiKey(): String = prefs.getString("key", "").orEmpty().trim()

    private fun post(path: String, body: String): Boolean {
        val base = baseUrl()
        val key = apiKey()
        if (base.isEmpty() || key.isEmpty()) return false
        var conn: HttpURLConnection? = null
        return try {
            val c = URL("$base$path").openConnection() as HttpURLConnection
            conn = c
            c.requestMethod = "POST"
            c.connectTimeout = 12000
            c.readTimeout = 12000
            c.doOutput = true
            c.setRequestProperty("apikey", key)
            c.setRequestProperty("Authorization", "Bearer $key")
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            c.outputStream.use { out -> out.write(body.toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            if (code !in 200..299) {
                val msg = try {
                    c.errorStream?.bufferedReader()?.use { it.readText() }
                } catch (e: Exception) {
                    null
                }
                Log.w(TAG, "post $path → $code ${msg.orEmpty().take(200)}")
            }
            code in 200..299
        } catch (e: Exception) {
            Log.w(TAG, "post $path 실패", e)
            false
        } finally {
            try {
                conn?.disconnect()
            } catch (e: Exception) {
            }
        }
    }

    private fun rpc(fn: String, body: JSONObject): Boolean = post("/rest/v1/rpc/$fn", body.toString())

    /**
     * Realtime REST broadcast — "새 위치 있음" 신호만 보냅니다.
     * 실패해도 웹앱의 4초 갱신이 있으므로 조용히 넘어갑니다.
     */
    private fun signal(topic: String) {
        if (topic.endsWith("-") || topic.length < 6) return
        try {
            val msg = JSONObject()
                .put("topic", topic)
                .put("event", "loc")
                .put("payload", JSONObject().put("n", System.currentTimeMillis() / 1000))
            val body = JSONObject().put("messages", JSONArray().put(msg))
            post("/realtime/v1/api/broadcast", body.toString())
        } catch (e: Exception) {
            Log.w(TAG, "신호 전송 실패", e)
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

    private fun speedText(): String =
        if (smoothKmh >= MOVE_KMH) " · " + Math.round(smoothKmh) + "km/h" else ""

    private fun accuracyText(acc: Double?): String =
        if (acc == null) "" else " · 정확도 ±" + Math.round(acc) + "m"

    private fun isoTime(t: Long): String {
        val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        f.timeZone = TimeZone.getTimeZone("UTC")
        return f.format(Date(t))
    }
}
