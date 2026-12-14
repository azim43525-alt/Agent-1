# TECHNICAL_DOCUMENTATION.md — My AI Agent (`MY AGENT`)

## 1. System Architecture Overview

My AI Agent uses a **dual-target hybrid architecture**:

1. **Web / Installable PWA + Express Backend (`server.ts` + `src/`)**
   - **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons, compiled by Vite 8 with `vite-plugin-pwa` (Workbox service worker + `/sw-background.js`).
   - **Backend**: Express 4 running on Node.js (`tsx server.ts`), serving API routes under `/api/*` and `/auth/*`, plus Vite middleware in dev mode or static `dist/` in production.
   - **Persistence**:
     - Browser `localStorage` stores UI preferences, alarms, prayer settings, contacts, scheduled post metadata, and trimmed chat/inbox text (large audio/video data URLs are stripped before saving to avoid 5 MB quota overflow).
     - Server JSON store (`data/agent-store.json` managed by `server/agentStore.ts`) stores memories, to-do tasks, privacy-safe AI reply logs, per-sender reply counts, upload queue jobs, generated media history (bounded to 16 items), and verified Facebook Page slots.

2. **Native Android Companion App (`android/`)**
   - **UI**: Kotlin 2.0.20 + Jetpack Compose Material 3 (`minSdk = 28`, `targetSdk = 34`, `compileSdk = 35`, `arm64-v8a` ABI filter targeting 64-bit phones such as 8 GB RAM / Dimensity 810).
   - **Database**: Room (`AppDatabase.kt`, version 1, exported schema at `android/app/schemas/com.azimbhai.myaiagent.data.AppDatabase/1.json`) backed by SQLite `my_ai_agent.db` with three tables:
     - `ai_reply_history` (stores ONLY AI replies, sender display name, app name, detected language, reply count, status—never raw incoming private chats)
     - `sender_reply_limits` (`sessionKey = sender::app`, enforces max 5 auto-replies per sender session)
     - `memories` (saved personal facts/notes)
   - **Security**: `EncryptedSharedPreferences` (`SecureKeyStore.kt`, AES256-GCM / AES256-SIV) protects user-entered Gemini API keys and Facebook Page tokens on device.

---

## 2. Core Feature Mechanics

### 2.1 Hybrid AI Routing (`Auto Hybrid` / `Local On-Device` / `Gemini Cloud`)
- **Web (`tryLocalOnDeviceIntent` in `src/utils/audioAndDevice.ts`)**: Instantly executes common offline commands in Bengali/English (`voice_on`, `voice_off`, battery query, next Dhaka prayer time, screen off/wake, tab switches) with zero network latency. Complex reasoning, tool calls, and screen vision go to `/api/agent` (`gemini-4-hydrogen` primary, automatic fallback to `gemini-3.5-flash-lite`).
- **Android (`HybridAiRouter.kt` + `LocalLlamaEngine.kt`)**:
  - `LocalLlamaEngine` manages user-triggered (never automatic) GGUF model downloads (`Qwen3 4B Q4_K_M ~2.5 GB` or `Qwen2.5 3B Q4_K_M ~1.9 GB`) from Hugging Face into `context.filesDir/gguf_models` and inspects free RAM via `ActivityManager.MemoryInfo`.
  - Note: Native JNI `llama.cpp` inference binary bindings are **not** bundled in this Gradle template; `runFastLocalCommand` currently handles instant local command matching and memory guards while cloud reasoning calls `GeminiCloudClient` (`gemini-2.5-flash`).

### 2.2 Three Voice Personas (`Neela`, `Zayan`, `Venom`)
- **Web TTS Pipeline (`/api/tts` + `src/utils/audioAndDevice.ts`)**:
  - Single cohesive request per response prevents voice switching mid-sentence.
  - `neela` -> Gemini `Kore` voice; `zayan` -> Gemini `Puck` voice; `venom` -> Gemini `Fenrir` voice processed server-side through `ffmpeg` (`librubberband` formant-shifted pitch `0.66x` + sub-octave `0.50x` symbiote growl layer + `1100 Hz` grit clarity + stereo chorus + limiter) matching the acoustic profile (~73 Hz median F0) of `/public/assets/aistudio/venom-sound_e206c63d.mp3`.
  - If `ffmpeg` is unavailable on a host environment (`dspApplied: false`), the client automatically applies Web Audio `OfflineAudioContext` symbiote DSP.
  - Saying/testing `"We are Venom"` or clicking **Original Sound** in **Hub** plays `/assets/aistudio/venom-sound_e206c63d.mp3` directly.
- **TTS Quota & Timeout Handling**: Per-model 30-minute cooldown prevents repeated 429 failures (`gemini-3.8-flash-lite-tts` -> `gemini-3.8-flash-tts` -> `gemini-4-live` WebSocket audio fallback).

### 2.3 Message Assistant & Incoming Voice Note Processing
- **Web (`MessagesPanel.tsx` + `/api/messages/auto-reply` + `/api/messages/incoming`)**:
  - Supports text notifications and audio voice notes (file picker `.opus/.ogg/.mp3/.wav/.m4a/.webm` or live mic capture).
  - Gemini multimodal transcription listens strictly for audible speech (`[অস্পষ্ট ভয়েস / কিছু শোনা যায়নি]` on silent/unclear audio—anti-hallucination rule), generates a natural Bengali readout (`"আজিম ভাই, হোয়াটসঅ্যাপে/মেসেঞ্জারে/ইমুতে [নাম] মেসেজ দিয়েছে..."`), and drafts a language-matched reply capped at **5 follow-ups per sender/session**.
- **Android Native (`AiNotificationListenerService.kt` + `MainActivity.kt`)**:
  - Reads WhatsApp (`com.whatsapp`), Messenger (`com.facebook.orca`), imo (`com.imo.android.imoim`), SMS (`com.google.android.apps.messaging`), and Prayer apps aloud via `PersonaTtsManager`.
  - Sends inline replies via Android `Notification.Action` `RemoteInput` when Busy Mode is active.
  - Because Android isolates third-party app voice files (`.opus`) inside private app storage, `MainActivity` registers an `ACTION_SEND` (`audio/*`) Share Sheet intent filter so users can share any voice note directly to My AI Agent for `MediaPlayer` playback + Gemini audio transcription.

### 2.4 Direct Prompt-to-Video / Shorts & Creative Studio
- **Agent Chat (`generate_ai_video` / `generate_ai_image` tools)** and **ShortsStudio (`ShortsStudio.tsx`)**:
  - Supports `9:16` Shorts and `16:9` standard videos via `/api/media/generate-video` (`gemini-omni-1.2-flash` Interactions API) and thumbnails/posters via `/api/media/generate-image` (`gemini-3.1-flash-lite-image`).
  - Requires a **billing-enabled Gemini API key**; returns HTTP `402` with `requiresPaidKey: true` when using free-tier keys, and provides a one-tap handoff to the free **Local Canvas Video Studio** (`MediaRecorder` `.webm` export + Bengali `.SRT` subtitle generator + voiceover/BGM mixer).
- **Android Native (`VideoEditorManager.kt`)**: Uses AndroidX `Media3 Transformer` for multi-clip hardware composition export.

### 2.5 Alarms, Prayer Times, Battery & Social Scheduler
- **Prayer Times**: Live Aladhan Hanafi API (`/api/prayer-times`) by city or GPS, offline Dhaka fallback defaults, or custom text sync from Mosque/Muslim Pro schedules; warns **20 minutes before current waqt ends** and at exact waqt start.
- **Android Alarms & Battery (`PrayerReminderManager.kt`, `BatteryMonitorReceiver.kt`)**: Exact alarms (`AlarmManager.setExactAndAllowWhileIdle`), `BOOT_COMPLETED` rescheduling, and foreground battery charging/low/full announcements.
- **Social Uploads (`SchedulerPanel.tsx`, `server.ts`, `UploadWorkManager.kt`)**: Dual YouTube Channel OAuth 2.0 + resumable upload + dual Facebook Page Graph API (`v20.0`) upload.
