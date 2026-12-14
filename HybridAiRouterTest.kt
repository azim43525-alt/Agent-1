package com.azimbhai.myaiagent

import com.azimbhai.myaiagent.ai.RouterPreference
import com.azimbhai.myaiagent.notifications.AiNotificationListenerService
import com.azimbhai.myaiagent.voice.VoicePersona
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class HybridAiRouterTest {
    @Test
    fun voicePersonasExposeExpectedIdsAndVenomSubBassPitch() {
        assertEquals(3, VoicePersona.entries.size)
        assertTrue(VoicePersona.VENOM.pitch < VoicePersona.ZAYAN.pitch)
        assertTrue(VoicePersona.ZAYAN.pitch < VoicePersona.NEELA.pitch)
        assertEquals(0.55f, VoicePersona.VENOM.pitch, 0.001f)
    }

    @Test
    fun notificationBridgeReplyCapIsFive() {
        assertEquals(5, AiNotificationListenerService.MAX_REPLIES_PER_SENDER)
    }

    @Test
    fun routerPreferencesCoverAllThreeModes() {
        assertEquals(
            listOf(
                RouterPreference.AUTO_HYBRID,
                RouterPreference.LOCAL_ONLY,
                RouterPreference.GEMINI_CLOUD
            ),
            RouterPreference.entries
        )
    }
}
