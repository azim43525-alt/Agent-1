package com.azimbhai.myaiagent.media

import android.content.Context
import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import java.io.File

object VideoEditorManager {
    fun exportMultiClip(
        context: Context,
        clipUris: List<Uri>,
        outputFile: File,
        onComplete: (Boolean, String) -> Unit
    ) {
        if (clipUris.isEmpty()) {
            onComplete(false, "Select at least one video clip.")
            return
        }
        val editedItems = clipUris.map { uri ->
            EditedMediaItem.Builder(MediaItem.fromUri(uri)).build()
        }
        val videoSeq = EditedMediaItemSequence(editedItems)
        val composition = Composition.Builder(listOf(videoSeq)).build()

        val transformer = Transformer.Builder(context)
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                    onComplete(true, "Exported cleanly to ${outputFile.absolutePath}")
                }

                override fun onError(
                    composition: Composition,
                    exportResult: ExportResult,
                    exportException: ExportException
                ) {
                    onComplete(false, exportException.message ?: "Media3 export failed.")
                }
            })
            .build()

        transformer.start(composition, outputFile.absolutePath)
    }
}
