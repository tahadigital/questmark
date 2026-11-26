package com.questmark.app

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import java.io.FileNotFoundException

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var saveService: SaveService
    private lateinit var chromeClient: QmWebChromeClient
    private lateinit var nativeBridge: NativeBridge

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT

        // Register ActivityResultLaunchers before lifecycle reaches STARTED
        saveService = SaveService(this)
        chromeClient = QmWebChromeClient(this)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#F6F5F1"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            overScrollMode = WebView.OVER_SCROLL_NEVER
            setBackgroundColor(Color.TRANSPARENT)
        }

        rootContainer.addView(webView)
        setContentView(rootContainer)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    or WindowInsetsCompat.Type.displayCutout()
                    or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/", AssetsMimePathHandler(this, "www"))
            .build()

        nativeBridge = NativeBridge(this, webView, saveService)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        webView.addJavascriptInterface(nativeBridge, "QuestmarkNative")
        webView.webChromeClient = chromeClient
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
            ): WebResourceResponse? {
                val uri = request.url
                if (uri.host == "appassets.androidplatform.net") {
                    return assetLoader.shouldInterceptRequest(uri)
                }
                return null
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val uri = request.url
                val host = uri.host ?: return false
                if (host == "appassets.androidplatform.net") {
                    return false
                }
                if (uri.scheme == "http" || uri.scheme == "https" || uri.scheme == "mailto") {
                    openExternalUrl(uri.toString())
                    return true
                }
                return false
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new Event('qm-back'));",
                        null,
                    )
                }
            },
        )

        if (savedInstanceState == null) {
            webView.loadUrl("https://appassets.androidplatform.net/index.html")
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        nativeBridge.shutdown()
        saveService.cleanup()
        webView.destroy()
        super.onDestroy()
    }

    fun applyTheme(mode: String, bgHex: String) {
        runOnUiThread {
            val isDark = mode == "dark"
            val parsedColor = try {
                Color.parseColor(bgHex)
            } catch (_: Exception) {
                if (isDark) Color.parseColor("#111315") else Color.parseColor("#F6F5F1")
            }
            rootContainer.setBackgroundColor(parsedColor)
            window.decorView.setBackgroundColor(parsedColor)

            val insetsController = WindowInsetsControllerCompat(window, rootContainer)
            insetsController.isAppearanceLightStatusBars = !isDark
            insetsController.isAppearanceLightNavigationBars = !isDark
        }
    }

    fun openExternalUrl(url: String) {
        runOnUiThread {
            try {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(intent)
            } catch (_: Exception) {
                // Ignore if no browser installed
            }
        }
    }

    fun exitApp() {
        runOnUiThread {
            finish()
        }
    }
}

/**
 * Serves bundled Vite assets from `assets/www/` with explicit MIME types for
 * `.js`, `.mjs`, `.wasm`, `.ttf`, `.woff2`, `.webmanifest`, `.svg`, `.png`, etc.
 */
private class AssetsMimePathHandler(
    private val activity: MainActivity,
    private val assetPrefix: String,
) : WebViewAssetLoader.PathHandler {

    override fun handle(path: String): WebResourceResponse? {
        var clean = path.trimStart('/')
        if (clean.isEmpty()) {
            clean = "index.html"
        }
        if (clean.contains("..")) {
            return null
        }

        val stream = try {
            activity.assets.open("$assetPrefix/$clean")
        } catch (_: FileNotFoundException) {
            if (!clean.contains('.')) {
                try {
                    clean = "index.html"
                    activity.assets.open("$assetPrefix/index.html")
                } catch (_: Exception) {
                    return null
                }
            } else {
                return null
            }
        } catch (_: Exception) {
            return null
        }

        val (mime, encoding) = mimeForPath(clean)
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "https://appassets.androidplatform.net",
            "Cache-Control" to if (clean == "index.html") "no-cache" else "public, max-age=31536000",
        )
        return WebResourceResponse(mime, encoding, 200, "OK", headers, stream)
    }

    private fun mimeForPath(path: String): Pair<String, String?> {
        val ext = path.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "html", "htm" -> "text/html" to "utf-8"
            "js", "mjs" -> "application/javascript" to "utf-8"
            "css" -> "text/css" to "utf-8"
            "json" -> "application/json" to "utf-8"
            "webmanifest" -> "application/manifest+json" to "utf-8"
            "wasm" -> "application/wasm" to null
            "svg" -> "image/svg+xml" to "utf-8"
            "png" -> "image/png" to null
            "jpg", "jpeg" -> "image/jpeg" to null
            "webp" -> "image/webp" to null
            "gif" -> "image/gif" to null
            "ico" -> "image/x-icon" to null
            "ttf" -> "font/ttf" to null
            "otf" -> "font/otf" to null
            "woff" -> "font/woff" to null
            "woff2" -> "font/woff2" to null
            "pdf" -> "application/pdf" to null
            "txt" -> "text/plain" to "utf-8"
            else -> "application/octet-stream" to null
        }
    }
}
