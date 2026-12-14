package com.azimbhai.myaiagent.ai

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class SecureKeyStore(context: Context) {
    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val prefs = EncryptedSharedPreferences.create(
        context,
        "my_ai_agent_secure_prefs",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    fun saveGeminiApiKey(key: String) {
        prefs.edit().putString(KEY_GEMINI, key.trim()).apply()
    }

    fun getGeminiApiKey(): String = prefs.getString(KEY_GEMINI, "") ?: ""

    fun saveFacebookToken(slot: Int, pageId: String, token: String) {
        prefs.edit()
            .putString("fb_page_id_$slot", pageId.trim())
            .putString("fb_token_$slot", token.trim())
            .apply()
    }

    fun getFacebookToken(slot: Int): Pair<String, String>? {
        val pid = prefs.getString("fb_page_id_$slot", null) ?: return null
        val tok = prefs.getString("fb_token_$slot", null) ?: return null
        return pid to tok
    }

    fun clearFacebookSlot(slot: Int) {
        prefs.edit()
            .remove("fb_page_id_$slot")
            .remove("fb_token_$slot")
            .apply()
    }

    companion object {
        private const val KEY_GEMINI = "gemini_api_key"
    }
}
