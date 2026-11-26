package com.questmark.app

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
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
    private val ioExecutor: ExecutorService = Executors.newFixedThreadPool(4)

    @JavascriptInterface
    fun postMessage(jsonString: String) {
        val msg = try {
            JSONObject(jsonString)
        } catch (e: Exception) {
            return
        }

        val id = msg.optString("id", "")
        val method = msg.optString("method", "")
        val args = msg.optJSONObject("args") ?: JSONObject()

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
                val mode = args.optString("mode", "light")
                val bg = args.optString("bg", if (mode == "dark") "#111315" else "#F6F5F1")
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
            else -> {
                rejectJs(id, "Unknown bridge method: $method")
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
                val urlStr = args.optString("url", "")
                val method = args.optString("method", "GET").uppercase()
                val headersObj = args.optJSONObject("headers")
                val body = if (args.isNull("body")) null else args.optString("body", "")
                val timeoutMs = args.optInt("timeoutMs", 45_000).coerceIn(1_000, 120_000)

                val url = URL(urlStr)
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = timeoutMs
                    readTimeout = timeoutMs
                    instanceFollowRedirects = true
                    doInput = true
                }

                if (headersObj != null) {
                    val keys = headersObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        conn.setRequestProperty(k, headersObj.optString(k, ""))
                    }
                }

                if (body != null && (method == "POST" || method == "PUT" || method == "PATCH")) {
                    conn.doOutput = true
                    val bytes = body.toByteArray(StandardCharsets.UTF_8)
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
                    BufferedReader(InputStreamReader(stream, StandardCharsets.UTF_8)).use { it.readText() }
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

    private fun resolveJs(id: String, ok: Boolean, payloadJson: String) {
        if (id.isBlank()) return
        val quotedId = JSONObject.quote(id)
        val quotedPayload = JSONObject.quote(payloadJson)
        val js = "window.__qmNative && window.__qmNative.resolve($quotedId, $ok, $quotedPayload);"
        activity.runOnUiThread {
            webView.evaluateJavascript(js, null)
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
