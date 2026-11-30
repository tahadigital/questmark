package com.questmark.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.MediaStore
import android.util.Log
import android.webkit.ConsoleMessage
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File

class QmWebChromeClient(
    private val activity: MainActivity,
) : WebChromeClient() {

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraFile: File? = null
    private var pendingCameraUri: Uri? = null
    private var pendingParams: FileChooserParams? = null
    private var pendingWebPermission: PermissionRequest? = null

    private val fileChooserLauncher = activity.registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult

        val uris = extractSelectedUris(result.resultCode, result.data)
        callback.onReceiveValue(uris)
        pendingCameraFile = null
        pendingCameraUri = null
    }

    private val cameraPermissionForChooserLauncher = activity.registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val params = pendingParams
        pendingParams = null
        if (params != null && filePathCallback != null) {
            launchFileChooserInternal(params, allowCamera = granted)
        }
    }

    private val webPermissionsLauncher = activity.registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { grantMap ->
        val req = pendingWebPermission
        pendingWebPermission = null
        if (req == null) return@registerForActivityResult

        val grantedResources = mutableListOf<String>()
        for (resource in req.resources) {
            when (resource) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                    val ok = grantMap[Manifest.permission.CAMERA] == true ||
                        ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) ==
                        PackageManager.PERMISSION_GRANTED
                    if (ok) grantedResources.add(resource)
                }
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                    val ok = grantMap[Manifest.permission.RECORD_AUDIO] == true ||
                        ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) ==
                        PackageManager.PERMISSION_GRANTED
                    if (ok) grantedResources.add(resource)
                }
            }
        }

        try {
            if (grantedResources.isNotEmpty()) {
                req.grant(grantedResources.toTypedArray())
            } else {
                req.deny()
            }
        } catch (e: IllegalStateException) {
            Log.w("QmWebChromeClient", "WebView PermissionRequest already settled", e)
        }
    }

    override fun onShowFileChooser(
        webView: WebView,
        callback: ValueCallback<Array<Uri>>,
        fileChooserParams: FileChooserParams,
    ): Boolean {
        // Cancel any previously pending callback so WebView never gets stuck
        filePathCallback?.onReceiveValue(null)
        filePathCallback = callback
        pendingCameraFile = null
        pendingCameraUri = null

        val hasCameraPerm = ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.CAMERA,
        ) == PackageManager.PERMISSION_GRANTED

        if (fileChooserParams.isCaptureEnabled && !hasCameraPerm) {
            pendingParams = fileChooserParams
            cameraPermissionForChooserLauncher.launch(Manifest.permission.CAMERA)
            return true
        }

        launchFileChooserInternal(fileChooserParams, allowCamera = hasCameraPerm)
        return true
    }

    private fun launchFileChooserInternal(params: FileChooserParams, allowCamera: Boolean) {
        val acceptTypes = params.acceptTypes
            ?.flatMap { it.split(',') }
            ?.map { it.trim().lowercase() }
            ?.filter { it.isNotEmpty() }
            ?: emptyList()

        val allowMultiple = params.mode == FileChooserParams.MODE_OPEN_MULTIPLE
        val wantsQmark = acceptTypes.any { it.contains("qmark") || it == ".qmark" }
        val wantsPdfOnly = acceptTypes.isNotEmpty() && acceptTypes.all { it == "application/pdf" || it == ".pdf" }
        val acceptsImages = acceptTypes.isEmpty() || acceptTypes.any {
            it == "*/*" || it.startsWith("image/") || it in setOf(".png", ".jpg", ".jpeg", ".webp")
        }

        val cameraIntent: Intent? = if (allowCamera && acceptsImages) {
            createCameraIntent()
        } else {
            null
        }

        // Direct camera launch when `<input capture="environment">` was requested
        if (params.isCaptureEnabled && cameraIntent != null) {
            try {
                fileChooserLauncher.launch(cameraIntent)
                return
            } catch (_: Exception) {
                // Fall back to picker below
            }
        }

        val baseIntent = if (wantsQmark) {
            Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
            }
        } else if (wantsPdfOnly) {
            Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "application/pdf"
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
            }
        } else {
            Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = if (acceptsImages && acceptTypes.all { it.startsWith("image/") || it.startsWith(".") }) {
                    "image/*"
                } else {
                    "*/*"
                }
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
            }
        }

        val launchIntent = if (cameraIntent != null) {
            Intent.createChooser(baseIntent, "Görsel veya Kamera Seç").apply {
                putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(cameraIntent))
            }
        } else {
            Intent.createChooser(baseIntent, "Dosya Seç")
        }

        try {
            fileChooserLauncher.launch(launchIntent)
        } catch (e: Exception) {
            Log.e("QmWebChromeClient", "Failed to launch file chooser", e)
            filePathCallback?.onReceiveValue(null)
            filePathCallback = null
        }
    }

    private fun createCameraIntent(): Intent? {
        return try {
            val dir = File(activity.cacheDir, "camera").apply { mkdirs() }
            val photoFile = File(dir, "capture_${System.currentTimeMillis()}.jpg")
            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.files",
                photoFile,
            )
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            if (intent.resolveActivity(activity.packageManager) != null) {
                pendingCameraFile = photoFile
                pendingCameraUri = uri
                intent
            } else {
                null
            }
        } catch (e: Exception) {
            Log.w("QmWebChromeClient", "Unable to prepare camera intent", e)
            null
        }
    }

    private fun extractSelectedUris(resultCode: Int, data: Intent?): Array<Uri>? {
        if (resultCode != Activity.RESULT_OK) {
            return null
        }

        val uris = mutableListOf<Uri>()
        if (data != null) {
            val clip = data.clipData
            if (clip != null && clip.itemCount > 0) {
                for (i in 0 until clip.itemCount) {
                    clip.getItemAt(i)?.uri?.let { uris.add(it) }
                }
            } else {
                data.data?.let { uris.add(it) }
            }
        }

        if (uris.isEmpty()) {
            val camFile = pendingCameraFile
            val camUri = pendingCameraUri
            if (camFile != null && camUri != null && camFile.exists() && camFile.length() > 0L) {
                uris.add(camUri)
            }
        }

        return if (uris.isNotEmpty()) uris.toTypedArray() else null
    }

    override fun onPermissionRequest(request: PermissionRequest) {
        val supportedResources = mutableListOf<String>()
        val missingRuntimePerms = mutableListOf<String>()

        for (resource in request.resources) {
            when (resource) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                    supportedResources.add(resource)
                    if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) !=
                        PackageManager.PERMISSION_GRANTED
                    ) {
                        missingRuntimePerms.add(Manifest.permission.CAMERA)
                    }
                }
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                    supportedResources.add(resource)
                    if (ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) !=
                        PackageManager.PERMISSION_GRANTED
                    ) {
                        missingRuntimePerms.add(Manifest.permission.RECORD_AUDIO)
                    }
                }
            }
        }

        if (supportedResources.isEmpty()) {
            request.deny()
            return
        }

        if (missingRuntimePerms.isEmpty()) {
            activity.runOnUiThread {
                try {
                    request.grant(supportedResources.toTypedArray())
                } catch (e: IllegalStateException) {
                    Log.w("QmWebChromeClient", "WebView PermissionRequest already settled", e)
                }
            }
            return
        }

        activity.runOnUiThread {
            pendingWebPermission?.let { stale ->
                try {
                    stale.deny()
                } catch (_: Exception) {
                }
            }
            pendingWebPermission = request
            webPermissionsLauncher.launch(missingRuntimePerms.distinct().toTypedArray())
        }
    }

    override fun onPermissionRequestCanceled(request: PermissionRequest) {
        if (pendingWebPermission === request) {
            pendingWebPermission = null
        }
    }

    override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
        val msg = "${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})"
        when (consoleMessage.messageLevel()) {
            ConsoleMessage.MessageLevel.ERROR -> Log.e("QuestmarkWeb", msg)
            ConsoleMessage.MessageLevel.WARNING -> Log.w("QuestmarkWeb", msg)
            else -> Log.d("QuestmarkWeb", msg)
        }
        return true
    }
}
