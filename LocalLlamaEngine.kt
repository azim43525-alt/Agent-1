package com.azimbhai.myaiagent.ai

import android.app.ActivityManager
import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream

data class LocalModelSpec(
    val id: String,
    val displayName: String,
    val fileName: String,
    val sizeGbLabel: String,
    val downloadUrl: String,
    val recommendedRamGb: Int
)

data class LocalRuntimeState(
    val activeModelId: String = "qwen3_4b_q4_k_m",
    val isDownloading: Boolean = false,
    val downloadProgressPct: Int = 0,
    val contextLength: Int = 4096,
    val useGpuAcceleration: Boolean = false,
    val statusMessage: String = "Ready (Download model explicitly to run GGUF offline)"
)

/**
 * Memory-aware On-Device LLM Manager targeting Dimensity 810 / 8 GB RAM Android 14 devices.
 * Never auto-downloads multi-GB files without explicit user confirmation.
 */
class LocalLlamaEngine(private val context: Context) {

    val availableModels = listOf(
        LocalModelSpec(
            id = "qwen3_4b_q4_k_m",
            displayName = "Qwen3 4B GGUF Q4_K_M (Preferred)",
            fileName = "Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
            sizeGbLabel = "~2.5 GB",
            downloadUrl = "https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/qwen3-4b-q4_k_m.gguf",
            recommendedRamGb = 6
        ),
        LocalModelSpec(
            id = "qwen2_5_3b_q4_k_m",
            displayName = "Qwen2.5 3B Instruct GGUF Q4_K_M (Fallback)",
            fileName = "Qwen2.5-3B-Instruct-Q4_K_M.gguf",
            sizeGbLabel = "~1.9 GB",
            downloadUrl = "https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf",
            recommendedRamGb = 4
        )
    )

    private val _state = MutableStateFlow(LocalRuntimeState())
    val state: StateFlow<LocalRuntimeState> = _state.asStateFlow()

    private val client = OkHttpClient()

    private fun modelsDir(): File = File(context.filesDir, "gguf_models").apply { mkdirs() }

    fun isModelDownloaded(modelId: String): Boolean {
        val spec = availableModels.find { it.id == modelId } ?: return false
        val file = File(modelsDir(), spec.fileName)
        return file.exists() && file.length() > 100_000_000L
    }

    fun getAvailableMemoryMb(): Long {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val info = ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        return info.availMem / (1024L * 1024L)
    }

    fun updateRuntimeSettings(contextLength: Int, useGpu: Boolean) {
        _state.value = _state.value.copy(
            contextLength = contextLength.coerceIn(1024, 8192),
            useGpuAcceleration = useGpu
        )
    }

    suspend fun downloadModelExplicitly(modelId: String) = withContext(Dispatchers.IO) {
        val spec = availableModels.find { it.id == modelId } ?: return@withContext
        val targetFile = File(modelsDir(), spec.fileName)
        _state.value = _state.value.copy(
            activeModelId = modelId,
            isDownloading = true,
            downloadProgressPct = 0,
            statusMessage = "Downloading ${spec.displayName} (${spec.sizeGbLabel})..."
        )

        try {
            val req = Request.Builder().url(spec.downloadUrl).build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    throw IllegalStateException("Download error HTTP ${resp.code}")
                }
                val body = resp.body ?: throw IllegalStateException("Empty response body")
                val total = body.contentLength().coerceAtLeast(1L)
                body.byteStream().use { input ->
                    FileOutputStream(targetFile).use { output ->
                        val buffer = ByteArray(64 * 1024)
                        var copied = 0L
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            output.write(buffer, 0, read)
                            copied += read
                            val pct = ((copied * 100) / total).toInt().coerceIn(0, 100)
                            if (pct != _state.value.downloadProgressPct) {
                                _state.value = _state.value.copy(downloadProgressPct = pct)
                            }
                        }
                    }
                }
            }
            _state.value = _state.value.copy(
                isDownloading = false,
                downloadProgressPct = 100,
                statusMessage = "${spec.displayName} ready on device."
            )
        } catch (e: Exception) {
            if (targetFile.exists()) targetFile.delete()
            _state.value = _state.value.copy(
                isDownloading = false,
                downloadProgressPct = 0,
                statusMessage = "Download failed: ${e.message}"
            )
        }
    }

    fun deleteModel(modelId: String) {
        val spec = availableModels.find { it.id == modelId } ?: return
        val f = File(modelsDir(), spec.fileName)
        if (f.exists()) f.delete()
        _state.value = _state.value.copy(statusMessage = "${spec.displayName} deleted from storage.")
    }

    fun runFastLocalCommand(prompt: String): String? {
        val lower = prompt.trim().lowercase()
        if (lower == "hey agent" || lower == "hey agent!" || lower == "hi agent") {
            return "জি, বলুন! কী অবস্থা?"
        }
        val availMb = getAvailableMemoryMb()
        if (availMb < 900) {
            return "লোকাল র‍্যাম কম (${availMb} MB ফ্রি); নিরাপদভাবে হালকা উত্তর দিচ্ছি।"
        }
        return null
    }
}
