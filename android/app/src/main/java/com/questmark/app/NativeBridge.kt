package com.questmark.app

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class NativeBridge(
    private val activity: MainActivity,
    private val webView: WebView,
    private val saveService: SaveService,
) {
    companion object {
        private const val TAG = "QuestmarkBridge"
        private const val MAX_BRIDGE_PAYLOAD_CHARS = 2 * 1024 * 1024 // 2M chars (~1.5 MB raw)
        private const val MAX_HTTP_REQUEST_BYTES = 10 * 1024 * 1024 // 10 MB
        private const val MAX_HTTP_RESPONSE_BYTES = 8 * 1024 * 1024 // 8 MB
        private const val MAX_HTTP_HEADERS = 40
        private const val MAX_NOTIFICATION_TITLE_CHARS = 120
        private const val MAX_NOTIFICATION_BODY_CHARS = 320
        private val ALLOWED_HTTP_METHODS = setOf("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD")
    }

    private val ioExecutor: ExecutorService = Executors.newFixedThreadPool(4)

    /**
     * Direct theme sync hook for web code (`window.QuestmarkNative?.setTheme?.(mode)`),
     * verified on the UI thread against our trusted app origin before mutating system bars.
     */
    @JavascriptInterface
    fun setTheme(mode: String) {
        val normalized = mode.trim().lowercase()
        if (normalized != "light" && normalized != "dark" && normalized != "system") {
            return
        }
        activity.runOnUiThread {
            if (!activity.isTrustedWebViewOrigin()) {
                Log.w(TAG, "Blocked setTheme from untrusted origin")
                return@runOnUiThread
            }
            activity.applyTheme(normalized, null)
        }
    }

    @JavascriptInterface
    fun postMessage(jsonString: String) {
        if (jsonString.isEmpty() || jsonString.length > MAX_BRIDGE_PAYLOAD_CHARS) {
            Log.w(TAG, "Rejected oversized or empty bridge payload (${jsonString.length} chars)")
            return
        }

        val msg = try {
            JSONObject(jsonString)
        } catch (_: Exception) {
            return
        }

        val id = msg.optString("id", "")
        val method = msg.optString("method", "")
        val args = msg.optJSONObject("args") ?: JSONObject()

        // Strictly verify active WebView origin on UI thread before running ANY native method
        activity.runOnUiThread {
            if (!activity.isTrustedWebViewOrigin()) {
                Log.w(TAG, "Blocked bridge method '$method' from untrusted origin")
                return@runOnUiThread
            }

            when (method) {
                "saveBegin" -> handleSaveBegin(id, args)
                "saveChunk" -> handleSaveChunk(id, args)
                "saveEnd" -> handleSaveEnd(id, args)
                "http" -> handleHttp(id, args)
                "haptic" -> {
                    performHaptic(args.optString("kind", "light"))
                    resolveJs(id, true, "{}")
                }
                "setTheme" -> {
                    val mode = args.optString("mode", "light").trim().lowercase()
                    val bg = args.optString("bg", "").takeIf { it.isNotBlank() }
                    activity.applyTheme(mode, bg)
                    resolveJs(id, true, "{}")
                }
                "openExternal" -> {
                    val url = args.optString("url", "")
                    if (url.isNotBlank()) {
                        activity.openExternalUrl(url)
                    }
                    resolveJs(id, true, "{}")
                }
                "exitApp" -> {
                    resolveJs(id, true, "{}")
                    activity.exitApp()
                }
                "requestNotificationPermission" -> handleRequestNotificationPermission(id)
                "scheduleStreakReminder" -> handleScheduleStreakReminder(id, args)
                "cancelStreakReminder" -> handleCancelStreakReminder(id)
                else -> {
                    rejectJs(id, "Unknown bridge method: $method")
                }
            }
        }
    }

    private fun handleSaveBegin(id: String, args: JSONObject) {
        ioExecutor.execute {
            try {
                val name = args.optString("name", "questmark-dosya")
                val mime = args.optString("mime", "application/octet-stream")
                val totalBytes = args.optLong("totalBytes", 0L)
                val handle = saveService.begin(name, mime, totalBytes)
                val out = JSONObject().put("handle", handle)
                resolveJs(id, true, out.toString())
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "saveBegin failed")
            }
        }
    }

    private fun handleSaveChunk(id: String, args: JSONObject) {
        ioExecutor.execute {
            try {
                val handle = args.optString("handle", "")
                val b64 = args.optString("b64", "")
                saveService.appendChunk(handle, b64)
                resolveJs(id, true, "{}")
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "saveChunk failed")
            }
        }
    }

    private fun handleSaveEnd(id: String, args: JSONObject) {
        val handle = args.optString("handle", "")
        val action = args.optString("action", "save")
        if (action == "share") {
            saveService.finishShare(handle) { ok, error ->
                if (ok) {
                    resolveJs(id, true, JSONObject().put("ok", true).toString())
                } else {
                    rejectJs(id, error ?: "share failed")
                }
            }
        } else {
            saveService.finishSave(handle) { ok, path, canceled, error ->
                if (error != null) {
                    rejectJs(id, error)
                } else {
                    val out = JSONObject()
                        .put("ok", ok)
                        .put("canceled", canceled)
                    if (path != null) {
                        out.put("path", path)
                    }
                    resolveJs(id, true, out.toString())
                }
            }
        }
    }

    private fun handleHttp(id: String, args: JSONObject) {
        ioExecutor.execute {
            var conn: HttpURLConnection? = null
            try {
                val urlStr = args.optString("url", "").trim()
                val method = args.optString("method", "GET").trim().uppercase()
                val headersObj = args.optJSONObject("headers")
                val body = if (args.isNull("body")) null else args.optString("body", "")
                val timeoutMs = args.optInt("timeoutMs", 45_000).coerceIn(1_000, 120_000)

                if (method !in ALLOWED_HTTP_METHODS) {
                    rejectJs(id, "Unsupported HTTP method: $method")
                    return@execute
                }

                val url = URL(urlStr)
                if (!url.protocol.equals("https", ignoreCase = true) || url.host.isNullOrBlank()) {
                    rejectJs(id, "Only HTTPS URLs are permitted")
                    return@execute
                }

                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = timeoutMs
                    readTimeout = timeoutMs
                    // Prevent cross-protocol or silent redirect surprises; Java blocks HTTPS->HTTP by default
                    instanceFollowRedirects = false
                    doInput = true
                }

                if (headersObj != null) {
                    val keys = headersObj.keys()
                    var count = 0
                    while (keys.hasNext()) {
                        if (++count > MAX_HTTP_HEADERS) break
                        val k = keys.next()
                        val v = headersObj.optString(k, "")
                        if (k.contains('\r') || k.contains('\n') || v.contains('\r') || v.contains('\n')) {
                            continue
                        }
                        conn.setRequestProperty(k, v)
                    }
                }

                if (body != null && (method == "POST" || method == "PUT" || method == "PATCH")) {
                    val bytes = body.toByteArray(StandardCharsets.UTF_8)
                    if (bytes.size > MAX_HTTP_REQUEST_BYTES) {
                        rejectJs(id, "Request body exceeds size limit")
                        return@execute
                    }
                    conn.doOutput = true
                    conn.setFixedLengthStreamingMode(bytes.size)
                    conn.outputStream.use { os ->
                        os.write(bytes)
                        os.flush()
                    }
                }

                val status = conn.responseCode
                val stream = if (status in 200..399) {
                    conn.inputStream
                } else {
                    conn.errorStream ?: conn.inputStream
                }

                val text = if (stream != null) {
                    readStreamBounded(stream, MAX_HTTP_RESPONSE_BYTES)
                } else {
                    ""
                }

                val out = JSONObject()
                    .put("status", status)
                    .put("text", text)
                resolveJs(id, true, out.toString())
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "HTTP request failed")
            } finally {
                conn?.disconnect()
            }
        }
    }

    private fun readStreamBounded(stream: InputStream, maxBytes: Int): String {
        stream.use { input ->
            val out = ByteArrayOutputStream()
            val buf = ByteArray(16 * 1024)
            var total = 0
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                if (total + n > maxBytes) {
                    throw IllegalStateException("HTTP response exceeds maximum allowed size")
                }
                out.write(buf, 0, n)
                total += n
            }
            return out.toString(StandardCharsets.UTF_8.name())
        }
    }

    @Suppress("DEPRECATION")
    private fun performHaptic(kind: String) {
        try {
            val vibrator: Vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = activity.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                mgr?.defaultVibrator ?: return
            } else {
                activity.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
            }

            if (!vibrator.hasVibrator()) return

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val effect = when (kind) {
                    "light" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
                    "medium" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
                    "success" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_DOUBLE_CLICK)
                    "warning" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK)
                    else -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
                }
                vibrator.vibrate(effect)
            } else {
                val duration = when (kind) {
                    "light" -> 12L
                    "medium" -> 24L
                    "success" -> 32L
                    "warning" -> 45L
                    else -> 12L
                }
                vibrator.vibrate(
                    VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE),
                )
            }
        } catch (_: Exception) {
            // Ignore vibration failures on devices/emulators without vibrator
        }
    }

    private fun handleRequestNotificationPermission(id: String) {
        activity.requestNotificationPermission { status ->
            val out = JSONObject()
                .put("status", status)
                .put("granted", status == "granted")
            resolveJs(id, true, out.toString())
        }
    }

    private fun handleScheduleStreakReminder(id: String, args: JSONObject) {
        val rawHour = args.optInt("hour", -1)
        val rawMinute = args.optInt("minute", -1)
        if (rawHour !in 0..23 || rawMinute !in 0..59) {
            rejectJs(id, "Invalid reminder time (expected hour 0..23 and minute 0..59)")
            return
        }
        val title = sanitizeNotificationText(
            if (args.isNull("title")) "" else args.optString("title", ""),
            MAX_NOTIFICATION_TITLE_CHARS,
        )
        val body = sanitizeNotificationText(
            if (args.isNull("body")) "" else args.optString("body", ""),
            MAX_NOTIFICATION_BODY_CHARS,
        )
        val scheduled = StreakReminderScheduler.schedule(
            context = activity.applicationContext,
            hour = rawHour,
            minute = rawMinute,
            title = title,
            body = body,
        )
        resolveJs(id, true, JSONObject().put("ok", scheduled).toString())
    }

    private fun handleCancelStreakReminder(id: String) {
        StreakReminderScheduler.cancel(activity.applicationContext)
        resolveJs(id, true, JSONObject().put("ok", true).toString())
    }

    private fun sanitizeNotificationText(raw: String, maxChars: Int): String {
        val cleaned = raw
            .replace(Regex("[\\p{Cntrl}&&[^\\t\\n\\r]]"), "")
            .replace(Regex("[\\r\\n]+"), " ")
            .trim()
        return if (cleaned.length > maxChars) cleaned.substring(0, maxChars).trimEnd() else cleaned
    }

    private fun resolveJs(id: String, ok: Boolean, payloadJson: String) {
        if (id.isBlank()) return
        val quotedId = JSONObject.quote(id)
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        val quotedPayload = JSONObject.quote(payloadJson)
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        val js = "window.__qmNative && window.__qmNative.resolve($quotedId, $ok, $quotedPayload);"
        activity.runOnUiThread {
            if (!activity.isDestroyed && activity.isTrustedWebViewOrigin()) {
                webView.evaluateJavascript(js, null)
            }
        }
    }

    private fun rejectJs(id: String, message: String) {
        val errJson = JSONObject().put("error", message).toString()
        resolveJs(id, false, errJson)
    }

    fun shutdown() {
        ioExecutor.shutdownNow()
    }
}
