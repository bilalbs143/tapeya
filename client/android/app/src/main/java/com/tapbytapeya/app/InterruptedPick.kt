package com.tapbytapeya.app

import android.app.ActivityManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.OpenableColumns
import android.provider.Settings
import com.getcapacitor.Bridge
import com.getcapacitor.JSObject

/**
 * Keeps a pick when Android closes the app behind the gallery or the camera.
 *
 * Android may destroy the screen ("Don't keep activities") or kill the whole app (low memory) while another app
 * covers it, then still delivers the pick to the restarted screen, where the page that asked is gone. This notes on
 * disk that a picker is open, and holds on to such a pick until `src/shared/native/filePicker.ts` collects it.
 *
 * Main thread only: Android hands the result to a restarted activity there before running anything queued, so
 * [take] can neither miss the result nor race with it.
 */
class InterruptedPick(
    private val bridge: Bridge,
) {
    private companion object {
        const val PREFS = "file_pick_recovery"
        const val PATH = "path"
        const val PID = "pid"
        const val CAMERA_FILE = "camera_file"
        const val MB = 1024 * 1024
    }

    private val context = bridge.context
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private var outcome = "missing"
    private var file: Uri? = null

    /** The file the camera was told to write to, also after a restart. */
    val cameraFile: Uri? get() = prefs.getString(CAMERA_FILE, null)?.let(Uri::parse)

    /** commit, not apply: the app may be killed at any moment from here. */
    fun pickerOpened(
        pageUrl: String?,
        cameraFile: Uri?,
    ) {
        prefs
            .edit()
            .putString(PATH, pageUrl?.let { Uri.parse(it).path })
            .putInt(PID, Process.myPid())
            .putString(CAMERA_FILE, cameraFile?.toString())
            .commit()
    }

    fun pickerClosed() {
        prefs.edit().clear().commit()
    }

    /** A result arrived that no page is waiting for. */
    fun keep(files: List<Uri>) {
        file = files.firstOrNull()
        outcome = if (file == null) "cancelled" else "picked"
    }

    /** Calls back with the pick that a restart interrupted, once; `null` when there was none. */
    fun take(onReady: (JSObject?) -> Unit) {
        if (!prefs.contains(PID)) return onReady(null)
        val pid = prefs.getInt(PID, 0)
        val uri = file
        val pick = JSObject().put("path", prefs.getString(PATH, null)).put("outcome", outcome)
        pickerClosed()
        outcome = "missing"
        file = null
        // Asking the gallery about the file can be slow, so not on the main thread.
        bridge.execute {
            pick.put("device", device(pid))
            if (uri != null) pick.put("file", describe(uri))
            onReady(pick)
        }
    }

    private fun describe(uri: Uri): JSObject {
        val file =
            JSObject()
                .put("url", uri.toString().replaceFirst("content:/", bridge.localUrl + Bridge.CAPACITOR_CONTENT_START))
                .put("type", runCatching { context.contentResolver.getType(uri) }.getOrNull() ?: "")
                .put("name", "")
        runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                if (it.moveToFirst()) file.put("name", it.getString(0) ?: "")
            }
        }
        return file
    }

    /** For tracking only. No ids, file names or anything else about the user. */
    private fun device(pid: Int): JSObject {
        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val memory = ActivityManager.MemoryInfo().also(activityManager::getMemoryInfo)
        val sameProcess = pid == Process.myPid()
        val setting = Settings.Global.ALWAYS_FINISH_ACTIVITIES
        return JSObject()
            .put("model", "${Build.MANUFACTURER} ${Build.MODEL}")
            .put("android", Build.VERSION.RELEASE)
            .put("closed", if (sameProcess) "screen" else "app")
            .put("dontKeepActivities", Settings.Global.getInt(context.contentResolver, setting, 0) != 0)
            .put("ramMb", memory.totalMem / MB)
            .put("exitReason", if (sameProcess) null else exitReason(activityManager, pid))
    }

    /** Android's `ApplicationExitInfo.REASON_*` number for the killed app (Android 11+); 3 is low memory. */
    private fun exitReason(
        activityManager: ActivityManager,
        pid: Int,
    ): Int? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
        return runCatching {
            activityManager.getHistoricalProcessExitReasons(context.packageName, pid, 1).firstOrNull()?.reason
        }.getOrNull()
    }
}
