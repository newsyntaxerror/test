package com.urikkiri.app

import android.content.Context
import android.webkit.JavascriptInterface

/**
 * 웹앱(app.js) → 네이티브 다리.
 * 웹앱이 로그인 상태에서 '자동 갱신'이 켜져 있으면 startSharing(...) 을,
 * 꺼져 있거나 로그아웃하면 stopSharing() 을 부릅니다.
 * 일반 브라우저에서는 이 객체가 없으므로 웹앱은 아무 일도 하지 않습니다.
 */
class Bridge(private val activity: MainActivity) {

    private val prefs = activity.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)

    @JavascriptInterface
    fun startSharing(
        userId: String?,
        secret: String?,
        nickname: String?,
        url: String?,
        key: String?,
        intervalSec: String?
    ) {
        val uid = userId.orEmpty().trim()
        val sec = secret.orEmpty().trim()
        val base = url.orEmpty().trim().trimEnd('/')
        val anon = key.orEmpty().trim()
        if (uid.isEmpty() || sec.isEmpty() || base.isEmpty() || anon.isEmpty()) return

        val secs = (intervalSec?.trim()?.toIntOrNull() ?: 10).coerceIn(10, 120)

        prefs.edit()
            .putString("uid", uid)
            .putString("secret", sec)
            .putString("nick", nickname.orEmpty())
            .putString("url", base)
            .putString("key", anon)
            .putInt("interval", secs)
            .putBoolean("enabled", true)
            .apply()

        if (!activity.hasFineLocation()) {
            activity.requestForegroundLocation()
            return
        }
        activity.ensureNotificationPermission()
        LocationForegroundService.start(activity)
    }

    @JavascriptInterface
    fun stopSharing() {
        prefs.edit().putBoolean("enabled", false).apply()
        LocationForegroundService.stop(activity)
    }

    @JavascriptInterface
    fun isSharing(): Boolean = LocationForegroundService.isRunning

    @JavascriptInterface
    fun appVersion(): String = "v23-android-1.0"
}
