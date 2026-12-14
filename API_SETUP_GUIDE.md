# API_SETUP_GUIDE.md — External APIs, OAuth & Backend Configuration

My AI Agent intentionally excludes all private keys, tokens, and client secrets from this repository. Follow this guide to configure external services safely.

---

## 1. Environment Variables (`.env`)

Copy `.env.example` to `.env` in the repository root (`.env` is gitignored):

| Variable | Required? | Purpose | Where to Obtain |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Required** for AI chat, TTS, vision, transcription, video/image gen | Authenticates server calls to Google Gemini API | [Google AI Studio API Keys](https://aistudio.google.com/apikey) |
| `APP_URL` | Required in production / OAuth | Canonical public URL (`https://your-domain.com` or `http://localhost:3000`) used for YouTube OAuth redirect URI & CORS origin validation | Your hosting provider URL |
| `PORT` | Optional (default `3000`) | HTTP listen port for Express | Host runtime |
| `NODE_ENV` | Optional (`development` / `production`) | Serves Vite dev middleware in dev, or compiled `dist/` static files in production | Host runtime |
| `YOUTUBE_CLIENT_ID` | Optional | Google OAuth 2.0 Client ID for YouTube Data API v3 uploads | Google Cloud Console |
| `YOUTUBE_CLIENT_SECRET` | Optional | Google OAuth 2.0 Client Secret paired with `YOUTUBE_CLIENT_ID` | Google Cloud Console |

---

## 2. Gemini API & Paid Billing Note

- **Text chat, Tool calling, Audio transcription & `gemini-4-live` TTS** run on standard Gemini API keys subject to rate/daily free-tier limits.
- **AI Video Generation (`gemini-omni-1.2-flash`) & AI Image Generation (`gemini-3.1-flash-lite-image`)** require a **billing-enabled (Pay-as-you-go) Google Cloud project** linked to your `GEMINI_API_KEY`. Without billing enabled, `/api/media/generate-video` and `/api/media/generate-image` return HTTP `402` (`requiresPaidKey: true`).
- **Android APK**: Users enter their own Gemini API key directly in **Models & AI > Gemini Cloud API Key (Encrypted)** (`SecureKeyStore.kt` stores it locally via Android `EncryptedSharedPreferences`). Never hardcode keys into Kotlin source files or `BuildConfig`.

---

## 3. YouTube Data API v3 (2-Channel Upload Scheduler)

To enable real YouTube Shorts & Video scheduling:
1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **YouTube Data API v3**.
3. Configure the **OAuth Consent Screen** (add scopes `https://www.googleapis.com/auth/youtube.upload` and `https://www.googleapis.com/auth/youtube.readonly`; add your Gmail address as a Test User while in Testing mode).
4. Create **Credentials > OAuth 2.0 Client ID > Web Application**.
5. Add Authorized Redirect URI:
   - Local: `http://localhost:3000/auth/callback`
   - Production: `https://<YOUR_APP_URL>/auth/callback`
6. Set `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET` in `.env` or server secrets.

---

## 4. Facebook Pages Graph API (2-Page Upload Scheduler)

Facebook Page connections are verified via `/api/facebook/pages` (backend) or `SecureKeyStore` + `UploadWorkManager.kt` (Android):
1. Create an app in [Meta for Developers](https://developers.facebook.com/).
2. Generate a **Page Access Token** with `pages_manage_posts`, `pages_read_engagement`, and `publish_video` permissions for each Facebook Page (`Page 1` and/or `Page 2`).
3. Enter the **Page ID** and **Page Access Token** inside **Scheduler > Facebook Page Connections** in the UI. Tokens are never hardcoded and are kept server-side in runtime `data/agent-store.json` (excluded from Git/ZIP).

---

## 5. Aladhan Prayer Times API

- Uses public read-only endpoint `https://api.aladhan.com/v1/timingsByCity` and `https://api.aladhan.com/v1/timings` (Hanafi juristic school `school=1`).
- Requires **no API key**; falls back automatically to Dhaka defaults if offline.

---

## 6. Firebase & Cloud Databases

- **Not configured / Not required**: Neither Firebase (`google-services.json`) nor external Cloud SQL is used in the current architecture. Persistence uses server-side JSON (`server/agentStore.ts`), browser `localStorage`, and Android SQLite (`Room`).

---

## 7. Server System Dependencies (Venom Voice Mastering)

- To run the exact server-side Venom dual-symbiote DSP chain (`rubberband` filter), the host OS must have **`ffmpeg` compiled with `librubberband`** installed (already pre-installed in the provided `Dockerfile`). If `ffmpeg` is absent, `/api/tts` automatically falls back to client-side Web Audio DSP.
