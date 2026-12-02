package com.questmark.app

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.util.Base64
import android.util.Log
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class SaveService(
    private val activity: MainActivity,
) {
    companion object {
        private const val TAG = "QuestmarkSave"
        private const val MAX_EXPORT_BYTES = 150L * 1024L * 1024L // 150 MB cap per export session
        private const val MAX_ACTIVE_SESSIONS = 8
        private const val MAX_FILENAME_LENGTH = 120
        private const val STALE_CACHE_MS = 24L * 60L * 60L * 1000L
    }

    private data class SaveSession(
        val handle: String,
        val name: String,
        val mime: String,
        val tempFile: File,
        val out: BufferedOutputStream,
        var bytesWritten: Long = 0L,
    )

    private data class PendingSafSave(
        val tempFile: File,
        val callback: (ok: Boolean, path: String?, canceled: Boolean, error: String?) -> Unit,
    )

    private val sessions = ConcurrentHashMap<String, SaveSession>()
    private val copyExecutor = Executors.newSingleThreadExecutor()
    private var pendingSaf: PendingSafSave? = null

    init {
        copyExecutor.execute {
            purgeStaleFiles(File(activity.cacheDir, "exports"))
            purgeStaleFiles(File(activity.cacheDir, "shared"))
        }
    }

    private val createDocumentLauncher = activity.registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val pending = pendingSaf
        pendingSaf = null
        if (pending == null) return@registerForActivityResult

        val uri = if (result.resultCode == Activity.RESULT_OK) result.data?.data else null
        if (uri == null) {
            pending.tempFile.delete()
            pending.callback(false, null, true, null)
            return@registerForActivityResult
        }

        copyExecutor.execute {
            try {
                activity.contentResolver.openOutputStream(uri)?.use { dest ->
                    FileInputStream(pending.tempFile).use { src ->
                        src.copyTo(dest)
                    }
                    dest.flush()
                } ?: throw IllegalStateException("Hedef dosya açılamadı")
                pending.tempFile.delete()
                pending.callback(true, uri.toString(), false, null)
            } catch (e: Exception) {
                pending.tempFile.delete()
                pending.callback(false, null, false, e.message ?: "Dosya yazılamadı")
            }
        }
    }

    fun begin(name: String, mime: String, totalBytes: Long): String {
        if (sessions.size >= MAX_ACTIVE_SESSIONS) {
            throw IllegalStateException("Too many concurrent export sessions")
        }
        if (totalBytes < 0L || totalBytes > MAX_EXPORT_BYTES) {
            throw IllegalArgumentException("Export size exceeds maximum allowed limit")
        }

        val handle = UUID.randomUUID().toString()
        val exportDir = File(activity.cacheDir, "exports").apply { mkdirs() }
        val safeName = sanitizeFilename(name)
        val safeMime = sanitizeMime(mime)
        val tempFile = resolveContainedFile(exportDir, "${handle}_$safeName")
        val out = BufferedOutputStream(FileOutputStream(tempFile), 64 * 1024)
        sessions[handle] = SaveSession(handle, safeName, safeMime, tempFile, out)
        return handle
    }

    fun appendChunk(handle: String, base64Data: String) {
        val session = sessions[handle] ?: throw IllegalArgumentException("Invalid save handle")
        if (base64Data.isEmpty()) return
        val bytes = Base64.decode(base64Data, Base64.DEFAULT)
        synchronized(session) {
            val nextTotal = session.bytesWritten + bytes.size.toLong()
            if (nextTotal > MAX_EXPORT_BYTES) {
                sessions.remove(handle)
                try {
                    session.out.close()
                } catch (_: Exception) {
                }
                session.tempFile.delete()
                throw IllegalArgumentException("Export file size limit exceeded")
            }
            session.out.write(bytes)
            session.bytesWritten = nextTotal
        }
    }

    fun finishSave(
        handle: String,
        callback: (ok: Boolean, path: String?, canceled: Boolean, error: String?) -> Unit,
    ) {
        val session = sessions.remove(handle)
        if (session == null) {
            callback(false, null, false, "Invalid save handle")
            return
        }

        copyExecutor.execute {
            try {
                synchronized(session) {
                    session.out.flush()
                    session.out.close()
                }
            } catch (e: Exception) {
                session.tempFile.delete()
                callback(false, null, false, e.message ?: "Temp file close failed")
                return@execute
            }

            activity.runOnUiThread {
                pendingSaf?.let {
                    it.tempFile.delete()
                    it.callback(false, null, true, null)
                }
                pendingSaf = PendingSafSave(session.tempFile, callback)

                val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = session.mime.ifBlank { "application/octet-stream" }
                    putExtra(Intent.EXTRA_TITLE, session.name)
                    putExtra(
                        DocumentsContract.EXTRA_INITIAL_URI,
                        Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADocuments%2FQuestmark"),
                    )
                }

                try {
                    createDocumentLauncher.launch(intent)
                } catch (e: Exception) {
                    pendingSaf = null
                    session.tempFile.delete()
                    callback(false, null, false, e.message ?: "SAF picker launch failed")
                }
            }
        }
    }

    fun finishShare(
        handle: String,
        callback: (ok: Boolean, error: String?) -> Unit,
    ) {
        val session = sessions.remove(handle)
        if (session == null) {
            callback(false, "Invalid share handle")
            return
        }

        copyExecutor.execute {
            try {
                synchronized(session) {
                    session.out.flush()
                    session.out.close()
                }

                val sharedDir = File(activity.cacheDir, "shared").apply { mkdirs() }
                val targetFile = resolveContainedFile(sharedDir, session.name)
                if (targetFile.exists()) targetFile.delete()
                if (!session.tempFile.renameTo(targetFile)) {
                    session.tempFile.copyTo(targetFile, overwrite = true)
                    session.tempFile.delete()
                }

                val uri = FileProvider.getUriForFile(
                    activity,
                    "${activity.packageName}.files",
                    targetFile,
                )

                val shareMime = session.mime.ifBlank { "*/*" }
                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = shareMime
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_SUBJECT, session.name)
                    clipData = ClipData.newRawUri(session.name, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }

                activity.runOnUiThread {
                    try {
                        activity.startActivity(Intent.createChooser(shareIntent, "Paylaş: ${session.name}"))
                        callback(true, null)
                    } catch (e: Exception) {
                        callback(false, e.message ?: "Paylaşım başlatılamadı")
                    }
                }
            } catch (e: Exception) {
                session.tempFile.delete()
                callback(false, e.message ?: "Paylaşım dosyası hazırlanamadı")
            }
        }
    }

    fun cleanup() {
        for (session in sessions.values) {
            try {
                session.out.close()
            } catch (_: Exception) {
            }
            session.tempFile.delete()
        }
        sessions.clear()
        copyExecutor.shutdownNow()
    }

    private fun resolveContainedFile(parentDir: File, fileName: String): File {
        val canonicalParent = parentDir.canonicalFile
        val candidate = File(canonicalParent, fileName).canonicalFile
        val prefix = canonicalParent.path + File.separator
        if (candidate.parentFile != canonicalParent || !candidate.path.startsWith(prefix)) {
            throw SecurityException("Path traversal blocked for filename")
        }
        return candidate
    }

    private fun sanitizeMime(raw: String): String {
        val cleaned = raw.replace(Regex("[\\r\\n\\p{Cntrl}]"), "").trim().lowercase()
        return if (cleaned.matches(Regex("^[a-z0-9.+\\-]+/[a-z0-9.+\\-]+$"))) {
            cleaned
        } else {
            "application/octet-stream"
        }
    }

    private fun sanitizeFilename(raw: String): String {
        // Strip any path segments before sanitizing individual characters
        val base = raw.substringAfterLast('/').substringAfterLast('\\')
        var cleaned = base
            .replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_")
            .trim()
        while (cleaned.contains("..")) {
            cleaned = cleaned.replace("..", "_")
        }
        cleaned = cleaned.trimStart('.', ' ').trimEnd('.', ' ')
        if (cleaned.length > MAX_FILENAME_LENGTH) {
            val dotIdx = cleaned.lastIndexOf('.')
            cleaned = if (dotIdx in 1 until cleaned.length - 1 && cleaned.length - dotIdx <= 12) {
                val ext = cleaned.substring(dotIdx)
                cleaned.substring(0, (MAX_FILENAME_LENGTH - ext.length).coerceAtLeast(1)) + ext
            } else {
                cleaned.substring(0, MAX_FILENAME_LENGTH)
            }
        }
        if (cleaned.isEmpty() || cleaned == "." || cleaned == "..") {
            return "questmark-dosya"
        }
        return cleaned
    }

    private fun purgeStaleFiles(dir: File) {
        try {
            if (!dir.exists() || !dir.isDirectory) return
            val cutoff = System.currentTimeMillis() - STALE_CACHE_MS
            dir.listFiles()?.forEach { file ->
                if (file.isFile && file.lastModified() < cutoff) {
                    file.delete()
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to purge stale cache files in ${dir.name}", e)
        }
    }
}
