# PERMISSIONS_GUIDE.md — Android & Browser Permissions

## 1. Android Manifest Permissions (`android/app/src/main/AndroidManifest.xml`)

| Permission | Protection Level | Why It Is Needed | Where Used |
| :--- | :--- | :--- | :--- |
| `INTERNET` | Normal | Calls Gemini API, Hugging Face GGUF downloads, and Facebook Graph video uploads | `GeminiCloudClient`, `LocalLlamaEngine`, `UploadWorker` |
| `ACCESS_NETWORK_STATE` | Normal | Detects online/offline connectivity before routing AI or uploads | `HybridAiRouter`, WorkManager |
| `ACCESS_WIFI_STATE` / `CHANGE_WIFI_STATE` | Normal | Displays Wi-Fi state and prompts Android Wi-Fi Settings panel after upload (Android 10+ prohibits silent background Wi-Fi off) | `UploadWorker` |
| `RECORD_AUDIO` | Runtime | Captures spoken voice commands and incoming voice clips when activated by user | `MainActivity`, `FloatingAssistantService` |
| `FOREGROUND_SERVICE` | Normal | Keeps floating assistant bubble and background battery/voice listeners alive | `FloatingAssistantService` |
| `FOREGROUND_SERVICE_MICROPHONE` | Foreground Service | Required on Android 14+ (`targetSdk 34`) for foreground services using microphone access | `FloatingAssistantService` |
| `FOREGROUND_SERVICE_DATA_SYNC` | Foreground Service | Supports background WorkManager uploads/sync on Android 14+ | `UploadWorkManager` |
| `POST_NOTIFICATIONS` | Runtime (Android 13+) | Shows prayer alerts, smart alarms, and foreground assistant persistent notification | `SmartAlarmReceiver`, `FloatingAssistantService` |
| `SYSTEM_ALERT_WINDOW` | Special User Grant | Draws the movable floating assistant bubble over other apps (user must grant manually in System Settings) | `MainActivity` -> `FloatingAssistantService` |
| `SCHEDULE_EXACT_ALARM` | Special / App-Op | Fires 5 daily prayer reminders and 20-minute waqt-ending alerts at exact minutes even in Doze mode | `PrayerReminderManager` |
| `RECEIVE_BOOT_COMPLETED` | Normal | Automatically reschedules daily prayer reminders after phone reboot | `BootReceiver` |
| `WAKE_LOCK` | Normal | Keeps CPU awake briefly during alarm ring / TTS playback / WorkManager jobs | Alarms & WorkManager |
| `READ_CONTACTS` | Runtime | Looks up contact phone numbers before opening a user-confirmed dialer prompt (`ACTION_DIAL`) | `MainActivity` |
| `CALL_PHONE` | Runtime | Declared for future direct-dial capability; current code safely uses `Intent.ACTION_DIAL` after explicit UI dialog confirmation | `MainActivity` |
| `READ_MEDIA_VIDEO` | Runtime (Android 13+) | Picks local video clips for `Media3 Transformer` multi-clip editing and social uploads | `VideoEditorManager` |
| `READ_MEDIA_AUDIO` | Runtime (Android 13+) | Picks background music or shared audio voice notes for Studio & Message transcription | `ShortsStudio` / `MainActivity` |
| `CAMERA` | Runtime | Optional capture of photos/video for AI Vision or Studio clips | Camera capture |
| `BIND_NOTIFICATION_LISTENER_SERVICE` | Special System Setting | Bound on `AiNotificationListenerService` so user can enable Notification Access for WhatsApp, Messenger, imo, SMS, and Prayer app readouts + inline auto-replies | `AiNotificationListenerService` |

---

## 2. Browser / PWA Permissions (`src/`)

- **Microphone (`getUserMedia`)**: Requested only when the user taps **Voice Command** or **Record Voice** (never auto-triggered on page load).
- **Notifications (`Notification.requestPermission`)**: Requested explicitly from Alerts / Hub to show prayer, alarm, battery, and scheduled post notifications.
- **Screen Wake Lock (`navigator.wakeLock`)**: Prevents screen sleep when **Screen Off Standby** or active session lock is enabled.
- **Screen Capture (`getDisplayMedia`)**: Captures a single frame when the user taps **See Screen** for Gemini Vision inspection.
- **Contact Picker (`navigator.contacts`)**: Supported on Android Chrome; falls back cleanly to manual contact management on desktop browsers.
- **Battery Status (`navigator.getBattery`)**: Supported on Chrome/Edge/Android WebView; displays unsupported notice on browsers like Safari/Firefox where the API is removed.
