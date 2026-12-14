package com.azimbhai.myaiagent.social

import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.azimbhai.myaiagent.ai.SecureKeyStore
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File

class UploadWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    private val client = OkHttpClient()

    override suspend fun doWork(): Result {
        val platform = inputData.getString("platform") ?: "Facebook"
        val slot = inputData.getInt("slot", 1)
        val filePath = inputData.getString("file_path") ?: return Result.failure()
        val title = inputData.getString("title") ?: "My AI Agent Video"
        val caption = inputData.getString("caption") ?: ""
        val wifiOffAfter = inputData.getBoolean("wifi_off_after", false)

        val videoFile = File(filePath)
        if (!videoFile.exists()) return Result.failure()

        if (platform == "Facebook") {
            val keyStore = SecureKeyStore(applicationContext)
            val pair = keyStore.getFacebookToken(slot) ?: return Result.failure()
            val (pageId, token) = pair

            val body = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart("access_token", token)
                .addFormDataPart("title", title)
                .addFormDataPart("description", caption)
                .addFormDataPart(
                    "source",
                    videoFile.name,
                    videoFile.asRequestBody("video/mp4".toMediaType())
                )
                .build()

            val req = Request.Builder()
                .url("https://graph-video.facebook.com/v20.0/$pageId/videos")
                .post(body)
                .build()

            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return Result.retry()
            }
        }

        if (wifiOffAfter) {
            // Android 10+ (API 29+) disallows apps silently disabling Wi-Fi; open Quick Wi-Fi panel cleanly.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val panel = Intent(Settings.Panel.ACTION_WIFI).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                applicationContext.startActivity(panel)
            }
        }
        return Result.success()
    }
}

object UploadWorkManager {
    fun enqueueUpload(
        context: Context,
        platform: String,
        slot: Int,
        filePath: String,
        title: String,
        caption: String,
        wifiOffAfter: Boolean
    ) {
        val data = Data.Builder()
            .putString("platform", platform)
            .putInt("slot", slot)
            .putString("file_path", filePath)
            .putString("title", title)
            .putString("caption", caption)
            .putBoolean("wifi_off_after", wifiOffAfter)
            .build()

        val req = OneTimeWorkRequestBuilder<UploadWorker>()
            .setInputData(data)
            .build()
        WorkManager.getInstance(context).enqueue(req)
    }
}
