package com.azimbhai.myaiagent.voice

import android.content.Context
import android.speech.tts.TextToSpeech
import java.util.Locale

enum class VoicePersona(
    val displayName: String,
    val pitch: Float,
    val rate: Float
) {
    NEELA("Neela", 1.07f, 0.99f),
    ZAYAN("Zayan", 0.90f, 0.96f),
    VENOM("Venom", 0.55f, 0.88f)
}

class PersonaTtsManager(context: Context) {
    private val appContext = context.applicationContext
    private var tts: TextToSpeech? = null
    private var ready = false
    private var referencePlayer: android.media.MediaPlayer? = null
    var activePersona: VoicePersona = VoicePersona.NEELA

    init {
        tts = TextToSpeech(appContext) { status ->
            ready = (status == TextToSpeech.SUCCESS)
        }
    }

    fun playVenomReference() {
        try {
            referencePlayer?.release()
            val resId = appContext.resources.getIdentifier("venom_reference", "raw", appContext.packageName)
            if (resId != 0) {
                referencePlayer = android.media.MediaPlayer.create(appContext, resId)?.apply {
                    setOnCompletionListener { mp ->
                        mp.release()
                        if (referencePlayer === mp) referencePlayer = null
                    }
                    start()
                }
            }
        } catch (_: Exception) {
            // ignore playback errors
        }
    }

    fun speak(text: String, persona: VoicePersona = activePersona) {
        if (!ready || text.isBlank()) return
        if (persona == VoicePersona.VENOM && text.trim().equals("We are Venom", ignoreCase = true)) {
            playVenomReference()
            return
        }
        val isBengali = text.any { it in '\u0980'..'\u09FF' }
        val locale = if (isBengali) Locale("bn", "BD") else Locale.US
        tts?.language = locale

        val matchingVoices = tts?.voices
            ?.filter { it.locale.language == locale.language }
            .orEmpty()
        val chosen = matchingVoices.firstOrNull { voice ->
            val n = voice.name.lowercase()
            when (persona) {
                VoicePersona.NEELA -> n.contains("female") || n.contains("neural") || n.contains("network")
                VoicePersona.ZAYAN, VoicePersona.VENOM -> n.contains("male") || n.contains("network")
            }
        } ?: matchingVoices.firstOrNull()
        if (chosen != null) {
            tts?.voice = chosen
        }

        tts?.setPitch(persona.pitch)
        tts?.setSpeechRate(persona.rate)
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "my_ai_agent_${System.currentTimeMillis()}")
    }

    fun shutdown() {
        referencePlayer?.release()
        referencePlayer = null
        tts?.stop()
        tts?.shutdown()
    }
}
