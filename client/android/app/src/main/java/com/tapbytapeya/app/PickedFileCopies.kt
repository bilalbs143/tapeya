package com.tapbytapeya.app

import android.app.Activity
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread

/**
 * Gives the WebView our own copy of each file picked in an `<input type="file">`.
 *
 * Android's photo picker reports the time of the pick as the file's "last modified" time, and that time can move
 * on when the file is opened again. The WebView then takes the file for changed and refuses every read
 * (NotReadableError; Chromium issue 40123366). A copy keeps its time, and stays readable for the whole upload.
 */
class PickedFileCopies(
    private val activity: Activity,
) {
    private companion object {
        const val SLOW_MS = 700L
        const val LIMIT_MS = 60_000L
        const val MAX_AGE_MS = 6 * 60 * 60_000L
        const val KEEP_FREE_BYTES = 200L * 1024 * 1024

        /** A file name may take 255 bytes, and a letter up to 3. */
        const val MAX_NAME = 70
    }

    private val context = activity.applicationContext
    private val authority = "${context.packageName}.fileprovider"
    private val folder = File(context.cacheDir, "picked-files")
    private val mainThread = Handler(Looper.getMainLooper())

    /** When the activity starts: the page that used the files is gone. Later on, an upload may be reading one. */
    fun deleteAllBut(keep: Uri?) = delete { it.name != keep?.folderName() }

    /** An empty file of ours for the camera to write to. */
    fun newCameraFile(extension: String): Uri {
        deleteForgotten()
        val file = newFile("camera-${System.currentTimeMillis()}.$extension")
        file.createNewFile()
        return uriOf(file)
    }

    /** False when the camera app ignored the file we gave it, as a few do. */
    fun isFilled(cameraFile: Uri) = (fileOf(cameraFile)?.length() ?: 0) > 0

    /** In an app that stays open for days, files no upload can still be using. */
    private fun deleteForgotten() {
        val limit = System.currentTimeMillis() - MAX_AGE_MS
        delete { it.lastModified() < limit }
    }

    private fun delete(which: (File) -> Boolean) {
        val old = folder.listFiles()?.filter(which) ?: return
        thread { old.forEach(File::deleteRecursively) }
    }

    /** A folder each, so a file can keep its own name. */
    private fun newFile(name: String) =
        File(folder, "${System.nanoTime()}/$name").also { it.parentFile?.mkdirs() }

    private fun uriOf(file: File) = FileProvider.getUriForFile(context, authority, file)

    private fun Uri.folderName() = pathSegments.dropLast(1).lastOrNull()

    /** `null` for a file of another app. */
    private fun fileOf(uri: Uri): File? {
        val folderName = uri.folderName()
        if (uri.authority != authority || folderName == null) return null
        return File(folder, "$folderName/${uri.lastPathSegment}")
    }

    /**
     * Calls back once, on the main thread, unless the activity is gone by then. A file that cannot be copied, or
     * not in time (a cloud file that never arrives), is passed on as it was picked.
     */
    fun copy(
        picked: List<Uri>,
        onReady: (Array<Uri>) -> Unit,
    ) {
        deleteForgotten()
        val showWait = Runnable { Toast.makeText(context, "Preparing your file…", Toast.LENGTH_LONG).show() }
        var answered = false

        // Main thread only, so the copy and the time limit cannot both answer.
        fun answer(files: Array<Uri>) {
            mainThread.removeCallbacks(showWait)
            if (answered || activity.isDestroyed) return
            answered = true
            onReady(files)
        }

        mainThread.postDelayed(showWait, SLOW_MS)
        mainThread.postDelayed({ answer(picked.toTypedArray()) }, LIMIT_MS)
        thread {
            val copies = picked.map { uri -> runCatching { copy(uri) }.getOrDefault(uri) }.toTypedArray()
            mainThread.post { answer(copies) }
        }
    }

    private fun copy(uri: Uri): Uri {
        if (fileOf(uri) != null) return uri
        val (name, size) = nameAndSize(uri)
        val target = newFile(name)
        try {
            if (size > folder.usableSpace - KEEP_FREE_BYTES) throw IOException("Not enough space for a copy")
            val source = context.contentResolver.openInputStream(uri) ?: throw IOException("No file behind the pick")
            source.use { input -> target.outputStream().use { input.copyTo(it) } }
            return uriOf(target)
        } catch (error: Exception) {
            target.parentFile?.deleteRecursively()
            throw error
        }
    }

    private fun nameAndSize(uri: Uri): Pair<String, Long> {
        var name = ""
        var size = 0L
        context.contentResolver
            .query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
            ?.use {
                if (it.moveToFirst()) {
                    name = it.getString(0).orEmpty()
                    size = it.getLong(1)
                }
            }
        // Comes from another app, so it must not be able to point outside our folder.
        name = name.substringAfterLast('/').trimStart('.').takeLast(MAX_NAME).ifEmpty { "file" }
        // The copy's type is read from its extension.
        if (MimeTypeMap.getSingleton().getMimeTypeFromExtension(File(name).extension.lowercase()) == null) {
            val type = context.contentResolver.getType(uri)
            MimeTypeMap.getSingleton().getExtensionFromMimeType(type)?.let { name += ".$it" }
        }
        return name to size
    }
}
