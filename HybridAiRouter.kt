package com.azimbhai.myaiagent.ai

enum class RouterPreference {
    AUTO_HYBRID,
    LOCAL_ONLY,
    GEMINI_CLOUD
}

data class HybridResponse(
    val text: String,
    val engineLabel: String
)

class HybridAiRouter(
    private val localEngine: LocalLlamaEngine,
    private val geminiClient: GeminiCloudClient
) {
    suspend fun routeAndRespond(
        userText: String,
        preference: RouterPreference = RouterPreference.AUTO_HYBRID
    ): HybridResponse {
        val trimmed = userText.trim()
        if (preference != RouterPreference.GEMINI_CLOUD) {
            val instant = localEngine.runFastLocalCommand(trimmed)
            if (instant != null) {
                return HybridResponse(text = instant, engineLabel = "Local On-Device")
            }
        }

        if (preference == RouterPreference.LOCAL_ONLY) {
            return HybridResponse(
                text = "আমি এখন লোকাল অন-ডিভাইস মোডে আছি। জটিল প্রশ্নের জন্য Auto বা Gemini Cloud চালু করুন।",
                engineLabel = "Local On-Device"
            )
        }

        val cloudResult = geminiClient.generateReply(trimmed)
        return cloudResult.fold(
            onSuccess = { HybridResponse(text = it, engineLabel = "Gemini AI") },
            onFailure = { err ->
                HybridResponse(
                    text = err.message ?: "Gemini connection failed.",
                    engineLabel = "Connection Notice"
                )
            }
        )
    }
}
