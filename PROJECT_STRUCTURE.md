# PROJECT_STRUCTURE.md — My AI Agent (`MY AGENT`)

Official Application Name: **My AI Agent** (`MY AGENT`)  
Owner Identity: **Azim Bhai**

This project contains a unified **Full-Stack Web/PWA application** (React + Vite + Express/TypeScript backend) and a **Native Android Kotlin/Jetpack Compose companion application** configured for GitHub Actions APK builds.

---

## Top-Level Directory Map

```text
.
├── .env.example                    # Safe environment variable template (zero real secrets)
├── .gitignore                      # Excludes node_modules, dist, dev-dist, data/, .env*, keystores, APKs, ZIPs
├── .github/
│   └── workflows/
│       ├── android-apk.yml         # GitHub Actions CI: Android unit tests + Debug & Unsigned Release APK builds
│       └── web-ci.yml              # GitHub Actions CI: TypeScript lint, Node unit tests, and Vite production build
├── Dockerfile                      # Production container with Node 22 + ffmpeg (librubberband) for Venom audio mastering
├── package.json                    # Web/backend dependencies and scripts (`dev`, `build`, `start`, `lint`, `test`)
├── bun.lock                        # Dependency lockfile
├── tsconfig.json                   # TypeScript compiler settings
├── vite.config.ts                  # Vite + Tailwind v4 + VitePWA workbox configuration
├── index.html                      # Web/PWA HTML shell
├── metadata.json                   # Runtime capability manifest
├── server.ts                       # Express backend API, Gemini integration, TTS/Venom DSP, OAuth & Facebook/YouTube handlers
├── server/
│   ├── agentStore.ts               # JSON file persistence manager (`data/agent-store.json` created at runtime)
│   └── oauthHelpers.ts             # CSRF state/nonce verification & YouTube OAuth session helper
├── public/
│   ├── assets/aistudio/
│   │   └── venom-sound_e206c63d.mp3 # Uploaded reference clip for the Venom voice persona
│   ├── apple-touch-icon.png        # iOS home-screen icon
│   ├── icon.svg                    # App vector icon
│   ├── pwa-192x192.png             # PWA 192px icon
│   ├── pwa-512x512.png             # PWA 512px icon
│   ├── pwa-maskable-512x512.png    # PWA maskable icon
│   └── sw-background.js            # Service Worker notification/background helper script
├── src/
│   ├── main.tsx                    # React DOM entry point
│   ├── index.css                   # Tailwind CSS entry
│   ├── App.tsx                     # Root state coordinator, Hybrid AI router, voice capture, alarms, prayer & tab shell
│   ├── types/agent.ts              # Shared TypeScript interfaces (Chat, Alarms, Battery, Prayer, Studio, Messages, Social)
│   ├── utils/audioAndDevice.ts     # Voice personas (`neela`, `zayan`, `venom`), TTS client/fallback, local intents, SRT & prayer parser
│   ├── hooks/
│   │   ├── usePWAInstall.ts        # PWA install prompt & online/offline status hooks
│   │   └── useYouTubeAuth.ts       # Multi-slot (Channel 1 & 2) YouTube OAuth + chunked video upload hook
│   ├── lib/oauthOrigin.ts          # Browser origin helper for OAuth popup messaging
│   └── components/
│       ├── AgentWorkspace.tsx      # Chat, Voice Command mic bar, Screen Vision, and direct AI Video/Shorts chat cards
│       ├── AlertsPrayerPanel.tsx   # Repeat alarms, custom ringtones, Aladhan/GPS/manual Prayer reminders, battery alerts
│       ├── MessagesPanel.tsx       # WhatsApp/Messenger/imo/SMS message readout, audio voice-note uploader/recorder & 5-reply cap
│       ├── ShortsStudio.tsx        # Multi-clip canvas timeline editor, SRT export, AI Image/Shorts/Video generator
│       ├── SchedulerPanel.tsx      # Dual YouTube & dual Facebook Page scheduled upload queue
│       ├── BackgroundPanel.tsx     # Consolidated view of background alarms, prayer alerts, auto-reply, tasks & device toggles
│       ├── HubPanel.tsx            # Hybrid AI router settings, Voice Persona selector/preview, memory, contacts, JSON backup
│       ├── FloatingBubble.tsx      # In-app floating assistant quick-action bubble
│       └── ScreenOffStandby.tsx    # Battery-saving OLED standby overlay with wake-word listening
├── tests/
│   └── agent.test.ts               # Automated Node/TS test suite (`npm test`)
├── android/                        # Native Android Kotlin + Jetpack Compose project
│   ├── gradlew                     # POSIX Gradle launcher script (delegates to wrapper JAR or system `gradle`)
│   ├── gradlew.bat                 # Windows Gradle launcher script
│   ├── build.gradle.kts            # Top-level Gradle plugin declarations
│   ├── settings.gradle.kts         # Gradle plugin & Maven repository configuration
│   ├── gradle.properties           # JVM heap (`-Xmx3072m`), AndroidX, nonTransitiveRClass
│   ├── gradle/
│   │   ├── libs.versions.toml      # Gradle Version Catalog (AGP 8.5.2, Kotlin 2.0.20, Compose BOM, Room, Media3, GenAI)
│   │   └── wrapper/
│   │       └── gradle-wrapper.properties # Pins Gradle 8.7 distribution URL
│   └── app/
│       ├── build.gradle.kts        # Android module config (`com.azimbhai.myaiagent`, minSdk 28, compileSdk 35, targetSdk 34, KSP)
│       ├── proguard-rules.pro      # ProGuard/R8 keep rules for release builds
│       ├── schemas/com.azimbhai.myaiagent.data.AppDatabase/1.json # Exported Room v1 SQLite database schema
│       └── src/
│           ├── test/java/com/azimbhai/myaiagent/HybridAiRouterTest.kt # Android JUnit4 unit tests
│           └── main/
│               ├── AndroidManifest.xml
│               ├── res/
│               │   ├── drawable/ic_launcher_foreground.xml
│               │   ├── mipmap-anydpi-v26/ic_launcher*.xml
│               │   ├── raw/venom_reference.mp3
│               │   └── values/{strings.xml,themes.xml}
│               └── java/com/azimbhai/myaiagent/
│                   ├── MyAiAgentApp.kt
│                   ├── MainActivity.kt
│                   ├── ai/{GeminiCloudClient,HybridAiRouter,LocalLlamaEngine,SecureKeyStore}.kt
│                   ├── alerts/{BatteryMonitorReceiver,PrayerReminderManager}.kt
│                   ├── backup/DriveBackupManager.kt
│                   ├── data/AppDatabase.kt
│                   ├── media/VideoEditorManager.kt
│                   ├── notifications/AiNotificationListenerService.kt
│                   ├── social/UploadWorkManager.kt
│                   └── voice/{FloatingAssistantService,PersonaTtsManager}.kt
└── Documentation Files (Root)
    ├── PROJECT_STRUCTURE.md
    ├── TECHNICAL_DOCUMENTATION.md
    ├── API_SETUP_GUIDE.md
    ├── PERMISSIONS_GUIDE.md
    ├── BUILD_GUIDE.md
    └── FEATURE_STATUS.md
```

---

## Export Exclusions & Notes

The following runtime/generated folders are **intentionally excluded** from the portable ZIP and `.gitignore`:
- `node_modules/`, `dist/`, `dev-dist/` (recreated via `npm install` and `npm run build`).
- `data/` (`data/agent-store.json` runtime user state—never exported so personal memories, tasks, or tokens are not leaked).
- `android/.gradle/`, `android/**/build/`, `android/local.properties` (machine-local Android SDK paths and Gradle caches).
- `android/gradle/wrapper/gradle-wrapper.jar`: Binary wrapper JAR is **not included** because `gradle`/`java` are not installed in the web export sandbox; instead, `gradle-wrapper.properties`, `gradlew`, `gradlew.bat`, and `.github/workflows/android-apk.yml` (`gradle/actions/setup-gradle@v4` with Gradle `8.7`) handle CI builds automatically. Opening `android/` in Android Studio or running `gradle wrapper` locally generates `gradle-wrapper.jar` immediately.
