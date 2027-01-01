package com.tapbytapeya.app

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.appcompat.app.AlertDialog
import androidx.core.content.ContextCompat
import com.getcapacitor.BridgeWebChromeClient
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The Android side of every file pick: `pickFiles` in `src/shared/files` opens an `<input type="file">`, and this
 * answers it instead of Capacitor. It asks where from ([FileRequest]), gets the camera permission, hands the page our
 * own copy of each file ([PickedFileCopies]) and survives a restart of the app behind the picker ([InterruptedPick]).
 *
 * The input is what carries the files to the page on purpose: it is the one route into a WebView that gives a real
 * file on disk. Anything sent over the plugin bridge would have to fit in memory.
 */
@CapacitorPlugin(name = "FilePicker")
class FilePickerPlugin : Plugin() {
    private lateinit var copies: PickedFileCopies
    private lateinit var interrupted: InterruptedPick
    private lateinit var picker: ActivityResultLauncher<Intent>
    private lateinit var cameraPermission: ActivityResultLauncher<String>

    /** The page's input. Chromium wants exactly one answer for each. */
    private var page: ValueCallback<Array<Uri>>? = null
    private var onCameraAllowed: (() -> Unit)? = null
    private var problem: String? = null

    /** During `MainActivity.onCreate`, the only time Android lets us register for results. */
    override fun load() {
        interrupted = InterruptedPick(bridge)
        copies = PickedFileCopies(activity).apply { deleteAllBut(interrupted.cameraFile) }
        picker = bridge.registerForActivityResult(StartActivityForResult(), ::onPicked)
        cameraPermission =
            bridge.registerForActivityResult(RequestPermission()) { allowed ->
                if (allowed) {
                    onCameraAllowed?.invoke()
                } else {
                    refuse("camera_denied")
                }
            }
        val chromeClient =
            object : BridgeWebChromeClient(bridge) {
                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams,
                ): Boolean {
                    answer(null)
                    page = filePathCallback
                    problem = null
                    val multiple = fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE
                    askWhereFrom(FileRequest(fileChooserParams.acceptTypes, multiple))
                    return true
                }
            }
        // Queued: Capacitor sets its own right after loading the plugins.
        bridge.executeOnMainThread { bridge.webView.webChromeClient = chromeClient }
    }

    private fun askWhereFrom(request: FileRequest) {
        val sources = request.sources(FileRequest.hasCamera(activity))
        if (sources.size == 1) return open(sources.first(), request)
        AlertDialog
            .Builder(activity)
            .setItems(sources.map { it.label }.toTypedArray()) { _, index -> open(sources[index], request) }
            .setOnCancelListener { answer(null) }
            .show()
    }

    private fun open(
        source: FileSource,
        request: FileRequest,
    ) {
        when (source) {
            FileSource.GALLERY -> launch(request.galleryIntent(activity))
            FileSource.FILES -> launch(request.filesIntent())
            FileSource.PHOTO, FileSource.VIDEO -> withCamera { openCamera(source) }
        }
    }

    private fun openCamera(source: FileSource) {
        val output = copies.newCameraFile(if (source == FileSource.VIDEO) "mp4" else "jpg")
        launch(FileRequest.cameraIntent(source, output), output)
    }

    /** The manifest declares the camera for going live, so Android wants it granted before opening a camera app too. */
    private fun withCamera(action: () -> Unit) {
        val permission = Manifest.permission.CAMERA
        if (ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED) return action()
        onCameraAllowed = action
        cameraPermission.launch(permission)
    }

    private fun launch(
        intent: Intent,
        cameraFile: Uri? = null,
    ) {
        interrupted.pickerOpened(bridge.webView.url, cameraFile)
        try {
            picker.launch(intent)
        } catch (_: ActivityNotFoundException) {
            interrupted.pickerClosed()
            refuse("no_app")
        }
    }

    private fun onPicked(result: ActivityResult) {
        val files = if (result.resultCode == Activity.RESULT_OK) filesIn(result.data) else emptyList()
        val asking = page ?: return interrupted.keep(files)
        interrupted.pickerClosed()
        if (files.isEmpty()) return answer(null)
        // A new pick may have taken over while we copied.
        copies.copy(files) { if (page === asking) answer(it) }
    }

    private fun filesIn(data: Intent?): List<Uri> {
        interrupted.cameraFile?.let { if (copies.isFilled(it)) return listOf(it) }
        val several = data?.clipData
        if (several != null) return List(several.itemCount) { several.getItemAt(it).uri }
        return listOfNotNull(data?.data)
    }

    private fun refuse(why: String) {
        problem = why
        answer(null)
    }

    /** `null`: nothing was picked. */
    private fun answer(files: Array<Uri>?) {
        page?.onReceiveValue(files)
        page = null
    }

    /** Why the last pick came back empty, once; no code when the user just closed it. */
    @PluginMethod
    fun takeProblem(call: PluginCall) {
        bridge.executeOnMainThread {
            call.resolve(JSObject().put("code", problem))
            problem = null
        }
    }

    /** The pick that a restart interrupted, once; empty when there was none. */
    @PluginMethod
    fun takeInterrupted(call: PluginCall) {
        bridge.executeOnMainThread {
            if (page != null) return@executeOnMainThread call.resolve()
            interrupted.take { pick -> call.resolve(JSObject().put("pick", pick)) }
        }
    }
}
