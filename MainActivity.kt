package com.azimbhai.myaiagent

import android.Manifest
import android.content.Intent
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.azimbhai.myaiagent.ai.GeminiCloudClient
import com.azimbhai.myaiagent.ai.HybridAiRouter
import com.azimbhai.myaiagent.ai.LocalLlamaEngine
import com.azimbhai.myaiagent.ai.RouterPreference
import com.azimbhai.myaiagent.ai.SecureKeyStore
import com.azimbhai.myaiagent.backup.DriveBackupManager
import com.azimbhai.myaiagent.voice.FloatingAssistantService
import com.azimbhai.myaiagent.voice.PersonaTtsManager
import com.azimbhai.myaiagent.voice.VoicePersona
import kotlinx.coroutines.launch

data class UiChatItem(val sender: String, val body: String, val badge: String)

class MainActivity : ComponentActivity() {
    private val sharedAudioUriState = mutableStateOf<Uri?>(null)

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        extractSharedAudio(intent)

        val keyStore = SecureKeyStore(this)
        val localEngine = LocalLlamaEngine(this)
        val geminiClient = GeminiCloudClient(keyStore)
        val hybridRouter = HybridAiRouter(localEngine, geminiClient)
        val ttsManager = PersonaTtsManager(this)
        val app = application as MyAiAgentApp

        setContent {
            MaterialTheme {
                MyAiAgentRootScreen(
                    app = app,
                    keyStore = keyStore,
                    localEngine = localEngine,
                    hybridRouter = hybridRouter,
                    geminiClient = geminiClient,
                    ttsManager = ttsManager,
                    sharedAudioUri = sharedAudioUriState.value,
                    onConsumeSharedAudio = { sharedAudioUriState.value = null },
                    onRequestCorePermissions = {
                        val perms = buildList {
                            add(Manifest.permission.RECORD_AUDIO)
                            add(Manifest.permission.READ_CONTACTS)
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                add(Manifest.permission.POST_NOTIFICATIONS)
                            }
                        }.toTypedArray()
                        permissionLauncher.launch(perms)
                    }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractSharedAudio(intent)
    }

    private fun extractSharedAudio(intent: Intent?) {
        if (intent?.action == Intent.ACTION_SEND && intent.type?.startsWith("audio/") == true) {
            val uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
            }
            if (uri != null) {
                sharedAudioUriState.value = uri
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyAiAgentRootScreen(
    app: MyAiAgentApp,
    keyStore: SecureKeyStore,
    localEngine: LocalLlamaEngine,
    hybridRouter: HybridAiRouter,
    geminiClient: GeminiCloudClient,
    ttsManager: PersonaTtsManager,
    sharedAudioUri: Uri?,
    onConsumeSharedAudio: () -> Unit,
    onRequestCorePermissions: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selectedTab by remember { mutableIntStateOf(0) }
    var routerPref by remember { mutableStateOf(RouterPreference.AUTO_HYBRID) }
    var activePersona by remember { mutableStateOf(VoicePersona.NEELA) }
    var apiKeyInput by remember { mutableStateOf(keyStore.getGeminiApiKey()) }
    var callConfirmPhone by remember { mutableStateOf<Pair<String, String>?>(null) }
    var activeVoiceUri by remember { mutableStateOf<Uri?>(null) }
    var voiceSummaryText by remember { mutableStateOf<String?>(null) }
    var voicePlayer by remember { mutableStateOf<MediaPlayer?>(null) }

    androidx.compose.runtime.LaunchedEffect(sharedAudioUri) {
        val uri = sharedAudioUri ?: return@LaunchedEffect
        activeVoiceUri = uri
        selectedTab = 2
        voiceSummaryText = "ভয়েস মেসেজটি শোনা হচ্ছে ও বিশ্লেষণ চলছে..."
        onConsumeSharedAudio()
        val mime = context.contentResolver.getType(uri) ?: "audio/ogg"
        val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
        if (bytes != null && bytes.isNotEmpty()) {
            val res = geminiClient.transcribeVoiceNote(bytes, mime)
            val summary = res.getOrElse {
                "ভয়েস মেসেজটি প্লে করার জন্য প্রস্তুত, তবে ট্রান্সক্রাইব করতে Gemini API Key প্রয়োজন।"
            }
            voiceSummaryText = summary
            ttsManager.speak(summary, activePersona)
        }
    }

    val chatHistory = remember {
        mutableStateListOf(
            UiChatItem(
                "My AI Agent",
                "আসসালামু আলাইকুম আজিম ভাই! MY AGENT অন-ডিভাইস ও Gemini Hybrid AI প্রস্তুত।",
                "Local + Gemini Ready"
            )
        )
    }
    var promptText by remember { mutableStateOf("") }

    val aiReplyHistory by app.database.messageHistoryDao().observeHistory()
        .collectAsState(initial = emptyList())
    val localModelState by localEngine.state.collectAsState()

    if (callConfirmPhone != null) {
        val (name, phone) = callConfirmPhone!!
        AlertDialog(
            onDismissRequest = { callConfirmPhone = null },
            title = { Text("Call $name?") },
            text = { Text("Confirm dialing $phone using your device dialer.") },
            confirmButton = {
                Button(onClick = {
                    val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))
                    context.startActivity(intent)
                    callConfirmPhone = null
                }) {
                    Text("Call Now")
                }
            },
            dismissButton = {
                TextButton(onClick = { callConfirmPhone = null }) {
                    Text("Cancel")
                }
            }
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("My AI Agent", fontWeight = FontWeight.Bold)
                        Text(
                            "MY AGENT · Owner: Azim Bhai",
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar {
                listOf("Agent", "Models & AI", "Messages", "Alerts & Hub").forEachIndexed { i, label ->
                    NavigationBarItem(
                        selected = selectedTab == i,
                        onClick = { selectedTab = i },
                        icon = {},
                        label = { Text(label) }
                    )
                }
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp)
        ) {
            when (selectedTab) {
                0 -> {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        RouterPreference.entries.forEach { mode ->
                            OutlinedButton(onClick = { routerPref = mode }) {
                                Text(
                                    if (mode == routerPref) "✓ ${mode.name}" else mode.name,
                                    style = MaterialTheme.typography.labelSmall
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    LazyColumn(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(chatHistory) { item ->
                            Card(modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(12.dp)) {
                                    Text(
                                        "${item.sender} · ${item.badge}",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Spacer(Modifier.height(4.dp))
                                    Text(item.body)
                                }
                            }
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = promptText,
                            onValueChange = { promptText = it },
                            modifier = Modifier.weight(1f),
                            placeholder = { Text("Ask My AI Agent...") }
                        )
                        Button(onClick = {
                            val q = promptText.trim()
                            if (q.isEmpty()) return@Button
                            promptText = ""
                            chatHistory.add(UiChatItem("Azim Bhai", q, "User"))
                            scope.launch {
                                val res = hybridRouter.routeAndRespond(q, routerPref)
                                chatHistory.add(UiChatItem("My AI Agent", res.text, res.engineLabel))
                                ttsManager.speak(res.text, activePersona)
                            }
                        }) {
                            Text("Send")
                        }
                    }
                }

                1 -> {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        item {
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(14.dp)) {
                                    Text("Gemini Cloud API Key (Encrypted)", fontWeight = FontWeight.Bold)
                                    Spacer(Modifier.height(8.dp))
                                    OutlinedTextField(
                                        value = apiKeyInput,
                                        onValueChange = { apiKeyInput = it },
                                        modifier = Modifier.fillMaxWidth(),
                                        label = { Text("Enter Gemini API Key") }
                                    )
                                    Spacer(Modifier.height(8.dp))
                                    Button(onClick = { keyStore.saveGeminiApiKey(apiKeyInput) }) {
                                        Text("Save Encrypted Key")
                                    }
                                }
                            }
                        }
                        item {
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(14.dp)) {
                                    Text("Local GGUF Models (8 GB RAM / Dimensity 810)", fontWeight = FontWeight.Bold)
                                    Text(localModelState.statusMessage)
                                    Spacer(Modifier.height(8.dp))
                                    localEngine.availableModels.forEach { spec ->
                                        val downloaded = localEngine.isModelDownloaded(spec.id)
                                        Row(
                                            Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Text("${spec.displayName} (${spec.sizeGbLabel})", Modifier.weight(1f))
                                            if (downloaded) {
                                                OutlinedButton(onClick = { localEngine.deleteModel(spec.id) }) {
                                                    Text("Delete")
                                                }
                                            } else {
                                                Button(onClick = {
                                                    scope.launch { localEngine.downloadModelExplicitly(spec.id) }
                                                }) {
                                                    Text("Download")
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        item {
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(14.dp)) {
                                    Text("Voice Personas", fontWeight = FontWeight.Bold)
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        VoicePersona.entries.forEach { p ->
                                            Button(onClick = {
                                                activePersona = p
                                                ttsManager.activePersona = p
                                                ttsManager.speak("জি, আমি ${p.displayName}। প্রস্তুত আছি!", p)
                                            }) {
                                                Text(p.displayName)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                2 -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            "Privacy-Safe AI Reply History & Shared Voice Notes (WhatsApp, Messenger, imo & SMS)",
                            fontWeight = FontWeight.SemiBold
                        )
                        if (activeVoiceUri != null) {
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(12.dp)) {
                                    Text("Shared Incoming Voice Note", fontWeight = FontWeight.Bold)
                                    Spacer(Modifier.height(4.dp))
                                    Text(voiceSummaryText ?: "")
                                    Spacer(Modifier.height(8.dp))
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Button(onClick = {
                                            voicePlayer?.release()
                                            val mp = MediaPlayer()
                                            mp.setDataSource(context, activeVoiceUri!!)
                                            mp.prepare()
                                            mp.start()
                                            voicePlayer = mp
                                        }) {
                                            Text("Play Voice Note")
                                        }
                                        OutlinedButton(onClick = {
                                            voicePlayer?.stop()
                                            voicePlayer?.release()
                                            voicePlayer = null
                                        }) {
                                            Text("Stop")
                                        }
                                    }
                                }
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = {
                                context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                            }) {
                                Text("Enable Notification Access")
                            }
                            OutlinedButton(onClick = {
                                scope.launch { app.database.messageHistoryDao().clearHistory() }
                            }) {
                                Text("Clear History")
                            }
                        }
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(aiReplyHistory) { row ->
                                Card(Modifier.fillMaxWidth()) {
                                    Column(Modifier.padding(12.dp)) {
                                        Text(
                                            "To: ${row.sender} · ${row.sourceApp} · Reply #${row.replyCount}/5 (${row.status})",
                                            style = MaterialTheme.typography.labelSmall
                                        )
                                        Text(row.aiReplyText)
                                    }
                                }
                            }
                        }
                    }
                }

                3 -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(onClick = onRequestCorePermissions, modifier = Modifier.fillMaxWidth()) {
                            Text("Grant Core Permissions (Mic / Contacts / Alerts)")
                        }
                        Button(
                            onClick = {
                                if (!Settings.canDrawOverlays(context)) {
                                    val i = Intent(
                                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                        Uri.parse("package:${context.packageName}")
                                    )
                                    context.startActivity(i)
                                } else {
                                    context.startForegroundService(
                                        Intent(context, FloatingAssistantService::class.java)
                                    )
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Start Floating Assistant Bubble")
                        }
                        OutlinedButton(
                            onClick = {
                                DriveBackupManager.exportLocalJsonBackup(context, emptyList())
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Export Local JSON Backup")
                        }
                    }
                }
            }
        }
    }
}
