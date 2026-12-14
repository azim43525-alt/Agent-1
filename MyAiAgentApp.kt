package com.azimbhai.myaiagent

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.azimbhai.myaiagent.alerts.PrayerReminderManager
import com.azimbhai.myaiagent.data.AppDatabase

class MyAiAgentApp : Application() {
    lateinit var database: AppDatabase
        private set

    override fun onCreate() {
        super.onCreate()
        database = AppDatabase.getInstance(this)
        createNotificationChannels()
        PrayerReminderManager.scheduleDhakaDefaults(this)
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            val alertsChannel = NotificationChannel(
                CHANNEL_ALERTS,
                "My AI Agent Alerts & Prayer",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Smart alarms, prayer reminders, and battery voice notifications"
            }
            val bgChannel = NotificationChannel(
                CHANNEL_SERVICE,
                "My AI Agent Background Service",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Floating assistant bubble and background uploads"
            }
            nm.createNotificationChannel(alertsChannel)
            nm.createNotificationChannel(bgChannel)
        }
    }

    companion object {
        const val CHANNEL_ALERTS = "my_ai_agent_alerts"
        const val CHANNEL_SERVICE = "my_ai_agent_service"
    }
}
