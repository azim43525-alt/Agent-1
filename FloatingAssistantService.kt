package com.azimbhai.myaiagent.voice

import android.app.Notification
import android.app.Service
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.ImageButton
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.azimbhai.myaiagent.MainActivity
import com.azimbhai.myaiagent.MyAiAgentApp
import com.azimbhai.myaiagent.R
import com.azimbhai.myaiagent.alerts.BatteryMonitorReceiver

class FloatingAssistantService : Service() {
    private var windowManager: WindowManager? = null
    private var bubbleView: ImageButton? = null
    private var ttsManager: PersonaTtsManager? = null
    private var batteryReceiver: BatteryMonitorReceiver? = null

    override fun onCreate() {
        super.onCreate()
        ttsManager = PersonaTtsManager(this)
        startForeground(101, buildForegroundNotification())

        // Dynamically register battery receiver so Android 14 background charging & percentage alerts fire reliably
        batteryReceiver = BatteryMonitorReceiver()
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_BATTERY_CHANGED)
            addAction(Intent.ACTION_POWER_CONNECTED)
            addAction(Intent.ACTION_POWER_DISCONNECTED)
        }
        ContextCompat.registerReceiver(
            this,
            batteryReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )

        if (!Settings.canDrawOverlays(this)) {
            return
        }

        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            148,
            148,
            layoutType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 48
            y = 320
        }

        val btn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_launcher_foreground)
            setBackgroundColor(Color.TRANSPARENT)
            contentDescription = "My AI Agent Floating Assistant"
        }

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var moved = false

        btn.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - initialTouchX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (kotlin.math.abs(dx) > 10 || kotlin.math.abs(dy) > 10) moved = true
                    params.x = initialX + dx
                    params.y = initialY + dy
                    windowManager?.updateViewLayout(btn, params)
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        ttsManager?.speak("জি, বলুন! কী অবস্থা?")
                        val launch = Intent(this, MainActivity::class.java).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                        }
                        startActivity(launch)
                    }
                    true
                }
                else -> false
            }
        }

        bubbleView = btn
        windowManager?.addView(btn, params)
    }

    private fun buildForegroundNotification(): Notification {
        return NotificationCompat.Builder(this, MyAiAgentApp.CHANNEL_SERVICE)
            .setContentTitle(getString(R.string.app_name))
            .setContentText("Background voice, prayer & battery guard active")
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        batteryReceiver?.let {
            try {
                unregisterReceiver(it)
            } catch (_: Exception) {
            }
        }
        batteryReceiver = null
        bubbleView?.let { windowManager?.removeView(it) }
        ttsManager?.shutdown()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
