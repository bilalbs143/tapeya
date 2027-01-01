package com.tapbytapeya.app

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.OpenableColumns
import android.provider.Settings
import android.webkit.ValueCallback
import android.webkit.WebView
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebChromeClient
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Keeps what the user picked in an `<input type="file">` when Android closes the app behind the gallery.
 *
 * Android may destroy the screen ("Don't keep activities") or kill the whole app (low memory) while the gallery
 * covers it, then still delivers the pick to the restarted screen. Capacitor only remembers who asked in memory
 * and drops it (ionic-team/capacitor#8592). This notes that a gallery is open, and holds on to a pick nobody is
 * waiting for until `src/shared/native/filePickRecovery.ts` collects it. Normal picks are untouched.
 */
@CapacitorPlugin(name = "FilePickRecovery")
class FilePickRecoveryPlugin : Plugin() {
    private companion object {
        const val PREFS = "file_pick_recovery"
        const val PATH = "path"
        const val PID = "pid"
        const val MB = 1024 * 1024
    }

    private val prefs by lazy { context.getSharedPreferences(PREFS, Context.MODE_PRIVATE) }

    /** The page that opened the gallery is still alive, so the pick reaches it the normal way. */
    private var pageIsWaiting = false

    private var outcome = "missing"
    private var pickedUri: Uri? = null

    /** From `MainActivity.onCreate`, before the activity starts: the base class registers result launchers. */
    fun watchFileInputs() {
        bridge.webView.webChromeClient =
            object : BridgeWebChromeClient(bridge) {
                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams,
                ): Boolean {
                    markOpen(webView.url)
                    return super.onShowFileChooser(webView, { uris -> markClosed(); filePathCallback.onReceiveValue(uris) }, fileChooserParams)
                }
            }
    }

    /** From `MainActivity.onActivityResult`. */
    fun onActivityResult(
        resultCode: Int,
        data: Intent?,
    ) {
        // The first result is the gallery's; a later one must not replace it.
        if (!wasInterrupted() || outcome != "missing") return
        pickedUri = if (resultCode == Activity.RESULT_OK) data?.data ?: data?.clipData?.getItemAt(0)?.uri else null
        outcome = if (pickedUri != null) "picked" else "cancelled"
    }

    /** A gallery was opened, and the page that did so is gone. */
    private fun wasInterrupted() = !pageIsWaiting && prefs.contains(PID)

    private fun markOpen(url: String?) {
        pageIsWaiting = true
        // commit, not apply: the app may be killed at any moment from here.
        prefs
            .edit()
            .putString(PATH, url?.let { Uri.parse(it).path })
            .putInt(PID, Process.myPid())
            .commit()
    }

    private fun markClosed() {
        pageIsWaiting = false
        prefs.edit().clear().commit()
    }

    /** The pick that a restart interrupted, once; empty when there was none. */
    @PluginMethod
    fun take(call: PluginCall) {
        // On the main thread, like everything else here: Android hands the result to a restarted activity there
        // before running anything queued, so this can neither miss the result nor race with it.
        bridge.executeOnMainThread {
            if (!wasInterrupted()) {
                call.resolve()
                return@executeOnMainThread
            }
            val pid = prefs.getInt(PID, 0)
            val uri = pickedUri
            val pick = JSObject().put("path", prefs.getString(PATH, null)).put("outcome", outcome)
            markClosed()
            outcome = "missing"
            pickedUri = null
            // Asking the gallery about the file can be slow, so not on the main thread.
            bridge.execute {
                pick.put("device", device(pid))
                if (uri != null) pick.put("file", describe(uri))
                call.resolve(JSObject().put("pick", pick))
            }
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
