package com.azimbhai.myaiagent.alerts

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.azimbhai.myaiagent.MyAiAgentApp
import com.azimbhai.myaiagent.R
import com.azimbhai.myaiagent.voice.PersonaTtsManager
import java.util.Calendar

object PrayerReminderManager {
    private val dhakaDefaults = listOf(
        "ফজর" to "05:12",
        "যোহর" to "11:53",
        "আসর" to "15:38",
        "মাগরিব" to "17:14",
        "এশা" to "18:34"
    )

    private val waqtEndingAlerts = listOf(
        Triple("ফজর শেষ (২০ মিনিট বাকি)", "06:32", "ভাই, ফজরের নামাজের সময় শেষ হতে আর মাত্র ২০ মিনিট বাকি! সূর্যোদয়ের আগেই আদায় করে নিন।"),
        Triple("যোহর শেষ / আসর", "15:38", "ভাই, যোহরের নামাজের সময় শেষ হয়ে আসর শুরু হতে আর মাত্র ২০ মিনিট বাকি! বাকি থাকলে এখনি আদায় করে নিন।"),
        Triple("আসর শেষ / মাগরিব", "17:14", "ভাই, আসরের নামাজের সময় শেষ হয়ে মাগরিব শুরু হতে আর মাত্র ২০ মিনিট বাকি! তাড়াতাড়ি নামাজ পড়ে নিন।"),
        Triple("মাগরিব শেষ / এশা", "18:34", "ভাই, মাগরিবের নামাজের সময় শেষ হয়ে এশা শুরু হতে আর মাত্র ২০ মিনিট বাকি! বাকি থাকলে এখনি আদায় করে নিন।")
    )

    fun scheduleDhakaDefaults(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        dhakaDefaults.forEachIndexed { idx, (nameBn, hhmm) ->
            val parts = hhmm.split(":")
            val hour = parts[0].toInt()
            val min = parts[1].toInt()

            // Schedule at prayer start time
            scheduleDailyExact(
                am,
                context,
                2001 + idx * 2,
                hour,
                min,
                0,
                "$nameBn Prayer Time",
                "আজিম ভাই, এখন $nameBn নামাজের ওয়াক্ত শুরু হয়েছে ($hhmm)।"
            )
        }

        waqtEndingAlerts.forEachIndexed { idx, (label, hhmm, msgBn) ->
            val parts = hhmm.split(":")
            val hour = parts[0].toInt()
            val min = parts[1].toInt()
            scheduleDailyExact(
                am,
                context,
                2100 + idx,
                hour,
                min,
                -20,
                label,
                msgBn
            )
        }
    }

    private fun scheduleDailyExact(
        am: AlarmManager,
        context: Context,
        requestCode: Int,
        hour: Int,
        minute: Int,
        offsetMinutes: Int,
        title: String,
        spokenMessage: String
    ) {
        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            add(Calendar.MINUTE, offsetMinutes)
            if (timeInMillis <= System.currentTimeMillis()) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }
        val intent = Intent(context, SmartAlarmReceiver::class.java).apply {
            putExtra("title", title)
            putExtra("spoken_message", spokenMessage)
        }
        val pi = PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        try {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        } catch (_: SecurityException) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        }
    }
}

class SmartAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val title = intent.getStringExtra("title") ?: "My AI Agent Alarm"
        val spoken = intent.getStringExtra("spoken_message") ?: "অ্যালার্মের সময় হয়েছে!"
        PersonaTtsManager(context).speak(spoken)

        val notif = NotificationCompat.Builder(context, MyAiAgentApp.CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle(title)
            .setContentText(spoken)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(title.hashCode(), notif)
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS not granted yet
        }
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            PrayerReminderManager.scheduleDhakaDefaults(context)
        }
    }
}
