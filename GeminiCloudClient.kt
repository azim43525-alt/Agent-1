package com.azimbhai.myaiagent.ai

import com.google.ai.client.generativeai.GenerativeModel
import com.google.ai.client.generativeai.type.content
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class GeminiCloudClient(private val keyStore: SecureKeyStore) {

    fun isConfigured(): Boolean = keyStore.getGeminiApiKey().isNotBlank()

    suspend fun generateReply(
        prompt: String,
        systemInstruction: String = "You are My AI Agent (MY AGENT), created by Azim Bhai. Respond warmly and concisely in the user's exact language."
    ): Result<String> = withContext(Dispatchers.IO) {
        val apiKey = keyStore.getGeminiApiKey()
        if (apiKey.isBlank()) {
            return@withContext Result.failure(
                IllegalStateException("Gemini API key is not configured. Add it in Settings > Gemini API.")
            )
        }
        try {
            val model = GenerativeModel(
                modelName = "gemini-2.5-flash",
                apiKey = apiKey,
                systemInstruction = content { text(systemInstruction) }
            )
            val response = model.generateContent(prompt)
            val reply = response.text?.trim()
                ?: return@withContext Result.failure(IllegalStateException("Empty response from Gemini."))
            Result.success(reply)
        } catch (e: Exception) {
            val msg = e.message ?: "Gemini request failed."
            val clean = if (msg.contains("429") || msg.contains("quota", ignoreCase = true)) {
                "Gemini API quota limit reached. Check billing/quota or switch to Local On-Device mode."
            } else {
                msg
            }
            Result.failure(IllegalStateException(clean))
        }
    }

    suspend fun transcribeVoiceNote(
        audioBytes: ByteArray,
        mimeType: String
    ): Result<String> = withContext(Dispatchers.IO) {
        val apiKey = keyStore.getGeminiApiKey()
        if (apiKey.isBlank()) {
            return@withContext Result.failure(
                IllegalStateException("Gemini API key is not configured.")
            )
        }
        try {
            val model = GenerativeModel(
                modelName = "gemini-2.5-flash",
                apiKey = apiKey,
                systemInstruction = content {
                    text("Listen carefully to the voice message and report clearly in natural Bengali what the sender said.")
                }
            )
            val response = model.generateContent(
                content {
                    blob(mimeType, audioBytes)
                    text("এই ভয়েস মেসেজটি শুনে স্পষ্ট বাংলায় বলুন প্রেরক ভয়েসে ঠিক কী বলেছে (কথাগুলো মূল ভাষায় উল্লেখ করে বাংলায় বুঝিয়ে দিন)।")
                }
            )
            val reply = response.text?.trim()
                ?: return@withContext Result.failure(IllegalStateException("Could not transcribe voice note."))
            Result.success(reply)
        } catch (e: Exception) {
            Result.failure(IllegalStateException(e.message ?: "Voice note processing failed."))
        }
    }
}
