package com.questmark.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentResolver
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.OpenableColumns
import android.util.Base64
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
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
        const val APP_HOST = "appassets.androidplatform.net"
        const val APP_ORIGIN = "https://appassets.androidplatform.net"

        const val ACTION_OPEN_ROUTE = "com.questmark.app.ACTION_OPEN_ROUTE"
        const val EXTRA_ROUTE = "com.questmark.app.EXTRA_ROUTE"

        private const val EXTRA_SHARE_CONSUMED = "com.questmark.app.SHARE_CONSUMED"
        private const val BACK_EXIT_WINDOW_MS = 2_000L
        private const val MAX_SHARED_FILES = 20
        private const val MAX_SHARED_FILE_BYTES = 25L * 1024L * 1024L // 25 MB per file
        private const val MAX_SHARED_TOTAL_BYTES = 40L * 1024L * 1024L // 40 MB per share batch
        private const val MAX_SHARED_FILENAME_LENGTH = 120

        private val LIGHT_BG = Color.parseColor("#F6F5F1")
        private val DARK_BG = Color.parseColor("#111315")
        private val HEX_COLOR_REGEX = Regex("^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")

        private val ALLOWED_SHORTCUT_ROUTES = setOf(
            "#/review",
            "#/capture",
            "#/play",
            "#/tools",
            "#/curriculum",
            "#/planner",
            "#/vault",
            "#/books",
            "#/scanner",
            "#/community",
            "#/settings",
        )

        private val ALLOWED_EXTERNAL_SCHEMES = setOf("https", "http", "mailto")

        // Explicit raster image allowlist (SVG intentionally excluded to prevent script injection)
        private val ALLOWED_SHARED_IMAGE_MIMES = setOf(
            "image/jpeg",
            "image/jpg",
            "image/png",
            "image/webp",
            "image/gif",
            "image/bmp",
            "image/heic",
            "image/heif",
            "image/avif",
        )

        private val ALLOWED_QMARK_MIMES = setOf(
            "application/octet-stream",
            "application/zip",
            "application/x-zip-compressed",
            "application/x-questmark",
        )

        fun isTrustedOriginUri(uri: Uri?): Boolean {
            if (uri == null) return false
            return uri.scheme.equals("https", ignoreCase = true) &&
                uri.host.equals(APP_HOST, ignoreCase = true) &&
                (uri.port == -1 || uri.port == 443) &&
                uri.userInfo == null
        }

        fun isTrustedAppUrl(url: String?): Boolean {
            if (url.isNullOrBlank()) return false
            val parsed = try {
                Uri.parse(url)
            } catch (_: Exception) {
                return false
            }
            return isTrustedOriginUri(parsed)
        }
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var saveService: SaveService
    private lateinit var chromeClient: QmWebChromeClient
    private lateinit var nativeBridge: NativeBridge

    private val shareExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val pendingSharePayloads = mutableListOf<String>()
    private val pendingNotificationCallbacks = mutableListOf<(String) -> Unit>()
    private var notificationRequestInFlight = false
    private var pendingRoute: String? = null
    private var isPageLoaded = false
    private var isTrustedOriginLoaded = false
    private var splashOverlay: FrameLayout? = null
    private var splashDismissed = false
    private var currentBgColor: Int = LIGHT_BG
    private var currentThemeMode: String = "system"
    private var lastBackPressedAtMs: Long = 0L

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        notificationRequestInFlight = false
        val status = if (granted && NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            "granted"
        } else {
            "denied"
        }
        val callbacks = pendingNotificationCallbacks.toList()
        pendingNotificationCallbacks.clear()
        callbacks.forEach { it(status) }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        configureEdgeToEdge()

        val isNightMode = isSystemNightMode(resources.configuration)
        currentBgColor = if (isNightMode) DARK_BG else LIGHT_BG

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

        updateSystemBarAppearance(isDark = isNightMode)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    or WindowInsetsCompat.Type.displayCutout()
                    or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        // Debug inspection strictly gated on Debug builds (NEVER enabled in release)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain(APP_HOST)
            .addPathHandler("/", AssetsMimePathHandler(this, "www"))
            .build()

        nativeBridge = NativeBridge(this, webView, saveService)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            safeBrowsingEnabled = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            @Suppress("DEPRECATION")
            setGeolocationEnabled(false)
            @Suppress("DEPRECATION")
            saveFormData = false
            mediaPlaybackRequiresUserGesture = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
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
                if (isTrustedOriginUri(uri)) {
                    return assetLoader.shouldInterceptRequest(uri)
                }
                return null
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val uri = request.url
                if (isTrustedOriginUri(uri)) {
                    return false
                }
                val scheme = uri.scheme?.lowercase()
                if (scheme in ALLOWED_EXTERNAL_SCHEMES) {
                    openExternalUrl(uri.toString())
                    return true
                }
                // Block all non-app / unknown schemes (file://, content://, intent://, javascript:, etc.)
                Log.w(TAG, "Blocked untrusted navigation scheme: ${uri.scheme}")
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                val trusted = isTrustedAppUrl(url)
                isTrustedOriginLoaded = trusted
                if (!trusted) {
                    Log.w(TAG, "Stopped unexpected non-app navigation: $url")
                    view.stopLoading()
                    view.loadUrl("$APP_ORIGIN/index.html")
                }
            }

            override fun onPageFinished(view: WebView, url: String?) {
                super.onPageFinished(view, url)
                if (isTrustedAppUrl(url)) {
                    isTrustedOriginLoaded = true
                    isPageLoaded = true
                    flushPendingRoute()
                    flushPendingShares()
                    // Brief frame settle before fading branded splash so React paints without flash
                    rootContainer.postDelayed({ dismissSplashOverlay() }, 120L)
                }
            }
        }

        // Safety fallback so splash overlay can never linger indefinitely
        rootContainer.postDelayed({ dismissSplashOverlay() }, 2500L)

        // Android 14–15 predictive back + WebView history / double-back exit handler
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (!isPageLoaded || !isTrustedWebViewOrigin()) {
                        handleNativeBackFallback()
                        return
                    }
                    val js =
                        "(function(){try{" +
                            "var ev=new Event('qm-back',{cancelable:true});" +
                            "window.dispatchEvent(ev);" +
                            "return ev.defaultPrevented?'handled':'unhandled';" +
                            "}catch(e){return 'unhandled';}})();"
                    webView.evaluateJavascript(js) { result ->
                        if (result != "\"handled\"") {
                            handleNativeBackFallback()
                        }
                    }
                }
            },
        )

        val initialRoute = extractShortcutRoute(intent)
        if (savedInstanceState == null) {
            val targetUrl = if (initialRoute != null) {
                "$APP_ORIGIN/index.html$initialRoute"
            } else {
                "$APP_ORIGIN/index.html"
            }
            webView.loadUrl(targetUrl)
        } else {
            webView.restoreState(savedInstanceState)
            if (initialRoute != null) {
                pendingRoute = initialRoute
            }
        }

        // Handle cold-start OS Share-Target intent (ACTION_SEND / ACTION_SEND_MULTIPLE)
        handleIncomingShareIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)

        val shortcutRoute = extractShortcutRoute(intent)
        if (shortcutRoute != null) {
            navigateWebViewToRoute(shortcutRoute)
        }

        handleIncomingShareIntent(intent)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (currentThemeMode == "system") {
            val isDark = isSystemNightMode(newConfig)
            applyThemeVisuals(isDark, if (isDark) DARK_BG else LIGHT_BG)
        }
        ViewCompat.requestApplyInsets(rootContainer)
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

    /**
     * Must be called on the UI thread. Verifies that WebView's active document is
     * strictly our bundled HTTPS appassets origin before executing any native bridge action.
     */
    fun isTrustedWebViewOrigin(): Boolean {
        return isTrustedOriginLoaded && isTrustedAppUrl(webView.url)
    }

    private fun configureEdgeToEdge() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            @Suppress("DEPRECATION")
            window.statusBarColor = Color.TRANSPARENT
            @Suppress("DEPRECATION")
            window.navigationBarColor = Color.TRANSPARENT
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                @Suppress("DEPRECATION")
                window.isStatusBarContrastEnforced = false
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                } else {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                }
            }
        }
    }

    private fun isSystemNightMode(config: Configuration): Boolean {
        return (config.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    }

    private fun updateSystemBarAppearance(isDark: Boolean) {
        val insetsController = WindowInsetsControllerCompat(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = !isDark
        insetsController.isAppearanceLightNavigationBars = !isDark
    }

    private fun applyThemeVisuals(isDark: Boolean, bgColor: Int) {
        currentBgColor = bgColor
        rootContainer.setBackgroundColor(bgColor)
        splashOverlay?.setBackgroundColor(bgColor)
        if (splashDismissed) {
            window.decorView.setBackgroundColor(bgColor)
        }
        updateSystemBarAppearance(isDark)
    }

    private fun handleNativeBackFallback() {
        if (webView.canGoBack()) {
            webView.goBack()
            return
        }
        val now = SystemClock.elapsedRealtime()
        if (now - lastBackPressedAtMs < BACK_EXIT_WINDOW_MS) {
            finish()
            return
        }
        lastBackPressedAtMs = now
        Toast.makeText(
            this,
            getString(R.string.back_press_again_to_exit),
            Toast.LENGTH_SHORT,
        ).show()
    }

    private fun extractShortcutRoute(intent: Intent?): String? {
        if (intent == null) return null
        val raw = intent.getStringExtra(EXTRA_ROUTE)?.trim() ?: return null
        return if (raw in ALLOWED_SHORTCUT_ROUTES) raw else null
    }

    private fun navigateWebViewToRoute(route: String) {
        if (route !in ALLOWED_SHORTCUT_ROUTES) return
        if (isPageLoaded && isTrustedWebViewOrigin()) {
            val quotedRoute = JSONObject.quote(route)
            webView.evaluateJavascript("window.location.hash=$quotedRoute;", null)
        } else {
            pendingRoute = route
        }
    }

    private fun flushPendingRoute() {
        val route = pendingRoute ?: return
        pendingRoute = null
        navigateWebViewToRoute(route)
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
            var skippedUnsupported = 0

            for ((index, uri) in uris.take(MAX_SHARED_FILES).withIndex()) {
                try {
                    when (val result = readSharedUriToJson(uri, fallbackIntentMime, index, totalBytesRead)) {
                        is SharedReadResult.Success -> {
                            totalBytesRead += result.bytesCount
                            items.put(result.json)
                        }
                        SharedReadResult.Oversize -> skippedOversize += 1
                        SharedReadResult.Unsupported -> skippedUnsupported += 1
                    }
                } catch (e: SecurityException) {
                    Log.w(TAG, "Permission revoked or denied for shared URI: $uri", e)
                    skippedUnsupported += 1
                } catch (e: Exception) {
                    Log.w(TAG, "Failed to read shared URI: $uri", e)
                    skippedUnsupported += 1
                }
            }

            if (items.length() == 0) {
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        val msg = when {
                            skippedOversize > 0 ->
                                "Paylaşılan dosya boyutu sınırı aşıyor (en fazla 25 MB)."
                            skippedUnsupported > 0 ->
                                "Paylaşılan dosya okunamadı veya desteklenmiyor (görsel, PDF veya .qmark seçin)."
                            else -> null
                        }
                        if (msg != null) {
                            Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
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
                if (isPageLoaded && isTrustedWebViewOrigin()) {
                    dispatchShareJsonToWebView(itemsJson)
                } else {
                    pendingSharePayloads.add(itemsJson)
                }
            }
        }
    }

    private sealed class SharedReadResult {
        data class Success(val json: JSONObject, val bytesCount: Long) : SharedReadResult()
        data object Oversize : SharedReadResult()
        data object Unsupported : SharedReadResult()
    }

    private fun extractSharedUris(intent: Intent): List<Uri> {
        val result = LinkedHashSet<Uri>()
        try {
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
        } catch (e: Exception) {
            Log.w(TAG, "Malformed share intent extras", e)
        }
        return result.toList()
    }

    private fun readSharedUriToJson(
        uri: Uri,
        fallbackIntentMime: String?,
        index: Int,
        alreadyReadBatchBytes: Long,
    ): SharedReadResult {
        // Security: strictly accept only content:// URIs (block file:// private-data reads)
        if (!uri.scheme.equals(ContentResolver.SCHEME_CONTENT, ignoreCase = true)) {
            Log.w(TAG, "Blocked non-content shared URI scheme: ${uri.scheme}")
            return SharedReadResult.Unsupported
        }
        // Security: prevent bouncing our own FileProvider URIs back into share ingestion
        if (uri.authority.equals("$packageName.files", ignoreCase = true)) {
            Log.w(TAG, "Blocked self FileProvider URI in incoming share")
            return SharedReadResult.Unsupported
        }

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
        } catch (e: SecurityException) {
            throw e
        } catch (e: Exception) {
            Log.w(TAG, "Unable to query metadata for $uri", e)
        }

        if (reportedSize > MAX_SHARED_FILE_BYTES ||
            (reportedSize > 0L && alreadyReadBatchBytes + reportedSize > MAX_SHARED_TOTAL_BYTES)
        ) {
            Log.w(TAG, "Skipping oversized shared file ($reportedSize bytes): $uri")
            return SharedReadResult.Oversize
        }

        val resolvedMime = resolveSharedMime(uri, displayName, fallbackIntentMime)
        val safeName = sanitizeSharedFilename(displayName, resolvedMime, index)
        val isAllowedImage = resolvedMime in ALLOWED_SHARED_IMAGE_MIMES
        val isAllowedPdf = resolvedMime == "application/pdf"
        val isAllowedQmark = resolvedMime in ALLOWED_QMARK_MIMES && safeName.lowercase().endsWith(".qmark")

        if (!isAllowedImage && !isAllowedPdf && !isAllowedQmark) {
            Log.w(TAG, "Skipping unsupported shared MIME '$resolvedMime' (name='$safeName'): $uri")
            return SharedReadResult.Unsupported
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
                    return SharedReadResult.Oversize
                }
                out.write(buf, 0, n)
            }
            out.toByteArray()
        } ?: return SharedReadResult.Unsupported

        if (bytes.isEmpty()) return SharedReadResult.Unsupported

        val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
        val obj = JSONObject()
            .put("name", safeName)
            .put("mime", resolvedMime)
            .put("b64", b64)
        return SharedReadResult.Success(obj, bytes.size.toLong())
    }

    private fun resolveSharedMime(uri: Uri, displayName: String?, fallbackIntentMime: String?): String {
        val resolverMime = try {
            contentResolver.getType(uri)?.trim()?.lowercase()
        } catch (_: Exception) {
            null
        }
        val cleanFallback = fallbackIntentMime?.trim()?.lowercase()
        val ext = (displayName ?: uri.lastPathSegment ?: "").substringAfterLast('.', "").lowercase()

        if (ext == "qmark") {
            return "application/octet-stream"
        }

        val candidate = resolverMime?.takeIf { it.isNotBlank() && it != "*/*" && it != "application/octet-stream" }
            ?: cleanFallback?.takeIf { it.isNotBlank() && it != "*/*" && it != "image/*" && it != "application/octet-stream" }
        if (candidate != null) {
            return candidate
        }

        return when (ext) {
            "pdf" -> "application/pdf"
            "png" -> "image/png"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "heic" -> "image/heic"
            "heif" -> "image/heif"
            "avif" -> "image/avif"
            "bmp" -> "image/bmp"
            "jpg", "jpeg" -> "image/jpeg"
            else -> if (cleanFallback?.startsWith("image/") == true) "image/jpeg" else "application/octet-stream"
        }
    }

    private fun sanitizeSharedFilename(raw: String?, mime: String, index: Int): String {
        val base = (raw ?: "").substringAfterLast('/').substringAfterLast('\\')
        var cleaned = base
            .replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_")
            .trim()
        while (cleaned.contains("..")) {
            cleaned = cleaned.replace("..", "_")
        }
        cleaned = cleaned.trimStart('.', ' ').trimEnd('.', ' ')
        if (cleaned.length > MAX_SHARED_FILENAME_LENGTH) {
            val dotIdx = cleaned.lastIndexOf('.')
            cleaned = if (dotIdx in 1 until cleaned.length - 1 && cleaned.length - dotIdx <= 12) {
                val ext = cleaned.substring(dotIdx)
                cleaned.substring(0, (MAX_SHARED_FILENAME_LENGTH - ext.length).coerceAtLeast(1)) + ext
            } else {
                cleaned.substring(0, MAX_SHARED_FILENAME_LENGTH)
            }
        }
        if (cleaned.isEmpty() || cleaned == "." || cleaned == "..") {
            return defaultSharedFilename(mime, index)
        }
        return cleaned
    }

    private fun defaultSharedFilename(mime: String, index: Int): String {
        val suffix = if (index == 0) "" else "_${index + 1}"
        return when (mime) {
            "application/pdf" -> "paylasilan$suffix.pdf"
            "image/png" -> "paylasilan$suffix.png"
            "image/webp" -> "paylasilan$suffix.webp"
            "application/octet-stream", "application/zip", "application/x-questmark" -> "paylasilan$suffix.qmark"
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
        if (!isTrustedWebViewOrigin()) return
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

    fun applyTheme(mode: String, bgHex: String?) {
        runOnUiThread {
            val normalizedMode = mode.trim().lowercase()
            currentThemeMode = when (normalizedMode) {
                "dark", "light", "system" -> normalizedMode
                else -> "light"
            }
            val isDark = when (currentThemeMode) {
                "dark" -> true
                "light" -> false
                else -> isSystemNightMode(resources.configuration)
            }
            val parsedColor = if (bgHex != null && HEX_COLOR_REGEX.matches(bgHex.trim())) {
                try {
                    Color.parseColor(bgHex.trim())
                } catch (_: Exception) {
                    if (isDark) DARK_BG else LIGHT_BG
                }
            } else {
                if (isDark) DARK_BG else LIGHT_BG
            }
            applyThemeVisuals(isDark, parsedColor)
        }
    }

    fun openExternalUrl(url: String) {
        val trimmed = url.trim()
        if (trimmed.isEmpty()) return
        val uri = try {
            Uri.parse(trimmed)
        } catch (_: Exception) {
            return
        }
        val scheme = uri.scheme?.lowercase()
        if (scheme !in ALLOWED_EXTERNAL_SCHEMES) {
            Log.w(TAG, "Blocked external launch for disallowed scheme: $scheme")
            return
        }

        runOnUiThread {
            try {
                if (scheme == "mailto") {
                    val mailIntent = Intent(Intent.ACTION_SENDTO, uri).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    try {
                        startActivity(mailIntent)
                    } catch (_: Exception) {
                        val fallback = Intent(Intent.ACTION_VIEW, uri).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(fallback)
                    }
                } else {
                    val viewIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                        addCategory(Intent.CATEGORY_BROWSABLE)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(viewIntent)
                }
            } catch (_: Exception) {
                // Ignore if no external handler installed
            }
        }
    }

    fun requestNotificationPermission(callback: (String) -> Unit) {
        runOnUiThread {
            if (isFinishing || isDestroyed) {
                callback("denied")
                return@runOnUiThread
            }
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                val enabled = NotificationManagerCompat.from(this).areNotificationsEnabled()
                callback(if (enabled) "granted" else "denied")
                return@runOnUiThread
            }
            val alreadyGranted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (alreadyGranted) {
                val enabled = NotificationManagerCompat.from(this).areNotificationsEnabled()
                callback(if (enabled) "granted" else "denied")
                return@runOnUiThread
            }
            pendingNotificationCallbacks.add(callback)
            if (!notificationRequestInFlight) {
                notificationRequestInFlight = true
                try {
                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                } catch (e: Exception) {
                    Log.w(TAG, "Failed to request POST_NOTIFICATIONS permission", e)
                    notificationRequestInFlight = false
                    val callbacks = pendingNotificationCallbacks.toList()
                    pendingNotificationCallbacks.clear()
                    callbacks.forEach { it("denied") }
                }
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
        val decodedOnce = try {
            Uri.decode(path)
        } catch (_: Exception) {
            return null
        }
        val decodedTwice = try {
            Uri.decode(decodedOnce)
        } catch (_: Exception) {
            return null
        }
        val variants = arrayOf(path, decodedOnce, decodedTwice)
        if (variants.any { it.contains("..") || it.contains('\\') || it.contains('\u0000') }) {
            return null
        }

        var clean = decodedOnce.trimStart('/')
        if (clean.isEmpty()) {
            clean = "index.html"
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
            "Access-Control-Allow-Origin" to MainActivity.APP_ORIGIN,
            "Cache-Control" to if (isVolatile) "no-cache, no-store, must-revalidate" else "public, max-age=31536000",
            "X-Content-Type-Options" to "nosniff",
            "Referrer-Policy" to "no-referrer",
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
