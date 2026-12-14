# BUILD_GUIDE.md — Web/Backend & GitHub Actions Android APK Build Guide

## 1. Automated GitHub Actions Android APK Build (Recommended)

This repository includes `.github/workflows/android-apk.yml`, which automatically builds APKs on GitHub's Ubuntu runners with zero local Android SDK installation required.

### How to Trigger
1. Push the entire repository to a GitHub repository (`main` or `master` branch).
2. Any push touching `android/**` or `.github/workflows/android-apk.yml` triggers **Build My AI Agent Android APK** automatically—or open GitHub **Actions > Build My AI Agent Android APK > Run workflow** manually (`workflow_dispatch`).

### What the Workflow Runs
1. Sets up **JDK 17 (Temurin)**, **Android SDK**, and **Gradle 8.7** via `gradle/actions/setup-gradle@v4`.
2. Runs Android JUnit4 unit tests:
   `gradle testDebugUnitTest --no-daemon --stacktrace`
3. Builds Debug APK:
   `gradle assembleDebug --no-daemon --stacktrace`
4. Builds Unsigned Release APK:
   `gradle assembleRelease --no-daemon --stacktrace`
5. Uploads two downloadable artifacts:
   - `my-ai-agent-debug-apk` (`android/app/build/outputs/apk/debug/*.apk`) — **Installable directly on Android phones** (enable *Install unknown apps*).
   - `my-ai-agent-release-unsigned-apk` (`android/app/build/outputs/apk/release/*.apk`) — requires signing with your `.jks` keystore before Play Store / device installation.

### Where to Download the Built APK
1. Open your GitHub repository in a browser.
2. Click the **Actions** tab at the top.
3. Click the latest green workflow run under **Build My AI Agent Android APK**.
4. Scroll down to the **Artifacts** section at the bottom of the run summary.
5. Click **`my-ai-agent-debug-apk`** to download the ZIP containing `app-debug.apk`.

---

## 2. Local Android Studio Build

1. Open the `android/` directory in **Android Studio (Ladybug or newer)** with JDK 17.
2. Note on Gradle Wrapper: Because the web export environment has no local Java/Gradle binary, `android/gradle/wrapper/gradle-wrapper.jar` is omitted from the ZIP (`gradlew`, `gradlew.bat`, and `gradle-wrapper.properties` are included). Android Studio will download Gradle 8.7 automatically on sync, or you can run `gradle wrapper --gradle-version 8.7` inside `android/`.
3. Run:
   ```bash
   cd android
   gradle testDebugUnitTest assembleDebug
   ```

---

## 3. Web App & Backend Setup / Production Build

Also covered by `.github/workflows/web-ci.yml`:

```bash
# 1. Install Node.js 22+ dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Edit .env and add GEMINI_API_KEY (plus optional YOUTUBE_CLIENT_ID/SECRET)

# 3. Verify types, tests, and production frontend bundle
npm run lint
npm test
npm run build

# 4. Run development server (Express API + Vite on http://localhost:3000)
npm run dev

# 5. Run production server (serves dist/ + Express API on port 3000)
NODE_ENV=production npm start
```

> **Note for Venom DSP on Linux/Docker**: Install `ffmpeg` (with `librubberband`) or deploy using the included `Dockerfile` (`docker build -t my-ai-agent . && docker run -p 3000:3000 --env-file .env my-ai-agent`).
