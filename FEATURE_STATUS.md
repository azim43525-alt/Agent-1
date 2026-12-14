# FEATURE_STATUS.md — Honest Implementation & Verification Matrix

## 1. Implemented and Tested
- **Web Full-Stack Build & Type Check**: `vite build` (`compile_applet`) and `tsc --noEmit` (`lint_applet`) pass cleanly with zero errors.
- **Automated Web/Backend Unit Tests (`tests/agent.test.ts`)**: 7/7 tests passing via `npm test` covering offline Bengali/English intents (`voice_on`, `voice_off`, battery, prayer), `parsePrayerAppScheduleText`, Bengali time math (`formatRemainingBn`), language detection, voice persona metadata, OAuth CSRF nonce/state verification, and strict `My AI Agent` / `MY AGENT` branding checks.
- **Voice Personas (`Neela`, `Zayan`, `Venom`) & Server Venom Symbiote DSP**:
  - Verified live via `/api/tts`: `venom` runs deterministic `ffmpeg` (`librubberband` pitch `0.66x` + sub-octave `0.50x` symbiote layer + chorus/limiter) producing 24 kHz stereo WAV (`dspApplied: true`), while `/assets/aistudio/venom-sound_e206c63d.mp3` serves `200 OK` for exact reference playback.
  - Mic listening defaults `false` (`mpa_continuous_voice_v2`) so listening never auto-starts on app open.
- **Multilingual Auto-Reply & Incoming Voice Note Processing (`/api/messages/auto-reply`)**:
  - Verified live on WhatsApp text (`spokenSummaryBn` states `"হোয়াটসঅ্যাপে"`, sender name, and content) and silent WAV audio (anti-hallucination returns `[অস্পষ্ট ভয়েস / কিছু শোনা যায়নি]` rather than inventing text).
  - Enforces 5-reply per-sender/session limit and privacy-safe reply-only history (`server/agentStore.ts`).
- **Direct Prompt-to-Shorts (`9:16`) & Prompt-to-Video (`16:9`) Tool Routing (`/api/agent`)**:
  - Verified live that natural Bengali prompts trigger `generate_ai_video` with accurate `format` (`"shorts"` or `"video"`), `duration`, `title`, and `caption`, routing cleanly to `/api/media/generate-video` and pre-filling `ShortsStudio`.
- **Aladhan Live Prayer Times & Background Tab Architecture**:
  - `/api/prayer-times` live fetch + Dhaka Hanafi fallback, 20-minute waqt-ending alerts, and dedicated **Background** bottom/top tab (`BackgroundPanel.tsx`).

## 2. Implemented but Not Tested (Live Hardware / External Device Runs Pending)
- **Android APK Compilation & On-Device Runtime**: All Kotlin source files (`MainActivity.kt`, `AiNotificationListenerService.kt`, `FloatingAssistantService.kt`, `PrayerReminderManager.kt`, `BatteryMonitorReceiver.kt`, `VideoEditorManager.kt`, `UploadWorkManager.kt`, `AppDatabase.kt`, `HybridAiRouterTest.kt`) were written/updated and checked structurally, **but Gradle/JDK is not installed in the web export container**, so APK compilation and physical device testing must be executed via **GitHub Actions (`.github/workflows/android-apk.yml`)** or Android Studio.
- **Android Shared Voice Note Flow (`ACTION_SEND` `audio/*`)**: Manifest filter + `MainActivity` `MediaPlayer` + `GeminiCloudClient.transcribeVoiceNote` are implemented but untested on an actual Android phone.
- **Web Local Canvas Video Exporter (`ShortsStudio.tsx`)**: Multi-clip timeline, audio mixing, watermark, and `.webm` `MediaRecorder` export are implemented in browser UI; end-to-end download output should be verified interactively in Chrome.
- **Screen Vision (`getDisplayMedia`) & Screen-Off Standby Overlay**: Implemented in `AgentWorkspace.tsx` / `ScreenOffStandby.tsx`; requires live interactive browser testing.

## 3. Requires API Credentials
- **`GEMINI_API_KEY`**: Required in `.env` (web server) or Android `SecureKeyStore` (in-app Hub/Models tab) for Gemini chat, TTS, audio transcription, and vision.
- **Billing-Enabled `GEMINI_API_KEY` (Paid Tier)**: Required for `/api/media/generate-video` (`gemini-omni-1.2-flash`) and `/api/media/generate-image` (`gemini-3.1-flash-lite-image`). Free-tier keys receive HTTP `402` (`requiresPaidKey: true`) with automatic fallback guidance to the free Local Canvas Studio.
- **`YOUTUBE_CLIENT_ID` & `YOUTUBE_CLIENT_SECRET`**: Required in `.env` + Google Cloud Console OAuth setup for real YouTube Channel 1 & 2 video uploads.
- **Facebook Page ID & Page Access Token**: Required from Meta for Developers for Page 1 & 2 uploads (`SchedulerPanel.tsx` / `UploadWorkManager.kt`).

## 4. Requires Backend Deployment
- **Full-Stack Features (`server.ts`)**: Gemini server proxy, server-side Venom `ffmpeg` DSP, `/api/messages/incoming` webhook receiver, `/auth/youtube` OAuth callbacks, `/api/facebook/upload`, and persistent `data/agent-store.json` require deploying Node.js (`server.ts`) with `ffmpeg` (`Dockerfile` provided). Static-only frontend hosting (e.g., GitHub Pages) cannot run `/api/*` routes.

## 5. Requires Android User Permission
- **Notification Access (`BIND_NOTIFICATION_LISTENER_SERVICE`)**: User must manually enable in Android Settings for `AiNotificationListenerService` to read WhatsApp, Messenger, imo, SMS, and Prayer notifications aloud and reply inline.
- **Draw Over Other Apps (`SYSTEM_ALERT_WINDOW`)**: Required for `FloatingAssistantService` bubble.
- **Runtime Permissions**: Microphone (`RECORD_AUDIO`), Notifications (`POST_NOTIFICATIONS`), Contacts (`READ_CONTACTS`), Media Audio/Video (`READ_MEDIA_AUDIO`, `READ_MEDIA_VIDEO`), Camera (`CAMERA`), Exact Alarms (`SCHEDULE_EXACT_ALARM`).

## 6. Not Implemented or Blocked by Platform Restrictions
- **Automatic Direct Reading of WhatsApp/Messenger/imo Private `.opus` Voice Files**: Blocked by Android OS app-sandbox security. Supported workaround implemented: Share the voice note from WhatsApp/imo/Messenger into **My AI Agent** (Android Share Sheet `audio/*`) or upload/record in **Messages** tab.
- **True Local GGUF Token Inference on Android**: `LocalLlamaEngine.kt` downloads and verifies GGUF files + RAM budget cleanly, **but native C++/JNI `llama.cpp` inference bindings are not yet compiled into the Android module** (current local engine handles instant command intents and memory guardrails).
- **Silent Programmatic Wi-Fi Toggle on Android 10+**: Blocked by Android API 29+ OS restrictions. Implemented compliant fallback (`Settings.Panel.ACTION_WIFI` Quick Settings panel after upload).
- **Google Drive OAuth Cloud Sync & Device SMS Backup**: Android `DriveBackupManager.kt` implements real **local JSON backup export/restore**; Google Drive OAuth upload is not wired with a Drive client ID, and reading device SMS inbox is omitted due to Google Play default-SMS policy restrictions.
- **Local `gradle-wrapper.jar` Binary**: Not generated inside this Node-only container; `.github/workflows/android-apk.yml` provisions Gradle 8.7 cleanly in CI.
