package com.azimbhai.myaiagent.backup

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Backup & Restore Manager:
 * - Exports local JSON backup (Alarms, Prayer Settings, Battery Alerts, AI Reply History).
 * - Google Drive cloud sync requires Google Sign-In OAuth Client ID setup in Google Cloud Console.
 * - Android Play policy prevents non-default SMS apps from reading/backing up private device SMS logs.
 */
object DriveBackupManager {
    fun exportLocalJsonBackup(context: Context, memoriesList: List<Pair<String, String>>): File {
        val root = JSONObject().apply {
            put("appName", "My AI Agent")
            put("brand", "MY AGENT")
            put("owner", "Azim Bhai")
            put("exportedAtMs", System.currentTimeMillis())
            put("memories", JSONArray().apply {
                memoriesList.forEach { (cat, text) ->
                    put(JSONObject().apply {
                        put("category", cat)
                        put("content", text)
                    })
                }
            })
        }
        val outFile = File(context.filesDir, "my_ai_agent_backup.json")
        outFile.writeText(root.toString(2))
        return outFile
    }
}
