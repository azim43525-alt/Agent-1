package com.azimbhai.myaiagent.notifications

import android.app.Notification
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.azimbhai.myaiagent.MyAiAgentApp
import com.azimbhai.myaiagent.ai.GeminiCloudClient
import com.azimbhai.myaiagent.ai.SecureKeyStore
import com.azimbhai.myaiagent.data.AiReplyHistoryEntity
import com.azimbhai.myaiagent.data.SenderReplyLimitEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Direct Native Notification Bridge — requires ZERO MacroDroid or third-party apps.
 * Reads WhatsApp, Messenger, imo & SMS notifications directly via Android NotificationListenerService,
 * enforces the strict 5-reply per-sender/session limit, replies inline via RemoteInput,
 * and saves ONLY AI-generated replies in privacy-safe Room history.
 */
class AiNotificationListenerService : NotificationListenerService() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val supportedPackages = mapOf(
        "com.whatsapp" to "WhatsApp",
        "com.facebook.orca" to "Messenger",
        "com.imo.android.imoim" to "imo",
        "com.google.android.apps.messaging" to "SMS"
    )

    private val prayerAppPackages = mapOf(
        "com.bitsmedia.android.muslimpro" to "Muslim Pro",
        "com.athan" to "Athan",
        "com.aladhan.app" to "Aladhan",
        "com.quran.labs.androidquran" to "Quran"
    )

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val pkg = sbn?.packageName ?: return
        val notif = sbn.notification ?: return
        val extras = notif.extras ?: return

        val sender = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: return
        val incomingText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim() ?: return
        if (incomingText.isBlank()) return

        // Bridge external Prayer App alerts (Muslim Pro / Athan) directly to voice
        val prayerApp = prayerAppPackages[pkg]
        if (prayerApp != null) {
            com.azimbhai.myaiagent.voice.PersonaTtsManager(applicationContext)
                .speak("আজিম ভাই, আপনার $prayerApp অ্যাপ থেকে নামাজের রিমাইন্ডার এসেছে: $sender — $incomingText")
            return
        }

        val appName = supportedPackages[pkg] ?: return
        val appBn = appNameToBengali(appName)
        val tts = com.azimbhai.myaiagent.voice.PersonaTtsManager(applicationContext)
        val lowerText = incomingText.lowercase()
        val isVoiceNotification =
            lowerText.contains("voice message") ||
                lowerText.contains("audio") ||
                lowerText.contains("ptt") ||
                lowerText.contains("🎤") ||
                lowerText.contains("🎵") ||
                incomingText.contains("ভয়েস")

        if (isVoiceNotification) {
            tts.speak("আজিম ভাই, $appBn $sender একটি ভয়েস মেসেজ পাঠিয়েছে। ভয়েসটা শুনতে ও কী বলেছে জানতে ভয়েস মেসেজটি My AI Agent-এ শেয়ার করুন।")
        } else {
            tts.speak("আজিম ভাই, $appBn $sender মেসেজ দিয়েছে। সে লিখেছে: $incomingText")
        }

        val replyAction = findReplyAction(notif) ?: return

        serviceScope.launch {
            val app = application as MyAiAgentApp
            val dao = app.database.messageHistoryDao()
            val sessionKey = "${sender.lowercase()}::${appName.lowercase()}"
            val currentCount = dao.getReplyCount(sessionKey) ?: 0

            if (currentCount >= MAX_REPLIES_PER_SENDER) {
                dao.insertHistory(
                    AiReplyHistoryEntity(
                        sender = sender,
                        sourceApp = appName,
                        aiReplyText = "[Auto-reply paused: 5 follow-up reply limit reached]",
                        detectedLanguage = "Auto",
                        replyCount = currentCount,
                        status = "limit-reached"
                    )
                )
                return@launch
            }

            val gemini = GeminiCloudClient(SecureKeyStore(applicationContext))
            val prompt = """
                You are My AI Agent, personal AI assistant of Azim Bhai.
                Sender "$sender" sent on $appName: "$incomingText".
                Reply politely IN THE EXACT SAME LANGUAGE AND SCRIPT as the sender's message.
                Mention that Azim Bhai is currently busy and will respond shortly. Keep it 1-2 short sentences.
            """.trimIndent()

            val replyResult = gemini.generateReply(prompt)
            val replyText = replyResult.getOrElse {
                if (incomingText.any { it in '\u0980'..'\u09FF' }) {
                    "আসসালামু আলাইকুম, আমি আজিম ভাইয়ের পার্সোনাল AI অ্যাসিস্ট্যান্ট। উনি এখন ব্যস্ত আছেন, ফ্রি হলেই আপনার মেসেজের উত্তর দেবেন।"
                } else {
                    "Hello, I am Azim Bhai's personal AI assistant. He is currently busy and will reply to you shortly."
                }
            }

            val nextCount = currentCount + 1
            sendInlineReply(replyAction, replyText)
            dao.saveReplyCount(SenderReplyLimitEntity(sessionKey = sessionKey, replyCount = nextCount))
            dao.insertHistory(
                AiReplyHistoryEntity(
                    sender = sender,
                    sourceApp = appName,
                    aiReplyText = replyText,
                    detectedLanguage = if (incomingText.any { it in '\u0980'..'\u09FF' }) "Bengali" else "Auto",
                    replyCount = nextCount,
                    status = "sent"
                )
            )
        }
    }

    private fun appNameToBengali(appName: String): String {
        return when (appName) {
            "WhatsApp" -> "হোয়াটসঅ্যাপে"
            "Messenger" -> "মেসেঞ্জারে"
            "imo" -> "ইমুতে"
            "SMS" -> "এসএমএস-এ"
            else -> "$appName-এ"
        }
    }

    private fun findReplyAction(notification: Notification): Notification.Action? {
        return notification.actions?.firstOrNull { action ->
            action.remoteInputs?.any { it.allowFreeFormInput } == true
        }
    }

    private fun sendInlineReply(action: Notification.Action, replyText: String) {
        val remoteInputs = action.remoteInputs ?: return
        val intent = Intent()
        val bundle = Bundle()
        for (ri: RemoteInput in remoteInputs) {
            bundle.putCharSequence(ri.resultKey, replyText)
        }
        RemoteInput.addResultsToIntent(remoteInputs, intent, bundle)
        try {
            action.actionIntent.send(applicationContext, 0, intent)
        } catch (_: Exception) {
            // PendingIntent cancelled
        }
    }

    companion object {
        const val MAX_REPLIES_PER_SENDER = 5
    }
}
