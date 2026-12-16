package com.urikkiri.app

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log

/**
 * 폰을 껐다 켜거나 앱을 새로 설치·업데이트했을 때, 마지막 상태가 '공유 중'이면
 * 포그라운드 위치 서비스를 다시 띄웁니다. (v25)
 *
 * 서비스가 살아 있으면 아무 일도 하지 않습니다. Android 12+ 는 백그라운드에서
 * 포그라운드 서비스 시작을 막을 수 있는데, 그때는 조용히 넘어가고 앱을 열면
 * MainActivity.maybeResumeSharing() 이 다시 시작합니다.
 */
class BootReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "UrkkiriLoc"
    }

    override fun onReceive(ctx: Context?, intent: Intent?) {
        val action = intent?.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED &&
            action != "android.intent.action.QUICKBOOT_POWERON"
        ) return
        if (ctx == null) return

        try {
            val p = ctx.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
            if (!p.getBoolean("enabled", false)) return
            if (p.getString("uid", "").isNullOrEmpty() || p.getString("secret", "").isNullOrEmpty()) return
            if (ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return
            if (LocationForegroundService.isRunning) return
            LocationForegroundService.start(ctx)
            Log.i(TAG, "$action — 위치 공유 서비스를 다시 시작합니다")
        } catch (e: Throwable) {
            // 부팅 직후 백그라운드 시작 제한·권한 예외로 앱이 죽지 않게 막습니다.
            Log.w(TAG, "부팅/업데이트 후 서비스 시작 실패", e)
        }
    }
}
