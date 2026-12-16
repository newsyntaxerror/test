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
import android.os.Handler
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
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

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
 *
 * v25 — 16시간 멈춤 버그 수정
 *  · (원인) 위치 콜백(onLocationChanged)이 올 때만 전송해서, 실내·절전(Doze)·콜백 누락 시
 *    전송이 영영 끊겼습니다. 폰은 움직이는데 친구 화면에는 새벽 이후 위치가 그대로 남았습니다.
 *  · (수정) 30초마다 도는 강제 하트비트(ScheduledExecutorService)를 넣었습니다.
 *    마지막 전송 시도(lastPostAt)가 40초 넘게 지났고 마지막 좌표가 있으면, 그 좌표로
 *    friend_publish(배터리 포함)를 다시 보내고 알림 시각을 갱신합니다.
 *    하트비트는 새 위치가 아니므로 friend_log_point(동선 기록)는 남기지 않습니다.
 *  · 위치 요청이 풀렸으면(권한·제공자 예외) 하트비트가 다시 겁니다. 재등록이 실패해도
 *    listening 상태가 어긋나지 않게 정리했고, 전송이 밀릴 때 큐가 무한히 쌓이지 않게 막았습니다.
 *
 * v25 — 앱이 꺼져 있어도 새 채팅·콕 알림
 *  · 같은 30초 하트비트에서 friend_feed(새 1:1 메시지)와 poke_poll(새 콕)을 확인합니다.
 *  · 앱이 화면 앞에 있으면(MainActivity.isForeground) OS 알림은 띄우지 않고 기준값만 갱신합니다.
 *  · 처음 확인 때는 기존 메시지·콕을 알림으로 띄우지 않고 기준만 잡습니다.
 *  · 📍 콕은 '위치 업데이트 요청'으로 보고 알림을 띄운 뒤 지금 위치를 한 번 바로 보냅니다.
 */
class LocationForegroundService : Service() {

    companion object {
        private const val TAG = "UrkkiriLoc"
        private const val CH_ID = "urikkiri_location"
        private const val CH_ALERT = "urikkiri_alert"   // v25 — 새 채팅·콕 헤드업 알림
        private const val NOTI_ID = 4323
        private const val NOTI_ALERT_CHAT = 6000        // +친구 id 해시(친구당 하나로 갱신)
        private const val NOTI_ALERT_POKE = 7000        // +콕 id(콕마다 따로 쌓임)
        const val ACTION_START = "com.urikkiri.app.action.START"
        const val ACTION_STOP = "com.urikkiri.app.action.STOP"

        private const val STAY_RADIUS_M = 60.0      // 같은 장소로 보는 반경(웹앱과 동일)
        private const val MOVE_KMH = 2.0            // 이 속도 이상이면 '이동 중'
        private const val IDLE_POST_MS = 20000L     // 정지 중 하트비트
        private const val MAX_POST_MS = 5000L       // 이동 중 최대 전송 간격
        private const val SLOW_AFTER_MS = 180000L   // 3분 넘게 안 움직이면 위치 요청을 느리게

        /* v25 — 콜백이 끊겨도 전송이 멈추지 않게 하는 강제 하트비트 */
        private const val BEAT_TICK_MS = 30_000L    // 30초마다 점검
        private const val BEAT_GAP_MS = 40_000L     // 마지막 전송 시도 후 40초 넘으면 재전송
        private const val SPEED_FRESH_MS = 30_000L  // 좌표가 이보다 오래됐으면 속도는 '모름'
        private const val MAX_PENDING_POSTS = 4     // 전송이 밀려도 큐가 무한히 쌓이지 않게
        private const val POKE_LOCATION_REQ = "📍"   // 이 콕은 '위치 업데이트 요청'으로 봅니다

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
                // Android 12+ 백그라운드 시작 제한 등 — 앱이 죽지 않게 여기서 막습니다.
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
    private var beat: ScheduledExecutorService? = null
    private val mainHandler by lazy { Handler(Looper.getMainLooper()) }
    private val pendingPosts = AtomicInteger(0)
    private var listening = false
    private var slowMode = false

    private var lastPostAt = 0L
    private var lastHistAt = 0L
    private var lastFixAt = 0L
    private var lastLat = Double.NaN
    private var lastLng = Double.NaN
    private var lastAcc: Double? = null
    private var smoothKmh = 0.0
    private var moveFixes = 0
    private var staySince: String? = null
    private var stayLat = Double.NaN
    private var stayLng = Double.NaN
    private var lastSignalAt = 0L
    private var pollBusy = false          // 새 채팅·콕 확인이 이미 돌고 있는지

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
        createAlertChannel()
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
        try {
            begin()
        } catch (e: Exception) {
            Log.w(TAG, "위치 수집 시작 실패", e)
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        isRunning = false
        try {
            beat?.shutdownNow()
        } catch (e: Exception) {
        }
        beat = null
        try {
            mainHandler.removeCallbacksAndMessages(null)
        } catch (e: Exception) {
        }
        try {
            lm.removeUpdates(listener)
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
        if (!listening) {
            requestUpdates()
            pushKnownLocation()
        }
        startBeat()
    }

    private fun startBeat() {
        if (beat != null) return
        try {
            val s = Executors.newSingleThreadScheduledExecutor()
            beat = s
            // 스케줄러는 깨우기만 하고, 실제 점검은 서비스 메인 스레드에서 합니다(상태 경합 방지).
            s.scheduleWithFixedDelay({
                try {
                    mainHandler.post { heartbeatTick() }
                } catch (e: Exception) {
                    Log.w(TAG, "하트비트 예약 실패", e)
                }
            }, BEAT_TICK_MS, BEAT_TICK_MS, TimeUnit.MILLISECONDS)
        } catch (e: Exception) {
            Log.w(TAG, "하트비트 스케줄러 시작 실패", e)
        }
    }

    /**
     * 30초마다 도는 강제 하트비트.
     * 위치 콜백이 끊겨도 마지막 좌표로 계속 전송해 '새벽 이후 멈춤'을 막습니다.
     * (새 위치가 아니므로 friend_log_point 는 남기지 않습니다)
     */
    private fun heartbeatTick() {
        if (!isRunning) return
        try {
            if (prefs.getString("uid", "").isNullOrEmpty() || prefs.getString("secret", "").isNullOrEmpty()) return
            if (!hasFineLocation()) return

            // v25 — 새 채팅·콕이 왔는지도 30초마다 확인해 상단 알림을 띄웁니다(앱이 뒤에 있을 때만).
            pollAlerts()

            // 위치 요청이 풀렸으면 다시 겁니다(제공자 재시작·권한 예외 뒤 복구).
            if (!listening) requestUpdates()

            val now = System.currentTimeMillis()
            if (lastLat.isNaN() || lastLng.isNaN()) {
                // 아직 좌표가 한 번도 안 들어왔습니다 — 마지막 알려진 위치로 한 번 시도.
                pushKnownLocation()
                return
            }
            if (lastPostAt > 0 && now - lastPostAt < BEAT_GAP_MS) return

            lastPostAt = now
            val batt = batteryState()
            val fresh = lastFixAt > 0 && now - lastFixAt < SPEED_FRESH_MS
            val body = publishBody(
                lastLat, lastLng, lastAcc, batt,
                if (fresh) smoothKmh else 0.0,
                staySince
            )
            val at = now
            enqueue(Runnable {
                val ok = rpc("friend_publish", body)
                if (ok) {
                    updateNotification(clock(at) + " 위치 전송됨(마지막 위치)")
                    signalIfDue(at)
                } else {
                    updateNotification("전송하지 못했어요 — 인터넷·로그인을 확인해 주세요")
                }
            })
        } catch (e: Exception) {
            Log.w(TAG, "하트비트 점검 실패", e)
        }
    }

    /* ── v25: 새 채팅·콕 → 상단(헤드업) 알림 ─────────────────────────
       앱이 뒤에 있거나 화면이 꺼져 있어도 오도록 서비스가 30초마다 직접 확인합니다.
       앱이 앞에 있으면 웹앱이 이미 카톡식 배너를 띄우므로 OS 알림은 건너뜁니다.
       기준값(마지막 메시지 시각·마지막 콕 id)은 SharedPreferences 에 남기고,
       첫 확인 때는 기존 메시지·콕을 알림으로 띄우지 않고 기준만 잡습니다. */

    private fun pollAlerts() {
        if (pollBusy) return
        val uid = prefs.getString("uid", "").orEmpty()
        val sec = prefs.getString("secret", "").orEmpty()
        if (uid.isEmpty() || sec.isEmpty()) return

        // 다른 계정으로 로그인했으면 기준값을 버리고 새로 잡습니다(남의 메시지를 알림으로 띄우지 않게).
        if (prefs.getString("alert_uid", "") != uid) {
            prefs.edit()
                .putString("alert_uid", uid)
                .remove("alert_feed_init")
                .remove("alert_msg_at")
                .remove("alert_poke_max")
                .apply()
        }

        pollBusy = true
        val ok = enqueue(Runnable {
            try {
                checkFeed(uid, sec)
                checkPokes(uid, sec)
            } catch (e: Exception) {
                Log.w(TAG, "새 메시지·콕 확인 실패", e)
            } finally {
                mainHandler.post { pollBusy = false }
            }
        })
        if (!ok) pollBusy = false
    }

    /** friend_feed — 친구별 마지막 메시지가 내가 보낸 것이 아니고 새로 왔으면 알림 */
    private fun checkFeed(uid: String, sec: String) {
        val out = rpcJson("friend_feed", JSONObject().put("p_user", uid).put("p_secret", sec)) ?: return
        val friends = out.optJSONArray("friends") ?: return

        val first = !prefs.getBoolean("alert_feed_init", false)
        val seen = try {
            JSONObject(prefs.getString("alert_msg_at", "{}").orEmpty().ifEmpty { "{}" })
        } catch (e: Exception) {
            JSONObject()
        }
        var changed = false

        for (i in 0 until friends.length()) {
            val f = friends.optJSONObject(i) ?: continue
            val fid = f.optString("user_id")
            if (fid.isEmpty()) continue
            val at = f.optString("last_message_at")
            if (at.isEmpty() || at == "null") continue
            val fromMe = f.optBoolean("last_from_me", true)
            val nick = f.optString("nickname").ifBlank { "친구" }
            val body = f.optString("last_message")
            val before = seen.optString(fid, "")

            if (!first && !fromMe && body.isNotEmpty() && at > before) {
                showAlert(
                    NOTI_ALERT_CHAT + (fid.hashCode() and 0x3FF),
                    nick,
                    trimBody(body)
                )
            }
            if (before.isEmpty() || at > before) {
                seen.put(fid, at)
                changed = true
            }
        }

        if (changed) prefs.edit().putString("alert_msg_at", seen.toString()).apply()
        if (first) prefs.edit().putBoolean("alert_feed_init", true).apply()
    }

    /** poke_poll — 아직 확인하지 않은 새 콕이 있으면 알림 (📍는 위치 요청으로 처리) */
    private fun checkPokes(uid: String, sec: String) {
        val rows = rpcArray("poke_poll", JSONObject().put("p_user", uid).put("p_secret", sec)) ?: return
        val seenMax = prefs.getLong("alert_poke_max", -1L)
        val first = seenMax < 0
        var maxNow = seenMax

        for (i in 0 until rows.length()) {
            val p = rows.optJSONObject(i) ?: continue
            val id = p.optLong("id", 0L)
            if (id <= 0L) continue
            if (id > maxNow) maxNow = id
            if (first || id <= seenMax) continue

            val nick = p.optString("nickname").ifBlank { "친구" }
            val emoji = p.optString("emoji").ifBlank { "👋" }
            if (emoji == POKE_LOCATION_REQ) {
                showAlert(
                    NOTI_ALERT_POKE + (id % 900L).toInt(),
                    "📍 위치 요청",
                    nick + "님이 내 위치 업데이트를 요청했어요!"
                )
                // 요청이 왔으면 지금 위치를 바로 한 번 보냅니다.
                mainHandler.post { try { pushKnownLocation() } catch (e: Exception) {} }
            } else {
                showAlert(
                    NOTI_ALERT_POKE + (id % 900L).toInt(),
                    nick + "님의 콕",
                    emoji + " 콕 찔렀어요 — 지도에서 확인해 보세요"
                )
            }
        }

        if (maxNow != seenMax) prefs.edit().putLong("alert_poke_max", maxNow).apply()
    }

    private fun trimBody(body: String): String {
        val one = body.replace("\n", " ").trim()
        return if (one.length > 120) one.take(120) + "…" else one
    }

    /** 앱이 화면 앞에 있으면 띄우지 않습니다(웹앱 배너와 중복 방지). */
    private fun showAlert(id: Int, title: String, text: String) {
        if (MainActivity.isForeground) return
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(id, buildAlertNotification(title, text))
        } catch (e: Exception) {
            Log.w(TAG, "알림 표시 실패", e)
        }
    }

    /** 현재 모드(빠름/느림)에 맞춰 위치 요청을 다시 겁니다. 실패해도 listening 은 실제 상태를 따릅니다. */
    private fun requestUpdates() {
        try {
            lm.removeUpdates(listener)
        } catch (e: Exception) {
        }
        listening = false
        val every = requestIntervalMs()
        var ok = register(LocationManager.GPS_PROVIDER, every, 0f)
        ok = register(LocationManager.NETWORK_PROVIDER, every * 2, 5f) || ok
        if (!ok) ok = register(LocationManager.PASSIVE_PROVIDER, every, 0f)
        listening = ok
        if (!ok) Log.w(TAG, "위치 요청을 걸지 못했습니다 — 하트비트로 마지막 좌표를 계속 보냅니다")
    }

    private fun register(provider: String, minTime: Long, minDistance: Float): Boolean {
        val enabled = try {
            lm.isProviderEnabled(provider)
        } catch (e: Exception) {
            false
        }
        if (!enabled) return false
        return try {
            lm.requestLocationUpdates(provider, minTime, minDistance, listener, Looper.getMainLooper())
            true
        } catch (e: SecurityException) {
            Log.w(TAG, "$provider 권한 거부", e)
            false
        } catch (e: Exception) {
            Log.w(TAG, "$provider 등록 실패", e)
            false
        }
    }

    private fun setSlowMode(slow: Boolean) {
        if (slowMode == slow) return
        if (!isRunning) return
        slowMode = slow
        try {
            requestUpdates()
        } catch (e: Exception) {
            // 재등록이 실패해도 서비스는 계속 살아 있게 두고, 하트비트가 다시 시도합니다.
            Log.w(TAG, "위치 요청 재등록 실패", e)
            listening = false
        }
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
        lastAcc = acc
        val batt = batteryState()
        val body = publishBody(lat, lng, acc, batt, smoothKmh, staySince)

        val histDue = now - lastHistAt > 60_000L
        if (histDue) lastHistAt = now
        val hist: JSONObject? = if (histDue) {
            JSONObject()
                .put("p_user", prefs.getString("uid", ""))
                .put("p_secret", prefs.getString("secret", ""))
                .put("p_lat", lat)
                .put("p_lng", lng)
                .put("p_accuracy", acc ?: JSONObject.NULL)
                .put("p_speed_kmh", if (smoothKmh > 0) smoothKmh else JSONObject.NULL)
                .put("p_stay_since", staySince ?: JSONObject.NULL)
                .put("p_recorded_at", isoTime(now))
        } else null

        enqueue(Runnable {
            val ok = rpc("friend_publish", body)
            if (ok) {
                updateNotification(clock(now) + " 위치 전송됨" + speedText() + accuracyText(acc))
                /* 친구 앱이 즉시 새 위치를 받아가도록 '신호'만 쏩니다(좌표 없음) */
                signalIfDue(now)
            } else {
                updateNotification("전송하지 못했어요 — 인터넷·로그인을 확인해 주세요")
            }
            if (ok && hist != null) rpc("friend_log_point", hist)
        })
    }

    /** friend_publish 본문 — 실시간 전송과 하트비트가 같은 형식을 씁니다. */
    private fun publishBody(
        lat: Double,
        lng: Double,
        acc: Double?,
        batt: Pair<Int?, Boolean>,
        speedKmh: Double,
        stay: String?
    ): JSONObject = JSONObject()
        .put("p_user", prefs.getString("uid", ""))
        .put("p_secret", prefs.getString("secret", ""))
        .put("p_lat", lat)
        .put("p_lng", lng)
        .put("p_accuracy", acc ?: JSONObject.NULL)
        .put("p_battery", batt.first ?: JSONObject.NULL)
        .put("p_charging", batt.second)
        .put("p_speed_kmh", if (speedKmh > 0) speedKmh else JSONObject.NULL)
        .put("p_stay_since", stay ?: JSONObject.NULL)

    /** 전송 작업을 한 줄로 세워 실행합니다. 밀린 작업이 무한히 쌓이지 않게 상한을 둡니다. */
    private fun enqueue(task: Runnable): Boolean {
        val n = pendingPosts.incrementAndGet()
        if (n > MAX_PENDING_POSTS) {
            pendingPosts.decrementAndGet()
            Log.w(TAG, "전송 대기 ${n}건 — 이번 전송은 건너뜁니다")
            return false
        }
        try {
            exec.execute {
                try {
                    task.run()
                } catch (e: Exception) {
                    Log.w(TAG, "전송 작업 실패", e)
                } finally {
                    pendingPosts.decrementAndGet()
                }
            }
        } catch (e: Exception) {
            pendingPosts.decrementAndGet()
            Log.w(TAG, "전송 작업 등록 실패", e)
            return false
        }
        return true
    }

    private fun signalIfDue(now: Long) {
        if (now - lastSignalAt <= 2500) return
        lastSignalAt = now
        signal("sig-" + prefs.getString("uid", ""))
    }

    /* ── 서버 전송 ── */

    private fun baseUrl(): String = prefs.getString("url", "").orEmpty().trim().trimEnd('/')
    private fun apiKey(): String = prefs.getString("key", "").orEmpty().trim()

    private fun post(path: String, body: String): Boolean = postRaw(path, body) != null

    /** 응답 본문까지 돌려주는 POST — 2xx 가 아니면 null. */
    private fun postRaw(path: String, body: String): String? {
        val base = baseUrl()
        val key = apiKey()
        if (base.isEmpty() || key.isEmpty()) return null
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
            if (code in 200..299) c.inputStream.bufferedReader().use { it.readText() } else null
        } catch (e: Exception) {
            Log.w(TAG, "post $path 실패", e)
            null
        } finally {
            try {
                conn?.disconnect()
            } catch (e: Exception) {
            }
        }
    }

    private fun rpc(fn: String, body: JSONObject): Boolean = post("/rest/v1/rpc/$fn", body.toString())

    /** RPC 응답이 JSON 객체일 때 (friend_feed) */
    private fun rpcJson(fn: String, body: JSONObject): JSONObject? {
        val text = postRaw("/rest/v1/rpc/$fn", body.toString()) ?: return null
        return try {
            JSONObject(text)
        } catch (e: Exception) {
            Log.w(TAG, "$fn 응답 해석 실패", e)
            null
        }
    }

    /** RPC 응답이 JSON 배열일 때 (poke_poll) */
    private fun rpcArray(fn: String, body: JSONObject): JSONArray? {
        val text = postRaw("/rest/v1/rpc/$fn", body.toString()) ?: return null
        return try {
            JSONArray(text)
        } catch (e: Exception) {
            Log.w(TAG, "$fn 응답 해석 실패", e)
            null
        }
    }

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

    /** v25 — 새 채팅·콕용 고중요도 채널(소리·진동·헤드업). 위치 공유 알림(무음 LOW)과 따로 둡니다. */
    private fun createAlertChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(CH_ALERT) == null) {
                val ch = NotificationChannel(CH_ALERT, "새 메시지·콕 알림", NotificationManager.IMPORTANCE_HIGH)
                ch.description = "앱이 꺼져 있거나 화면이 꺼져 있을 때 오는 새 채팅·콕 알림"
                ch.enableVibration(true)
                ch.vibrationPattern = longArrayOf(0, 220, 140, 220)
                ch.enableLights(true)
                ch.lightColor = 0xFFFF7A9A.toInt()
                ch.setShowBadge(true)
                ch.lockscreenVisibility = Notification.VISIBILITY_PRIVATE
                nm.createNotificationChannel(ch)
            }
        } catch (e: Exception) {
            Log.w(TAG, "알림 채널 생성 실패", e)
        }
    }

    /** 알림을 누르면 앱이 열립니다. */
    private fun buildAlertNotification(title: String, text: String): Notification {
        val open = PendingIntent.getActivity(
            this, 2,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val b = Notification.Builder(this, CH_ALERT)
        return b
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setSmallIcon(R.drawable.ic_stat_pin)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(open)
            .build()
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
