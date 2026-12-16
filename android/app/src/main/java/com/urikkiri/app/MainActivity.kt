package com.urikkiri.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast

/**
 * 우리끼리 v23 안드로이드 앱의 메인 화면.
 * 웹앱(https://newsyntaxerror.github.io/test/)을 WebView 로 띄우고,
 * 백그라운드 실시간 위치공유 서비스(LocationForegroundService)를 javascript bridge 로 제어합니다.
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null
    private var askedBackground = false

    companion object {
        const val START_URL = "https://newsyntaxerror.github.io/test/"
        const val HOME_HOST = "newsyntaxerror.github.io"
        private const val REQ_FILE = 4021
        private const val REQ_LOC = 4022
        private const val REQ_BG_LOC = 4023
        const val PREFS = "urikkiri"

        /**
         * 앱 화면이 앞에 있는지 (v25).
         * 위치 서비스는 뒤에 있을 때만 새 채팅·콕 OS 알림을 띄웁니다 — 앞에 있으면 웹앱 배너가 뜨므로 중복 방지.
         */
        @Volatile
        var isForeground = false
            private set
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this)
        root.layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setContentView(root)

        webView = WebView(this)
        root.addView(webView, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        val s = webView.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.databaseEnabled = true
        s.setGeolocationEnabled(true)
        s.allowFileAccess = true
        s.allowContentAccess = true
        s.mediaPlaybackRequiresUserGesture = false
        s.javaScriptCanOpenWindowsAutomatically = false
        s.cacheMode = WebSettings.LOAD_DEFAULT
        s.useWideViewPort = true
        s.loadWithOverviewMode = false
        s.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        s.userAgentString = s.userAgentString + " UrkkiriApp/25.1"

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        webView.addJavascriptInterface(Bridge(this), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.host == HOME_HOST) return false
                // 앱 밖 링크(카카오 지도·메일 등)는 기본 브라우저로
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                    true
                } catch (e: Exception) {
                    false
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                if (hasFineLocation()) {
                    callback.invoke(origin, true, false)
                } else {
                    pendingGeoOrigin = origin
                    pendingGeoCallback = callback
                    requestForegroundLocation()
                }
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                // 카메라·마이크는 쓰지 않습니다.
                request.deny()
            }

            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    val intent = params.createIntent()
                    intent.addCategory(Intent.CATEGORY_OPENABLE)
                    startActivityForResult(intent, REQ_FILE)
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }
        }

        if (savedInstanceState == null) {
            webView.loadUrl(START_URL)
        } else {
            webView.restoreState(savedInstanceState)
        }

        if (!hasFineLocation()) requestForegroundLocation()
        maybeResumeSharing()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        isForeground = true
        // 앱으로 돌아오면 웹 화면이 자동 갱신 상태를 네이티브에 다시 알려 줍니다.
        if (this::webView.isInitialized) {
            webView.evaluateJavascript(
                "(function(){try{if(window.__urikkiriSync)window.__urikkiriSync();}catch(e){}})()", null
            )
        }
    }

    override fun onPause() {
        isForeground = false
        super.onPause()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (this::webView.isInitialized && webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQ_FILE) {
            val cb = fileCallback
            fileCallback = null
            if (cb == null) return
            if (resultCode != RESULT_OK || data == null) {
                cb.onReceiveValue(null)
                return
            }
            val uris: Array<Uri> = when {
                data.clipData != null -> {
                    val clip = data.clipData!!
                    Array(clip.itemCount) { clip.getItemAt(it).uri }
                }
                data.data != null -> arrayOf(data.data!!)
                else -> emptyArray()
            }
            cb.onReceiveValue(uris)
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        when (requestCode) {
            REQ_LOC -> {
                if (hasFineLocation()) {
                    pendingGeoOrigin?.let { origin ->
                        pendingGeoCallback?.invoke(origin, true, false)
                    }
                    if (getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("enabled", false)) {
                        LocationForegroundService.start(this)
                    }
                    askBackgroundLocation()
                } else {
                    pendingGeoCallback?.invoke(pendingGeoOrigin, false, false)
                    Toast.makeText(this, "위치 권한이 없으면 지도에 내 위치가 표시되지 않아요", Toast.LENGTH_LONG).show()
                }
                pendingGeoOrigin = null
                pendingGeoCallback = null
            }
            REQ_BG_LOC -> {
                if (!hasBackgroundLocation()) {
                    AlertDialog.Builder(this)
                        .setTitle("위치 권한을 '항상 허용'으로")
                        .setMessage("화면이 꺼져 있거나 앱을 닫아도 위치를 공유하려면 '항상 허용'이 필요해요.\n\n설정 → 앱 → 우리끼리 → 권한 → 위치 에서 '항상 허용'을 골라 주세요.")
                        .setPositiveButton("설정 열기") { _, _ -> openAppSettings() }
                        .setNegativeButton("나중에", null)
                        .show()
                }
            }
        }
    }

    /* ── 권한 ── */

    fun hasFineLocation(): Boolean =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    fun hasBackgroundLocation(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED

    fun hasNotificationPermission(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun requestForegroundLocation() {
        runOnUiThread {
            val perms = mutableListOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotificationPermission()) {
                perms.add(Manifest.permission.POST_NOTIFICATIONS)
            }
            requestPermissions(perms.toTypedArray(), REQ_LOC)
        }
    }

    fun ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotificationPermission()) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_LOC + 100)
        }
    }

    /** 앞쪽 위치가 허용된 다음에만 '항상 허용'을 따로 물어봅니다(안드로이드 10 이상). */
    fun askBackgroundLocation() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        if (hasBackgroundLocation() || askedBackground) return
        askedBackground = true
        runOnUiThread {
            requestPermissions(arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), REQ_BG_LOC)
        }
    }

    fun openAppSettings() {
        try {
            val i = Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
            i.data = Uri.parse("package:$packageName")
            startActivity(i)
        } catch (e: Exception) {
        }
    }

    /** 앱이 다시 열렸을 때, 마지막 상태가 '공유 중'이면 서비스를 되살립니다. */
    private fun maybeResumeSharing() {
        val p = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (p.getBoolean("enabled", false) && hasFineLocation()) {
            LocationForegroundService.start(this)
        }
    }
}
