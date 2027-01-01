package com.tapbytapeya.app

import com.tapbytapeya.app.FileSource.FILES
import com.tapbytapeya.app.FileSource.GALLERY
import com.tapbytapeya.app.FileSource.PHOTO
import com.tapbytapeya.app.FileSource.VIDEO
import org.junit.Assert.assertEquals
import org.junit.Test

class FileRequestTest {
    private fun sources(
        vararg types: String,
        hasCamera: Boolean = true,
    ) = FileRequest(arrayOf(*types), multiple = false).sources(hasCamera)

    @Test
    fun `offers the camera that fits what the page accepts`() {
        assertEquals(listOf(GALLERY, PHOTO, FILES), sources("image/jpeg", "image/png"))
        assertEquals(listOf(GALLERY, VIDEO, FILES), sources("video/*"))
        assertEquals(listOf(GALLERY, PHOTO, VIDEO, FILES), sources("image/*", "video/*"))
        assertEquals(listOf(GALLERY, PHOTO, FILES), sources("image/jpeg", "application/pdf"))
    }

    @Test
    fun `offers no camera on a device without one`() {
        assertEquals(listOf(GALLERY, FILES), sources("image/jpeg", hasCamera = false))
    }

    @Test
    fun `goes straight to the files when nothing else can answer`() {
        assertEquals(listOf(FILES), sources("application/pdf"))
        assertEquals(listOf(FILES), sources(""))
        assertEquals(listOf(FILES), sources())
    }
}
