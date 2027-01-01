package com.tapbytapeya.app

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.MediaStore
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia

/** Where a file can come from. The same choices, in the same order, as iOS shows by itself. */
enum class FileSource(
    val label: String,
) {
    GALLERY("Choose from Gallery"),
    PHOTO("Take Photo"),
    VIDEO("Record Video"),
    FILES("Browse Files"),
}

/** What a page asked for with `<input type="file">`, and the Android screens that can answer it. */
class FileRequest(
    acceptTypes: Array<String>,
    private val multiple: Boolean,
) {
    private val types = acceptTypes.filter { it.contains('/') }.ifEmpty { listOf("*/*") }
    private val media = types.filter { isImage(it) || isVideo(it) }
    private val images = types.any(::isImage)
    private val videos = types.any(::isVideo)

    fun sources(hasCamera: Boolean): List<FileSource> =
        buildList {
            if (media.isNotEmpty()) add(FileSource.GALLERY)
            if (images && hasCamera) add(FileSource.PHOTO)
            if (videos && hasCamera) add(FileSource.VIDEO)
            add(FileSource.FILES)
        }

    /** Android's photo picker needs no permission. Phones without one get their own gallery app. */
    fun galleryIntent(activity: Activity): Intent {
        if (!PickVisualMedia.isPhotoPickerAvailable(activity)) return openIntent(Intent.ACTION_GET_CONTENT, media)
        val request =
            PickVisualMediaRequest(
                when {
                    !videos -> PickVisualMedia.ImageOnly
                    !images -> PickVisualMedia.VideoOnly
                    else -> PickVisualMedia.ImageAndVideo
                },
            )
        val intent =
            if (multiple) {
                PickMultipleVisualMedia().createIntent(activity, request)
            } else {
                PickVisualMedia().createIntent(activity, request)
            }
        return intent.putExtra(Intent.EXTRA_MIME_TYPES, media.toTypedArray())
    }

    fun filesIntent(): Intent = openIntent(Intent.ACTION_OPEN_DOCUMENT, types)

    private fun openIntent(
        action: String,
        types: List<String>,
    ): Intent =
        Intent(action)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(types.singleOrNull() ?: "*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)

    companion object {
        private fun isImage(type: String) = type.startsWith("image/")

        private fun isVideo(type: String) = type.startsWith("video/")

        fun hasCamera(activity: Activity) =
            activity.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)

        fun cameraIntent(
            source: FileSource,
            output: Uri,
        ): Intent =
            Intent(if (source == FileSource.VIDEO) MediaStore.ACTION_VIDEO_CAPTURE else MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, output)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
    }
}
