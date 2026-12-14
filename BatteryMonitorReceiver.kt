package com.azimbhai.myaiagent.alerts

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import com.azimbhai.myaiagent.voice.PersonaTtsManager

class BatteryMonitorReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val prefs = context.getSharedPreferences("battery_alert_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("enabled", true)) return

        val action = intent.action ?: return
        val tts = PersonaTtsManager(context)

        when (action) {
            Intent.ACTION_POWER_CONNECTED -> {
                prefs.edit().putBoolean("low_sent", false).apply()
                tts.speak("চার্জার সংযুক্ত হয়েছে—ফোন এখন চার্জ হচ্ছে।")
            }
            Intent.ACTION_POWER_DISCONNECTED -> {
                prefs.edit().putBoolean("full_sent", false).apply()
                tts.speak("চার্জার খোলা হয়েছে।")
            }
            Intent.ACTION_BATTERY_CHANGED -> {
                val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
                val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
                val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
                val pct = if (level >= 0 && scale > 0) (level * 100) / scale else return
                val charging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                    status == BatteryManager.BATTERY_STATUS_FULL

                val threshold = prefs.getInt("low_threshold", 20)
                if (!charging && pct <= threshold && !prefs.getBoolean("low_sent", false)) {
                    prefs.edit().putBoolean("low_sent", true).apply()
                    tts.speak("আজিম ভাই, ফোনের চার্জ ${pct} শতাংশে নেমে এসেছে। চার্জার লাগান।")
                } else if (pct > threshold + 5) {
                    prefs.edit().putBoolean("low_sent", false).apply()
                }

                if (charging && pct >= 100 && !prefs.getBoolean("full_sent", false)) {
                    prefs.edit().putBoolean("full_sent", true).apply()
                    tts.speak("ফোন ১০০ শতাংশ চার্জ সম্পূর্ণ হয়েছে। এখন চার্জার খুলে ফেলতে পারেন।")
                }
            }
        }
    }
}
