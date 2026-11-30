package com.questmark.app

import android.annotation.SuppressLint
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.util.Base64
import android.util.Log
import android.view.Gravity
import android.view.View
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.IntentCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.FileNotFoundException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    companion object {
        private const val TAG = "QuestmarkMain"
        private const val APP_ORIGIN = "https://appassets.androidplatform.net"
        private const val EXTRA_SHARE_CONSUMED = "com.questmark.app.SHARE_CONSUMED"
        private const val MAX_SHARED_FILES = 20
        private const val MAX_SHARED_FILE_BYTES = 25L * 1024L * 1024L // 25 MB per file
        private const val MAX_SHARED_TOTAL_BYTES = 40L * 1024L * 1024L // 40 MB per share batch
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var saveService: SaveService
    private lateinit var chromeClient: QmWebChromeClient
    private lateinit var nativeBridge: NativeBridge

    private val shareExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val pendingSharePayloads = mutableListOf<String>()
    private var isPageLoaded = false
    private var splashOverlay: FrameLayout? = null
    private var splashDismissed = false
    private var currentBgColor: Int = Color.parseColor("#F6F5F1")

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT

        val isNightMode =
            (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        currentBgColor = if (isNightMode) Color.parseColor("#111315") else Color.parseColor("#F6F5F1")

        // Register ActivityResultLaunchers before lifecycle reaches STARTED
        saveService = SaveService(this)
        chromeClient = QmWebChromeClient(this)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(currentBgColor)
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

        val emblemSizePx = (112f * resources.displayMetrics.density).toInt()
        val overlay = FrameLayout(this).apply {
            setBackgroundColor(currentBgColor)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_splash_emblem)
                    contentDescription = getString(R.string.app_name)
                    layoutParams = FrameLayout.LayoutParams(emblemSizePx, emblemSizePx, Gravity.CENTER)
                },
            )
        }
        splashOverlay = overlay

        rootContainer.addView(webView)
        rootContainer.addView(overlay)
        setContentView(rootContainer)

        val initialInsetsController = WindowInsetsControllerCompat(window, rootContainer)
        initialInsetsController.isAppearanceLightStatusBars = !isNightMode
        initialInsetsController.isAppearanceLightNavigationBars = !isNightMode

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

            override fun onPageFinished(view: WebView, url: String?) {
                super.onPageFinished(view, url)
                if (url != null && url.startsWith(APP_ORIGIN)) {
                    isPageLoaded = true
                    flushPendingShares()
                    // Brief frame settle before fading branded splash so React paints without white flash
                    rootContainer.postDelayed({ dismissSplashOverlay() }, 120L)
                }
            }
        }

        // Safety fallback so splash overlay can never linger indefinitely
        rootContainer.postDelayed({ dismissSplashOverlay() }, 2500L)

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
            webView.loadUrl("$APP_ORIGIN/index.html")
        } else {
            webView.restoreState(savedInstanceState)
        }

        // Handle cold-start OS Share-Target intent (ACTION_SEND / ACTION_SEND_MULTIPLE)
        handleIncomingShareIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingShareIntent(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        shareExecutor.shutdownNow()
        nativeBridge.shutdown()
        saveService.cleanup()
        webView.destroy()
        super.onDestroy()
    }

    private fun dismissSplashOverlay() {
        if (splashDismissed || isDestroyed) return
        splashDismissed = true
        val overlay = splashOverlay ?: return
        splashOverlay = null
        window.decorView.setBackgroundColor(currentBgColor)
        overlay.animate()
            .alpha(0f)
            .setDuration(180L)
            .withEndAction {
                overlay.visibility = View.GONE
                rootContainer.removeView(overlay)
            }
            .start()
    }

    private fun handleIncomingShareIntent(intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return
        if (intent.getBooleanExtra(EXTRA_SHARE_CONSUMED, false)) return
        intent.putExtra(EXTRA_SHARE_CONSUMED, true)

        val uris = extractSharedUris(intent)
        if (uris.isEmpty()) return

        val fallbackIntentMime = intent.type
        shareExecutor.execute {
            val items = JSONArray()
            var totalBytesRead = 0L
            var skippedOversize = 0

            for ((index, uri) in uris.take(MAX_SHARED_FILES).withIndex()) {
                try {
                    val item = readSharedUriToJson(uri, fallbackIntentMime, index, totalBytesRead)
                    if (item == null) {
                        skippedOversize += 1
                        continue
                    }
                    totalBytesRead += item.second
                    items.put(item.first)
                } catch (e: Exception) {
                    Log.w(TAG, "Failed to read shared URI: $uri", e)
                }
            }

            if (items.length() == 0) {
                if (skippedOversize > 0) {
                    runOnUiThread {
                        if (!isFinishing && !isDestroyed) {
                            Toast.makeText(
                                this,
                                "Paylaşılan dosya boyutu sınırı aşıyor (en fazla 25 MB).",
                                Toast.LENGTH_LONG,
                            ).show()
                        }
                    }
                }
                return@execute
            }

            val itemsJson = items.toString()
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (skippedOversize > 0) {
                    Toast.makeText(
                        this,
                        "$skippedOversize dosya boyut sınırı (25 MB) nedeniyle atlandı.",
                        Toast.LENGTH_SHORT,
                    ).show()
                }
                if (isPageLoaded) {
                    dispatchShareJsonToWebView(itemsJson)
                } else {
                    pendingSharePayloads.add(itemsJson)
                }
            }
        }
    }

    private fun extractSharedUris(intent: Intent): List<Uri> {
        val result = LinkedHashSet<Uri>()
        when (intent.action) {
            Intent.ACTION_SEND -> {
                IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.let {
                    result.add(it)
                }
                val clip = intent.clipData
                if (clip != null && clip.itemCount > 0) {
                    clip.getItemAt(0)?.uri?.let { result.add(it) }
                }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.forEach {
                    if (it != null) result.add(it)
                }
                val clip = intent.clipData
                if (clip != null) {
                    for (i in 0 until clip.itemCount) {
                        clip.getItemAt(i)?.uri?.let { result.add(it) }
                    }
                }
            }
        }
        return result.toList()
    }

    private fun readSharedUriToJson(
        uri: Uri,
        fallbackIntentMime: String?,
        index: Int,
        alreadyReadBatchBytes: Long,
    ): Pair<JSONObject, Long>? {
        var displayName: String? = null
        var reportedSize: Long = -1L

        try {
            contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                null,
                null,
                null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (nameIdx >= 0 && !cursor.isNull(nameIdx)) {
                        displayName = cursor.getString(nameIdx)
                    }
                    val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                        reportedSize = cursor.getLong(sizeIdx)
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Unable to query metadata for $uri", e)
        }

        if (reportedSize > MAX_SHARED_FILE_BYTES || (reportedSize > 0 && alreadyReadBatchBytes + reportedSize > MAX_SHARED_TOTAL_BYTES)) {
            Log.w(TAG, "Skipping oversized shared file ($reportedSize bytes): $uri")
            return null
        }

        val resolvedMime = resolveSharedMime(uri, displayName, fallbackIntentMime)
        if (!resolvedMime.startsWith("image/") && resolvedMime != "application/pdf") {
            Log.w(TAG, "Skipping unsupported shared MIME '$resolvedMime': $uri")
            return null
        }

        val bytes = contentResolver.openInputStream(uri)?.use { input ->
            val out = ByteArrayOutputStream()
            val buf = ByteArray(16 * 1024)
            var total = 0L
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                total += n
                if (total > MAX_SHARED_FILE_BYTES || alreadyReadBatchBytes + total > MAX_SHARED_TOTAL_BYTES) {
                    Log.w(TAG, "Shared file stream exceeded size limit while reading: $uri")
                    return null
                }
                out.write(buf, 0, n)
            }
            out.toByteArray()
        } ?: return null

        if (bytes.isEmpty()) return null

        val safeName = displayName?.trim()?.takeIf { it.isNotEmpty() }
            ?: defaultSharedFilename(resolvedMime, index)
        val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)

        val obj = JSONObject()
            .put("name", safeName)
            .put("mime", resolvedMime)
            .put("b64", b64)
        return obj to bytes.size.toLong()
    }

    private fun resolveSharedMime(uri: Uri, displayName: String?, fallbackIntentMime: String?): String {
        val resolverMime = try {
            contentResolver.getType(uri)
        } catch (_: Exception) {
            null
        }
        val candidate = resolverMime?.takeIf { it.isNotBlank() && it != "*/*" && it != "application/octet-stream" }
            ?: fallbackIntentMime?.takeIf { it.isNotBlank() && it != "*/*" && it != "image/*" }
        if (candidate != null) {
            return candidate.lowercase()
        }
        val ext = (displayName ?: uri.lastPathSegment ?: "").substringAfterLast('.', "").lowercase()
        return when (ext) {
            "pdf" -> "application/pdf"
            "png" -> "image/png"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "heic" -> "image/heic"
            "heif" -> "image/heif"
            "bmp" -> "image/bmp"
            "jpg", "jpeg" -> "image/jpeg"
            else -> if (fallbackIntentMime?.startsWith("image/") == true) "image/jpeg" else "application/octet-stream"
        }
    }

    private fun defaultSharedFilename(mime: String, index: Int): String {
        val suffix = if (index == 0) "" else "_${index + 1}"
        return when (mime) {
            "application/pdf" -> "paylasilan$suffix.pdf"
            "image/png" -> "paylasilan$suffix.png"
            "image/webp" -> "paylasilan$suffix.webp"
            else -> "paylasilan$suffix.jpg"
        }
    }

    private fun flushPendingShares() {
        if (pendingSharePayloads.isEmpty()) return
        val payloads = pendingSharePayloads.toList()
        pendingSharePayloads.clear()
        for (payload in payloads) {
            dispatchShareJsonToWebView(payload)
        }
    }

    private fun dispatchShareJsonToWebView(itemsJson: String) {
        val quoted = JSONObject.quote(itemsJson)
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        val js =
            "(function(raw){try{var items=JSON.parse(raw);" +
                "if(window.__qmNative&&typeof window.__qmNative.dispatchShare==='function'){" +
                "window.__qmNative.dispatchShare(items);" +
                "}else{" +
                "window.__qmPendingShares=window.__qmPendingShares||[];" +
                "window.__qmPendingShares.push(items);" +
                "}}catch(e){console.error('[QuestmarkShare]',e);}})($quoted);"
        webView.evaluateJavascript(js, null)
    }

    fun applyTheme(mode: String, bgHex: String) {
        runOnUiThread {
            val isDark = mode == "dark"
            val parsedColor = try {
                Color.parseColor(bgHex)
            } catch (_: Exception) {
                if (isDark) Color.parseColor("#111315") else Color.parseColor("#F6F5F1")
            }
            currentBgColor = parsedColor
            rootContainer.setBackgroundColor(parsedColor)
            splashOverlay?.setBackgroundColor(parsedColor)
            if (splashDismissed) {
                window.decorView.setBackgroundColor(parsedColor)
            }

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
        val isVolatile = clean == "index.html" || clean == "sw.js" || clean == "registerSW.js" || clean == "manifest.webmanifest"
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "https://appassets.androidplatform.net",
            "Cache-Control" to if (isVolatile) "no-cache, no-store, must-revalidate" else "public, max-age=31536000",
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
