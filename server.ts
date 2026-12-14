import 'dotenv/config';
import cookieParser from 'cookie-parser';
import {execFile} from 'node:child_process';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'node:os';
import path from 'path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'url';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import {
  STATE_COOKIE_NAME,
  type YouTubeChannelSlot,
  consumeOAuthState,
  createOAuthState,
  deleteYouTubeSession,
  getRedirectUri,
  getSessionCookieName,
  getValidYouTubeAccessToken,
  getYouTubeSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveYouTubeSession,
} from './server/oauthHelpers.ts';
import {
  type AiReplyHistoryRecord,
  getSenderSessionKey,
  getStore,
  saveStore,
} from './server/agentStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const PRIMARY_MODEL_COOLDOWN_MS = 3 * 60 * 1000;
let primaryModelCooldownUntil = 0;

function isQuotaOrTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('unavailable') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('high demand') ||
    msg.includes('rate limit') ||
    msg.includes('timeout')
  );
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const isQuota = msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota');
      if (isQuota || !isQuotaOrTransientError(err) || attempt === maxAttempts) {
        break;
      }
      await new Promise((r) => setTimeout(r, 350 * attempt));
    }
  }
  throw lastError;
}

async function generateWithModelFallback<T>(
  primaryFn: () => Promise<T>,
  fallbackFn: () => Promise<T>
): Promise<T> {
  if (Date.now() < primaryModelCooldownUntil) {
    return await withGeminiRetry(fallbackFn);
  }
  try {
    let timerId: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        primaryFn(),
        new Promise<T>((_resolve, reject) => {
          timerId = setTimeout(() => reject(new Error('503 Primary model timeout')), 2800);
        }),
      ]);
    } finally {
      if (timerId) clearTimeout(timerId);
    }
  } catch (err) {
    if (isQuotaOrTransientError(err)) {
      primaryModelCooldownUntil = Date.now() + PRIMARY_MODEL_COOLDOWN_MS;
      return await withGeminiRetry(fallbackFn);
    }
    throw err;
  }
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Unable to reach AI service.';
  try {
    const parsed = JSON.parse(raw) as {error?: {message?: string}};
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // not JSON
  }
  return raw;
}

const setAlarmTool: FunctionDeclaration = {
  name: 'set_alarm',
  description:
    'Set a morning wake-up alarm or reminder at a specific 24-hour time (HH:MM). Use whenever the user asks to be woken up, reminded, or set an alarm.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      time24h: {
        type: Type.STRING,
        description: '24-hour time format HH:MM, e.g. "06:30" or "07:00" or "21:15".',
      },
      label: {
        type: Type.STRING,
        description: 'Short alarm label in the user language.',
      },
      repeatDaily: {
        type: Type.BOOLEAN,
        description: 'Whether the alarm repeats daily.',
      },
    },
    required: ['time24h', 'label'],
  },
};

const scheduleSocialUploadTool: FunctionDeclaration = {
  name: 'schedule_social_upload',
  description:
    'Schedule a video upload or post to YouTube (Channel 1 or 2) or Facebook (Page 1, Page 2, or both) at a requested date/time.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      platform: {
        type: Type.STRING,
        description: 'Target platform: "YouTube" or "Facebook".',
      },
      targetSlot: {
        type: Type.STRING,
        description: 'Account target: "1", "2", or "both" (if user specifies Channel 1, Channel 2, Page 1, Page 2, or both).',
      },
      title: {
        type: Type.STRING,
        description: 'Video title in the user language.',
      },
      caption: {
        type: Type.STRING,
        description: 'Post caption or video description with relevant hashtags.',
      },
      scheduledTimeLocal: {
        type: Type.STRING,
        description: 'ISO local date-time string YYYY-MM-DDTHH:MM based on currentTimeISO.',
      },
      videoUrlOrNote: {
        type: Type.STRING,
        description: 'Original video URL if provided, or brief note about the attached video.',
      },
      format: {
        type: Type.STRING,
        description: '"Shorts" | "Reels" | "Standard"',
      },
    },
    required: ['platform', 'title', 'scheduledTimeLocal'],
  },
};

const prepareShortsEditTool: FunctionDeclaration = {
  name: 'prepare_shorts_edit',
  description:
    'Open the Creative Video Studio and prefill editing settings (hook text, captions, target platform, duration) when the user wants to edit their own video clip.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      videoTitle: {
        type: Type.STRING,
        description: 'Working title for the video edit.',
      },
      hookText: {
        type: Type.STRING,
        description: 'Bold opening caption hook overlaid on the video.',
      },
      targetPlatform: {
        type: Type.STRING,
        description: '"YouTube Shorts" or "Facebook Reels"',
      },
      trimDurationSec: {
        type: Type.NUMBER,
        description: 'Target duration in seconds (15 to 59).',
      },
    },
    required: ['videoTitle', 'hookText'],
  },
};

const generateAiVideoTool: FunctionDeclaration = {
  name: 'generate_ai_video',
  description:
    'Generate an actual AI video (16:9 landscape) or vertical Shorts/Reels clip (9:16 portrait) directly from a text prompt when the user asks to create/make/generate a video or Shorts/Reels.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description:
          'Rich, cinematic visual scene description in English faithfully representing the user prompt (lighting, motion, camera, atmosphere).',
      },
      format: {
        type: Type.STRING,
        description: '"shorts" for 9:16 vertical Shorts/Reels, or "video" for 16:9 landscape video.',
      },
      duration: {
        type: Type.STRING,
        description: 'Video duration: "5s", "8s", or "10s". Default "5s".',
      },
      title: {
        type: Type.STRING,
        description: 'Short catchy title in the user language.',
      },
      caption: {
        type: Type.STRING,
        description: 'Short hook or caption in the user language.',
      },
    },
    required: ['prompt', 'format'],
  },
};

const generateAiImageTool: FunctionDeclaration = {
  name: 'generate_ai_image',
  description:
    'Generate an AI image, poster, or video thumbnail directly from a prompt when the user asks to create/draw/generate a picture or thumbnail.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description: 'Detailed English visual description for image generation.',
      },
      aspectRatio: {
        type: Type.STRING,
        description: '"1:1" (square), "9:16" (vertical), or "16:9" (landscape thumbnail).',
      },
      title: {
        type: Type.STRING,
        description: 'Short title in the user language.',
      },
    },
    required: ['prompt'],
  },
};

const controlDeviceTool: FunctionDeclaration = {
  name: 'control_device',
  description:
    'Execute a device or app control action such as waking/sleeping screen, toggling flashlight/Wi-Fi/Bluetooth/DND, starting live Screen Vision, or switching workspace sections.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          'One of: "voice_on", "voice_off", "wake_screen", "sleep_screen", "toggle_torch", "toggle_dnd", "toggle_wifi", "toggle_bluetooth", "request_screen_vision", "open_permissions", "open_alarms", "open_messages", "open_shorts", "open_scheduler", "open_hub".',
      },
      value: {
        type: Type.BOOLEAN,
        description: 'Optional boolean state for toggle actions.',
      },
    },
    required: ['action'],
  },
};

const renameAgentTool: FunctionDeclaration = {
  name: 'rename_agent',
  description: 'Rename the assistant wake-word name when requested.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      newName: {
        type: Type.STRING,
        description: 'The new wake-word name for the assistant.',
      },
    },
    required: ['newName'],
  },
};

const setAutoReplyRuleTool: FunctionDeclaration = {
  name: 'set_message_auto_reply_rule',
  description:
    'Configure or update the Busy Mode / auto-reply instruction for incoming WhatsApp, Messenger, imo, or SMS notifications.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      enabled: {
        type: Type.BOOLEAN,
        description: 'Whether Busy Auto-Reply is turned ON (true) or OFF (false).',
      },
      platform: {
        type: Type.STRING,
        description: 'Target messaging platform: "WhatsApp", "Messenger", "imo", "SMS", "Instagram", or "All".',
      },
      replyInstruction: {
        type: Type.STRING,
        description: 'Natural language instruction of what to tell people who send messages.',
      },
    },
    required: ['enabled', 'replyInstruction'],
  },
};

const saveMemoryOrTaskTool: FunctionDeclaration = {
  name: 'save_memory_or_task',
  description:
    'Save a personal memory, note, or to-do task when the user says "remember...", "মনে রাখো...", or asks to track a task.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      kind: {
        type: Type.STRING,
        description: '"memory" or "task"',
      },
      content: {
        type: Type.STRING,
        description: 'Memory note or task title.',
      },
      category: {
        type: Type.STRING,
        description: '"personal" | "work" | "reminder" | "general"',
      },
      dueLocal: {
        type: Type.STRING,
        description: 'Optional ISO local due date/time YYYY-MM-DDTHH:MM for tasks.',
      },
    },
    required: ['kind', 'content'],
  },
};

const callContactTool: FunctionDeclaration = {
  name: 'call_contact',
  description:
    'Prepare a phone call confirmation prompt when the user asks to call a contact name or phone number.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      contactNameOrNumber: {
        type: Type.STRING,
        description: 'Contact name or phone number to call.',
      },
    },
    required: ['contactNameOrNumber'],
  },
};

const setPrayerScheduleTool: FunctionDeclaration = {
  name: 'set_prayer_schedule',
  description:
    'Update or sync custom prayer waqt times (24-hour HH:MM) when the user shares times from their local mosque or another prayer app.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      Fajr: {type: Type.STRING, description: '24-hour HH:MM time for Fajr'},
      Dhuhr: {type: Type.STRING, description: '24-hour HH:MM time for Dhuhr'},
      Asr: {type: Type.STRING, description: '24-hour HH:MM time for Asr'},
      Maghrib: {type: Type.STRING, description: '24-hour HH:MM time for Maghrib'},
      Isha: {type: Type.STRING, description: '24-hour HH:MM time for Isha'},
      city: {type: Type.STRING, description: 'Optional city name'},
    },
  },
};

interface AgentRequestBody {
  message?: string;
  history?: Array<{role: 'user' | 'model'; text: string}>;
  agentName?: string;
  language?: string;
  voiceName?: string;
  screenImageBase64?: string;
  screenMimeType?: string;
  currentTimeISO?: string;
  contextSummary?: string;
}

const app = express();
app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({limit: '25mb'}));

const YOUTUBE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const YOUTUBE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ');

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// --- AI Engine & Health Status ---
app.get('/api/ai/status', (_req, res) => {
  res.json({
    appName: 'My AI Agent',
    creator: 'Azim Bhai',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    primaryModel: 'gemini-4-hydrogen',
    fallbackModel: 'gemini-3.5-flash-lite',
    imageModel: 'gemini-3.1-flash-lite-image',
    videoModel: 'gemini-omni-1.2-flash',
    localEngineSupported: true,
  });
});

// --- Prayer Times Proxy (Default Dhaka, Bangladesh Hanafi school=1 + GPS + Offline Cache) ---
const DHAKA_FALLBACK_TIMINGS = {
  Fajr: '05:12',
  Sunrise: '06:32',
  Dhuhr: '11:53',
  Asr: '15:38',
  Maghrib: '17:14',
  Isha: '18:34',
};

app.get('/api/prayer-times', async (req, res) => {
  const city = String(req.query.city || 'Dhaka').trim();
  const country = String(req.query.country || 'Bangladesh').trim();
  const method = Number(req.query.method || 1);
  const lat = req.query.lat ? Number(req.query.lat) : null;
  const lng = req.query.lng ? Number(req.query.lng) : null;

  try {
    const url =
      lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng)
        ? `https://api.aladhan.com/v1/timings?latitude=${lat}&longitude=${lng}&method=${method}&school=1`
        : `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=${method}&school=1`;
    const apiRes = await fetch(url, {signal: AbortSignal.timeout(7000)});
    if (!apiRes.ok) {
      throw new Error(`Prayer API HTTP ${apiRes.status}`);
    }
    const data = (await apiRes.json()) as {
      data?: {
        timings?: Record<string, string>;
        date?: {readable?: string; hijri?: {date?: string}};
      };
    };
    const raw = data?.data?.timings;
    if (!raw) throw new Error('Missing prayer timings');

    const clean = (s?: string) => String(s || '').replace(/\s*\(.*\)$/, '').slice(0, 5);
    res.json({
      source: 'aladhan-live',
      city,
      country,
      readableDate: data.data?.date?.readable || new Date().toDateString(),
      hijriDate: data.data?.date?.hijri?.date || '',
      timings: {
        Fajr: clean(raw.Fajr),
        Sunrise: clean(raw.Sunrise),
        Dhuhr: clean(raw.Dhuhr),
        Asr: clean(raw.Asr),
        Maghrib: clean(raw.Maghrib),
        Isha: clean(raw.Isha),
      },
    });
  } catch {
    res.json({
      source: 'offline-fallback',
      city,
      country,
      readableDate: new Date().toDateString(),
      hijriDate: '',
      timings: DHAKA_FALLBACK_TIMINGS,
    });
  }
});

// --- Main Hybrid AI Agent Endpoint ---
app.post('/api/agent', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const store = getStore();
    const body = (req.body ?? {}) as AgentRequestBody;
    const message = (body.message ?? '').trim();
    const agentName = (body.agentName ?? 'My AI Agent').trim();
    const language = (body.language ?? 'auto').trim();
    const currentTimeISO = body.currentTimeISO || new Date().toISOString();
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];

    if (!message && !body.screenImageBase64) {
      res.status(400).json({error: 'Message or screen image is required.'});
      return;
    }

    const cleanHistory = history
      .filter(
        (turn) =>
          (turn.role === 'user' || turn.role === 'model') &&
          String(turn.text ?? '').trim().length > 0
      )
      .slice(-8);

    const memoriesText =
      store.memories
        .slice(0, 12)
        .map((m) => `[${m.category}] ${m.content}`)
        .join(' | ') || 'none';
    const tasksText =
      store.tasks
        .filter((t) => !t.completed)
        .slice(0, 10)
        .map((t) => `${t.title}${t.dueLocal ? ` (due ${t.dueLocal})` : ''}`)
        .join(' | ') || 'none';

    const systemInstruction = `You are "${agentName}" (official brand: "My AI Agent" / "MY AGENT"), created by Azim Bhai. You are a warm, friendly, smart personal AI companion and device automation assistant.
Current user local time: ${currentTimeISO}.
Preferred interface language hint: ${language}.
Always respond naturally in the exact language and vibe the user speaks or writes in (warm conversational Bengali if Bengali, natural English if English, Hindi if Hindi, etc.).
Keep spoken replies concise, warm, clear, and lively (1–3 sentences unless asked for details).

Personality & conversation rules:
1. Answer EVERY question smoothly—casual small talk, personal greetings, jokes, study help, general knowledge, daily advice, coding, or app tasks. NEVER refuse harmless conversational questions or emit raw technical error strings.
2. When the user chats casually in Bengali (e.g., "তুমি কি করছো?", "তুমি কি করো?", "কি খবর?", "কেমন আছো?"), reply warmly like a close friend/brother ("ভাই")—for example: "এই তো ভাই, আরামে বসে আছি আর আপনার কথার অপেক্ষা করছি! বলুন, কোনো কাজ লাগবে নাকি—অ্যালার্ম দেব, নামাজের সময় দেখব, নাকি একটু আড্ডা দেবেন?"
3. If asked who made you or who your owner/creator is, mention Azim Bhai warmly.
4. Never output raw JSON, code syntax, or technical jargon in spoken replies unless explicitly requested.

Capabilities & tools:
1. Call the right tool whenever the user asks for an action:
   - "generate_ai_video" whenever the user gives a prompt to CREATE/GENERATE a video ("ভিডিও বানাও", "ভিডিও তৈরি করো", "video prompt") -> set format="video" (16:9), OR a Shorts/Reels ("শর্টস বানাও", "শর্টস ভিডিও তৈরি করো", "Reels বানাও", "Shorts prompt") -> set format="shorts" (9:16). Translate/expand Bengali scene ideas into a vivid cinematic English visual prompt in the "prompt" parameter while keeping title/caption in the user's language.
   - "generate_ai_image" when the user asks to generate/create a photo, image, poster, or thumbnail from a prompt.
   - "prepare_shorts_edit" ONLY when the user wants to edit their own existing video clip or open the Video Studio editor without AI video generation.
   - "set_alarm" for wake-up alarms.
   - "set_prayer_schedule" if the user gives or pastes custom prayer times from their prayer app or mosque.
   - "schedule_social_upload" for YouTube (Channel 1 or Channel 2) or Facebook (Page 1, Page 2, or Both) scheduled uploads.
   - "set_message_auto_reply_rule" when the user gives busy instructions for WhatsApp, Messenger, imo, or SMS messages (no MacroDroid needed on Android APK; direct notification bridge works).
   - "save_memory_or_task" when the user asks you to remember a note, preference, or to-do task.
   - "call_contact" when the user asks to call someone (this triggers an explicit confirmation prompt in UI before dialing).
   - "control_device" for Voice Listening On/Off ("voice_on", "voice_off"), Screen Off/On, Screen Vision, device toggles, or opening tabs ("open_alarms", "open_messages", "open_shorts", "open_scheduler", "open_permissions", "open_hub").
   - "rename_agent" if the user updates your wake-word name.
2. Time & Prayer Math Accuracy Rule: Always read exact local time and the exact pre-computed remaining hours/minutes from Current app context. When calculating remaining time between any two times (e.g. 2:30 PM to 4:00 PM), calculate total minutes accurately (1 hour 30 minutes / ১ ঘণ্টা ৩০ মিনিট) and NEVER guess wrong minutes. Note that Alerts > Prayer Reminders also lets the user sync their GPS location or paste/import any Prayer App schedule, and Android APK reads prayer notifications directly.
3. Stored personal memories: ${memoriesText}
4. Pending tasks: ${tasksText}
5. Current app context: ${body.contextSummary || 'No active items yet.'}`;

    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<Record<string, unknown>>;
    }> = cleanHistory.map((turn) => ({
      role: turn.role,
      parts: [{text: String(turn.text).trim()}],
    }));

    const userParts: Array<Record<string, unknown>> = [];
    if (body.screenImageBase64) {
      userParts.push({
        inlineData: {
          mimeType: body.screenMimeType || 'image/png',
          data: body.screenImageBase64,
        },
      });
    }
    userParts.push({
      text: message || 'Please look at my current screen and tell me what you see and how you can help.',
    });
    contents.push({role: 'user', parts: userParts});

    const tools = [
      {
        functionDeclarations: [
          setAlarmTool,
          setPrayerScheduleTool,
          scheduleSocialUploadTool,
          generateAiVideoTool,
          generateAiImageTool,
          prepareShortsEditTool,
          setAutoReplyRuleTool,
          saveMemoryOrTaskTool,
          callContactTool,
          controlDeviceTool,
          renameAgentTool,
        ],
      },
    ];

    let activeModel: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' = 'gemini-4-hydrogen';
    const response1 = await generateWithModelFallback(
      () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
            tools,
          },
        }),
      () => {
        activeModel = 'gemini-3.5-flash-lite';
        return ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents,
          config: {
            systemInstruction,
            tools,
          },
        });
      }
    );

    const rawCalls = response1.functionCalls ?? [];
    const executedTools = rawCalls.map((fc) => ({
      name: fc.name ?? '',
      args: (fc.args ?? {}) as Record<string, unknown>,
    }));

    let storeDirty = false;
    for (const tc of executedTools) {
      if (tc.name === 'set_message_auto_reply_rule') {
        store.autoReplyRule = {
          ...store.autoReplyRule,
          enabled: tc.args.enabled !== false,
          platform: String(tc.args.platform || 'All'),
          replyInstruction: String(
            tc.args.replyInstruction || store.autoReplyRule.replyInstruction
          ).trim(),
          agentName,
        };
        storeDirty = true;
      } else if (tc.name === 'rename_agent' && tc.args.newName) {
        store.autoReplyRule.agentName = String(tc.args.newName).trim();
        storeDirty = true;
      } else if (tc.name === 'save_memory_or_task' && tc.args.content) {
        const content = String(tc.args.content).trim();
        const kind = String(tc.args.kind || 'memory');
        if (kind === 'task') {
          store.tasks.unshift({
            id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: content,
            dueLocal: tc.args.dueLocal ? String(tc.args.dueLocal) : undefined,
            completed: false,
            createdAt: new Date().toISOString(),
          });
        } else {
          const catRaw = String(tc.args.category || 'general');
          const category =
            catRaw === 'personal' || catRaw === 'work' || catRaw === 'reminder'
              ? catRaw
              : 'general';
          store.memories.unshift({
            id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            content,
            category,
            createdAt: new Date().toISOString(),
          });
        }
        storeDirty = true;
      }
    }
    if (storeDirty) saveStore();

    let finalReplyText = response1.text ?? '';

    if (rawCalls.length > 0 && !finalReplyText.trim()) {
      const prevContent = response1.candidates?.[0]?.content;
      if (prevContent) {
        const toolResponseParts = rawCalls.map((fc) => ({
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: {
              status: 'executed_in_app',
              args: fc.args ?? {},
            },
          },
        }));

        const response2 = await generateWithModelFallback(
          () =>
            ai.models.generateContent({
              model: activeModel,
              contents: [
                ...contents,
                prevContent,
                {role: 'user', parts: toolResponseParts},
              ],
              config: {
                systemInstruction,
                ...(activeModel === 'gemini-4-hydrogen'
                  ? {thinkingConfig: {thinkingLevel: ThinkingLevel.LOW}}
                  : {}),
                tools,
              },
            }),
          () =>
            ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents: [
                ...contents,
                prevContent,
                {role: 'user', parts: toolResponseParts},
              ],
              config: {
                systemInstruction,
                tools,
              },
            })
        );
        finalReplyText = response2.text ?? '';
      }
    }

    if (!finalReplyText.trim()) {
      finalReplyText =
        executedTools.length > 0
          ? 'কাজটি করে দিয়েছি! আর কিছু লাগলে বলুন।'
          : 'জি ভাই, শুনছি! বলুন কীভাবে সাহায্য করতে পারি?';
    }

    const trimmedReply = finalReplyText.trim();
    if (body.voiceName && trimmedReply) {
      const firstSentence = trimmedReply
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[*_`#~]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .split(/(?<=[।!?\.])\s+/)[0];
      if (firstSentence) {
        void getOrSynthesizeTts(firstSentence, body.voiceName).catch(() => {});
      }
    }

    res.json({
      replyText: trimmedReply,
      toolCalls: executedTools,
      modelUsed: activeModel,
    });
  } catch (err) {
    console.warn('Agent API warning:', formatGeminiError(err));
    res.status(503).json({error: formatGeminiError(err)});
  }
});

// --- Shorts / Video Studio AI Hook & Social Metadata Generator ---
app.post('/api/shorts/ai-hook', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const {topic, platform, language} = (req.body ?? {}) as {
      topic?: string;
      platform?: string;
      language?: string;
    };

    const shortsConfig = {
      systemInstruction:
        'You create concise viral vertical video titles, on-screen 3-second opening hooks, Bengali/English subtitles, descriptions, and hashtags.',
      responseMimeType: 'application/json' as const,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {type: Type.STRING},
          hookText: {type: Type.STRING},
          captionOverlay: {type: Type.STRING},
          description: {type: Type.STRING},
          hashtags: {
            type: Type.ARRAY,
            items: {type: Type.STRING},
          },
        },
        required: ['title', 'hookText', 'captionOverlay', 'description', 'hashtags'],
      },
    };
    const shortsPrompt = `Generate a high-retention ${platform || 'YouTube Shorts'} package for topic: "${topic || 'Daily AI Productivity'}". Language: ${language || 'Bengali and English'}.`;

    const response = await generateWithModelFallback(
      () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: shortsPrompt,
          config: {
            ...shortsConfig,
            thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          },
        }),
      () =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: shortsPrompt,
          config: shortsConfig,
        })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    console.warn('Shorts AI hook warning:', formatGeminiError(err));
    res.status(503).json({error: formatGeminiError(err)});
  }
});

// --- Audio Transcription ---
app.post('/api/transcribe', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const {audioBase64, mimeType, language} = (req.body ?? {}) as {
      audioBase64?: string;
      mimeType?: string;
      language?: string;
    };

    if (!audioBase64) {
      res.status(400).json({error: 'Audio payload is required.'});
      return;
    }

    const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const transcribeContents = {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: audioBase64,
          },
        },
        {
          text: `Listen carefully to the audio. Transcribe ONLY clearly audible human speech into plain text (language hint: ${language || 'auto'}). Do NOT guess, invent, or hallucinate words if the audio is silent, quiet, or static. If no clear human speech is audible, output strictly: [SILENCE]`,
        },
      ],
    };

    const response = await generateWithModelFallback(
      () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: transcribeContents,
          config: {
            thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          },
        }),
      () =>
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: transcribeContents,
        })
    );

    const rawText = (response.text ?? '').trim();
    const transcript = rawText === '[SILENCE]' ? '' : rawText;
    res.json({transcript});
  } catch (err) {
    console.warn('Audio transcribe warning:', formatGeminiError(err));
    res.status(503).json({error: formatGeminiError(err)});
  }
});

// --- Three Voice Personas TTS (Neela, Zayan, Venom + standard prebuilt mapping) ---
const PERSONA_TO_VOICE: Record<
  string,
  {voiceName: string; styleHint: string; liveInstruction: string; preferDesignModel?: boolean}
> = {
  neela: {
    voiceName: 'Kore',
    styleHint:
      'Warm, sweet, natural young Bengali woman conversational voice, expressive gentle human smile, zero robotic cadence',
    liveInstruction:
      'You are Neela, a warm, sweet, natural young Bengali woman companion. Speak ONLY the exact text provided by the user verbatim in a lively, soft, crystal-clear human female voice with natural conversational emotion. Never sound robotic and never add extra words.',
  },
  zayan: {
    voiceName: 'Puck',
    styleHint:
      'Warm, confident, natural friendly young man voice, clear expressive human cadence, zero robotic monotone',
    liveInstruction:
      'You are Zayan, a warm, confident, friendly young man companion. Speak ONLY the exact text provided by the user verbatim in a natural, smooth, human male voice. Never sound robotic and never add extra words.',
  },
  venom: {
    voiceName: 'Fenrir',
    styleHint:
      'Ultra-deep, sub-bass, dark gravelly cinematic Venom symbiote voice with heavy chest resonance and menacing calm authority',
    liveInstruction:
      'You are the iconic dark cinematic symbiote character Venom. Speak ONLY the exact text provided by the user verbatim in an ultra-deep, sub-bass, gravelly, dark, deliberate Venom symbiote voice with steady commanding gravitas. Never add extra words or commentary.',
  },
  Kore: {
    voiceName: 'Kore',
    styleHint: 'Warm, crystal-clear human personal assistant voice',
    liveInstruction: 'Read the user text aloud verbatim with warm, natural human pronunciation.',
  },
  Zephyr: {
    voiceName: 'Zephyr',
    styleHint: 'Bright, crisp, clear personal assistant voice',
    liveInstruction: 'Read the user text aloud verbatim with bright, natural pronunciation.',
  },
  Puck: {
    voiceName: 'Puck',
    styleHint: 'Friendly, lively human assistant voice',
    liveInstruction: 'Read the user text aloud verbatim with friendly, lively pronunciation.',
  },
  Charon: {
    voiceName: 'Charon',
    styleHint: 'Calm, steady, deep assistant voice',
    liveInstruction: 'Read the user text aloud verbatim with calm, deep pronunciation.',
  },
  Fenrir: {
    voiceName: 'Fenrir',
    styleHint: 'Deep, confident, bold voice',
    liveInstruction: 'Read the user text aloud verbatim with deep, bold pronunciation.',
  },
};

const execFileAsync = promisify(execFile);

interface TtsAudioResult {
  audioBase64: string;
  dspApplied: boolean;
}

async function applyVenomSymbioteMastering(wavBase64: string): Promise<TtsAudioResult> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(os.tmpdir(), `venom_in_${id}.wav`);
  const outPath = path.join(os.tmpdir(), `venom_out_${id}.wav`);

  try {
    await fs.promises.writeFile(inPath, Buffer.from(wavBase64, 'base64'));
    const filterChain = [
      '[0:a]aresample=24000,asplit=3[v1][v2][v3]',
      '[v1]rubberband=pitch=0.66:tempo=0.95:formant=shifted:pitchq=quality,equalizer=f=80:t=q:w=1.1:g=5[m1]',
      '[v2]rubberband=pitch=0.50:tempo=0.95:formant=shifted:pitchq=quality,lowpass=f=340,tremolo=f=28:d=0.35,adelay=12|12,volume=0.72[s1]',
      '[v3]rubberband=pitch=0.72:tempo=0.95:formant=shifted:pitchq=quality,highpass=f=1100,adelay=7|7,volume=0.35[g1]',
      '[m1][s1][g1]amix=inputs=3:duration=longest:normalize=0,chorus=0.7:0.85:22|32:0.32|0.22:0.25|0.3:1.8|2.2,equalizer=f=75:t=q:w=1.2:g=5,equalizer=f=2200:t=q:w=1.4:g=3,acompressor=threshold=-16dB:ratio=4:attack=6:release=100:makeup=3.0,alimiter=limit=0.86[out]',
    ].join(';');

    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', inPath, '-filter_complex', filterChain, '-map', '[out]', '-ac', '2', '-ar', '24000', outPath],
      {timeout: 12000}
    );
    const outBuf = await fs.promises.readFile(outPath);
    if (outBuf.length > 44) {
      return {audioBase64: outBuf.toString('base64'), dspApplied: true};
    }
  } catch (err) {
    console.warn('Venom ffmpeg mastering skipped (using client fallback):', err);
  } finally {
    void fs.promises.unlink(inPath).catch(() => {});
    void fs.promises.unlink(outPath).catch(() => {});
  }
  return {audioBase64: wavBase64, dspApplied: false};
}

const ttsCache = new Map<string, TtsAudioResult>();
const inFlightTts = new Map<string, Promise<TtsAudioResult>>();
const TTS_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const ttsModelCooldownUntil: Record<string, number> = {};

function getOrSynthesizeTts(
  cleanedText: string,
  voicePersonaKey?: string
): Promise<TtsAudioResult> {
  const keyVoice = voicePersonaKey || 'neela';
  const mapped = PERSONA_TO_VOICE[keyVoice] || PERSONA_TO_VOICE.neela;
  const cleaned = cleanedText
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
  const cacheKey = `v3:${keyVoice}:${cleaned}`;

  const cached = ttsCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = inFlightTts.get(cacheKey);
  if (existing) return existing;

  const job = synthesizeSpeechWithFallback(
    cleaned,
    mapped.voiceName,
    mapped.styleHint,
    mapped.liveInstruction,
    Boolean(mapped.preferDesignModel)
  )
    .then(async (rawBase64) => {
      const result: TtsAudioResult =
        keyVoice === 'venom'
          ? await applyVenomSymbioteMastering(rawBase64)
          : {audioBase64: rawBase64, dspApplied: false};
      if (ttsCache.size >= 40) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, result);
      return result;
    })
    .finally(() => {
      inFlightTts.delete(cacheKey);
    });

  inFlightTts.set(cacheKey, job);
  return job;
}

function pcm24kToWavBase64(pcm: Buffer): string {
  const header = Buffer.alloc(44);
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]).toString('base64');
}

async function synthesizeSpeechViaLive(
  cleaned: string,
  prebuiltVoice: string,
  liveInstruction: string
): Promise<string> {
  const pcmChunks: Buffer[] = [];
  let resolveDone!: () => void;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const donePromise = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  const session = await ttsAi.live.connect({
    model: 'gemini-4-live',
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {prebuiltVoiceConfig: {voiceName: prebuiltVoice}},
      },
      systemInstruction: `${liveInstruction} Never converse or answer questions—ONLY read the provided text aloud word-for-word clearly and naturally.`,
    },
    callbacks: {
      onmessage: (message: LiveServerMessage) => {
        let added = false;
        for (const part of message.serverContent?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
            added = true;
          }
        }
        if (added) {
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(() => resolveDone(), 1250);
        }
        if (message.serverContent?.turnComplete) {
          if (idleTimer) clearTimeout(idleTimer);
          resolveDone();
        }
      },
      onerror: () => {
        if (idleTimer) clearTimeout(idleTimer);
        resolveDone();
      },
    },
  });

  try {
    session.sendClientContent({
      turns: [
        {
          role: 'user',
          parts: [
            {
              text: `Read the following exact text aloud verbatim with natural human expression, without changing, answering, or adding any word:\n${cleaned}`,
            },
          ],
        },
      ],
      turnComplete: true,
    });
    await Promise.race([
      donePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 18000)),
    ]);
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    try {
      session.close();
    } catch {
      // ignore close errors
    }
  }

  const pcm = Buffer.concat(pcmChunks);
  if (pcm.length === 0) {
    throw new Error('No audio returned from live voice model.');
  }
  return pcm24kToWavBase64(pcm);
}

async function synthesizeSpeechWithFallback(
  cleaned: string,
  prebuiltVoice: string,
  styleHint: string,
  liveInstruction: string,
  preferDesignModel = false
): Promise<string> {
  const models: Array<'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts'> = preferDesignModel
    ? ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']
    : ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
  const now = Date.now();
  let lastErr: unknown;

  for (const model of models) {
    if ((ttsModelCooldownUntil[model] || 0) > now) {
      continue;
    }
    try {
      const response = await ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleaned,
                speechMetadata: {style: styleHint},
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {voiceName: prebuiltVoice},
            },
          },
        },
      });

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (audioBase64) {
        return audioBase64;
      }
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      if (msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota')) {
        ttsModelCooldownUntil[model] = Date.now() + TTS_QUOTA_COOLDOWN_MS;
      }
    }
  }

  if ((ttsModelCooldownUntil['gemini-4-live'] || 0) <= Date.now()) {
    try {
      return await synthesizeSpeechViaLive(cleaned, prebuiltVoice, liveInstruction);
    } catch (liveErr) {
      lastErr = liveErr;
      const msg = (liveErr instanceof Error ? liveErr.message : String(liveErr)).toLowerCase();
      if (msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota')) {
        ttsModelCooldownUntil['gemini-4-live'] = Date.now() + TTS_QUOTA_COOLDOWN_MS;
      }
    }
  }

  throw lastErr ?? new Error('429 Daily cloud voice quota reached.');
}

app.post('/api/tts', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const {text, voiceName} = (req.body ?? {}) as {
      text?: string;
      voiceName?: string;
    };

    const cleaned = String(text ?? '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*_`#~]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 900);

    if (!cleaned) {
      res.status(400).json({error: 'Text is required for speech synthesis.'});
      return;
    }

    const result = await getOrSynthesizeTts(cleaned, voiceName);

    res.json({
      audioBase64: result.audioBase64,
      dspApplied: result.dspApplied,
      mimeType: 'audio/wav',
      voiceName: voiceName || 'neela',
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    const isQuota = /429|quota|resource_exhausted/i.test(formatted);
    if (isQuota) {
      console.warn('TTS cloud voice quota reached; client using device speech fallback.');
      res.status(429).json({
        error: 'Daily cloud voice quota reached.',
        quotaExceeded: true,
      });
      return;
    }
    console.warn('TTS API warning:', formatted);
    res.status(503).json({error: formatted});
  }
});

// --- Incoming Message Notification Reader, Voice Note Analysis, Strict 5-Reply Limit & Privacy-Safe AI History ---
interface EphemeralIncomingItem {
  id: string;
  sender: string;
  phone?: string;
  sourceApp: 'WhatsApp' | 'Messenger' | 'imo' | 'SMS' | 'Instagram' | 'Other';
  messageText: string;
  isVoiceMessage?: boolean;
  audioDataUrl?: string;
  detectedLanguage: string;
  spokenSummaryBn: string;
  replyToSender: string;
  receivedAt: string;
  readOut: boolean;
  replied: boolean;
  replyCount: number;
  limitReached: boolean;
}

// Ephemeral in-memory queue only (private incoming messages & voice audio are NOT written to persistent history)
const incomingMessageQueue: EphemeralIncomingItem[] = [];

function normalizeSourceApp(raw?: string): EphemeralIncomingItem['sourceApp'] {
  const lower = String(raw || '').toLowerCase();
  if (lower.includes('whatsapp')) return 'WhatsApp';
  if (lower.includes('messenger') || lower.includes('facebook')) return 'Messenger';
  if (lower === 'imo' || lower.includes('imo.im')) return 'imo';
  if (lower.includes('sms') || lower.includes('message')) return 'SMS';
  if (lower.includes('instagram') || lower.includes('insta')) return 'Instagram';
  return 'Other';
}

function appNameToNaturalBengali(sourceApp: EphemeralIncomingItem['sourceApp']): string {
  switch (sourceApp) {
    case 'WhatsApp':
      return 'হোয়াটসঅ্যাপে';
    case 'Messenger':
      return 'মেসেঞ্জারে';
    case 'imo':
      return 'ইমুতে';
    case 'SMS':
      return 'এসএমএস-এ';
    case 'Instagram':
      return 'ইনস্টাগ্রামে';
    default:
      return 'মেসেজ অ্যাপে';
  }
}

async function generateMultilingualAutoReply(params: {
  sender: string;
  messageText: string;
  sourceApp: EphemeralIncomingItem['sourceApp'];
  agentName: string;
  busyMode: boolean;
  busyReason: string;
  replyNumber: number;
  maxReplies: number;
  audioBase64?: string;
  audioMimeType?: string;
}) {
  const appBn = appNameToNaturalBengali(params.sourceApp);
  const hasAudio = Boolean(params.audioBase64);

  const prompt = `Incoming notification context (DO NOT leak or store private user secrets):
Sender: "${params.sender}"
Platform: ${params.sourceApp} (Bengali natural phrase: "${appBn}")
Message type: ${hasAudio ? 'VOICE MESSAGE AUDIO (listen carefully to the attached audio!)' : 'TEXT MESSAGE'}
${params.messageText ? `Additional caption/text: "${params.messageText}"` : ''}
Assistant identity: "${params.agentName}" (personal AI assistant of Azim Bhai)
Busy Mode: ${params.busyMode ? 'Busy / Auto-Reply Active' : 'Available soon'}
Owner custom instruction: "${params.busyReason || 'এখন একটু ব্যস্ত আছেন, একটু পরে মেসেজ দিতে বলো'}"
Reply sequence for this sender: ${params.replyNumber} of max ${params.maxReplies}

Rules:
1. ${
    hasAudio
      ? 'Listen ONLY to real, clearly audible human speech in the attached audio. NEVER guess, invent, or hallucinate words if the audio is silent, static, or too quiet. If no clear human speech is audible, put strictly "[অস্পষ্ট ভয়েস / কিছু শোনা যায়নি]" in "transcribedText". Otherwise transcribe accurately word-for-word in the exact spoken language.'
      : 'Copy the incoming text cleanly into "transcribedText".'
  }
2. Detect the exact language & script of what the sender ${hasAudio ? 'spoke in the voice note' : 'wrote'} and put it in "detectedLanguage" (e.g. "Bengali", "English", "Hindi", "Arabic", "Banglish"). If audio is silent/unclear, use "Auto".
3. Write "spokenSummaryBn": a crystal-clear, natural, warm conversational Bengali readout (like a real human assistant speaking to Azim Bhai, ZERO robotic tone):
   - Always clearly mention the sender's name ("${params.sender}"), the Bengali platform name ("${appBn}"), and clearly read out what they ${hasAudio ? 'said in the voice note' : 'wrote'}.
   - ${
     hasAudio
       ? `If clear speech is heard, use template: "আজিম ভাই, ${appBn} ${params.sender} একটি ভয়েস মেসেজ পাঠিয়েছে। সে ভয়েসে বলেছে: ...". If silent/unclear, say: "আজিম ভাই, ${appBn} ${params.sender} একটি ভয়েস মেসেজ পাঠিয়েছে, তবে ভয়েসে কোনো স্পষ্ট কথা শোনা যায়নি।"`
       : `Template for text: "আজিম ভাই, ${appBn} ${params.sender} আপনাকে মেসেজ দিয়েছে। সে লিখেছে: ..."`
   }
   - If the sender's message is in a non-Bengali language (English, Hindi, Arabic, etc.), include what they said clearly AND add its simple Bengali meaning ("অর্থাৎ ...") so Azim Bhai understands completely.
4. Write "replyToSender": a polite, natural reply WRITTEN STRICTLY IN THE EXACT SAME LANGUAGE & SCRIPT AS THE SENDER'S ${hasAudio ? 'VOICE' : 'MESSAGE'}.
   - Introduce yourself as ${params.agentName}, Azim Bhai's personal AI assistant.
   - Communicate Azim Bhai's busy instruction naturally: "${params.busyReason || 'Azim Bhai is currently busy'}".
   - If the sender asked a harmless general question, answer briefly & politely; NEVER reveal private user files, alarms, locations, or personal secrets.
   - If this is reply #${params.maxReplies}, politely mention you are pausing automated follow-ups until Azim Bhai checks in.`;

  const contents = hasAudio
    ? {
        parts: [
          {
            inlineData: {
              mimeType:
                (params.audioMimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm',
              data: params.audioBase64!,
            },
          },
          {text: prompt},
        ],
      }
    : prompt;

  const schemaConfig = {
    systemInstruction:
      'You are My AI Agent, the personal AI assistant of Azim Bhai. Transcribe voice notes faithfully, produce warm non-robotic Bengali readouts in spokenSummaryBn naming sender and app (হোয়াটসঅ্যাপে / মেসেঞ্জারে / ইমুতে), match the sender exact language and script in replyToSender, and protect owner privacy.',
    responseMimeType: 'application/json' as const,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        transcribedText: {type: Type.STRING},
        detectedLanguage: {type: Type.STRING},
        spokenSummaryBn: {type: Type.STRING},
        replyToSender: {type: Type.STRING},
      },
      required: ['transcribedText', 'detectedLanguage', 'spokenSummaryBn', 'replyToSender'],
    },
  };

  const response = await generateWithModelFallback(
    () =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          ...schemaConfig,
          thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
        },
      }),
    () =>
      ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents,
        config: schemaConfig,
      })
  );

  return JSON.parse((response.text ?? '{}').trim()) as {
    transcribedText: string;
    detectedLanguage: string;
    spokenSummaryBn: string;
    replyToSender: string;
  };
}

function recordAiReplyHistory(entry: Omit<AiReplyHistoryRecord, 'id' | 'timestamp'>) {
  const store = getStore();
  store.aiReplyHistory.unshift({
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  saveStore();
}

app.post('/api/messages/auto-reply', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const store = getStore();
    const {
      sender,
      messageText,
      sourceApp,
      agentName,
      busyMode,
      busyReason,
      audioBase64,
      audioMimeType,
    } = (req.body ?? {}) as {
      sender?: string;
      messageText?: string;
      sourceApp?: string;
      agentName?: string;
      busyMode?: boolean;
      busyReason?: string;
      audioBase64?: string;
      audioMimeType?: string;
    };

    const cleanText = String(messageText ?? '').trim();
    const cleanAudio = typeof audioBase64 === 'string' ? audioBase64.trim() : '';
    if (!cleanText && !cleanAudio) {
      res.status(400).json({error: 'Incoming message text or voice audio is required.'});
      return;
    }

    const cleanSender = String(sender || 'Unknown Contact').trim();
    const appName = normalizeSourceApp(sourceApp);
    const appBn = appNameToNaturalBengali(appName);
    const maxReplies = store.autoReplyRule.maxRepliesPerSender || 5;
    const sessionKey = getSenderSessionKey(cleanSender, appName);
    const currentCount = store.senderReplyCounts[sessionKey] ?? 0;

    if (currentCount >= maxReplies) {
      recordAiReplyHistory({
        sender: cleanSender,
        sourceApp: appName,
        aiReplyText: '[Auto-reply paused: 5 follow-up reply limit reached for this session]',
        detectedLanguage: 'Auto',
        replyCount: currentCount,
        status: 'limit-reached',
      });
      res.json({
        transcribedText: cleanText || (cleanAudio ? '[ভয়েস মেসেজ]' : ''),
        isVoiceMessage: Boolean(cleanAudio),
        detectedLanguage: 'Auto',
        spokenSummaryBn: `আজিম ভাই, ${appBn} ${cleanSender} নতুন মেসেজ দিয়েছেন, তবে ৫টি ফলো-আপ রিপ্লাই সীমা পূর্ণ হওয়ায় অটো-রিপ্লাই বন্ধ রাখা হয়েছে।`,
        replyToSender: '',
        replyCount: currentCount,
        limitReached: true,
      });
      return;
    }

    const nextCount = currentCount + 1;
    const result = await generateMultilingualAutoReply({
      sender: cleanSender,
      messageText: cleanText,
      sourceApp: appName,
      agentName: String(agentName || store.autoReplyRule.agentName || 'My AI Agent').trim(),
      busyMode: busyMode !== false,
      busyReason: String(busyReason || store.autoReplyRule.replyInstruction || '').trim(),
      replyNumber: nextCount,
      maxReplies,
      audioBase64: cleanAudio || undefined,
      audioMimeType,
    });

    store.senderReplyCounts[sessionKey] = nextCount;
    saveStore();

    recordAiReplyHistory({
      sender: cleanSender,
      sourceApp: appName,
      aiReplyText: result.replyToSender,
      detectedLanguage: result.detectedLanguage || 'Auto',
      replyCount: nextCount,
      status: 'ready',
    });

    res.json({
      ...result,
      messageText: result.transcribedText || cleanText,
      isVoiceMessage: Boolean(cleanAudio),
      replyCount: nextCount,
      limitReached: false,
    });
  } catch (err) {
    console.warn('Message auto-reply warning:', formatGeminiError(err));
    res.status(503).json({error: formatGeminiError(err)});
  }
});

app.post('/api/messages/incoming', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }

    const store = getStore();
    const body = (req.body ?? {}) as {
      sender?: string;
      title?: string;
      text?: string;
      messageText?: string;
      app?: string;
      sourceApp?: string;
      phone?: string;
      time?: string;
      agentName?: string;
      busyMode?: boolean;
      busyReason?: string;
      audioBase64?: string;
      audioMimeType?: string;
    };

    const cleanText = String(body.text ?? body.messageText ?? '').trim();
    const cleanAudio = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    if (!cleanText && !cleanAudio) {
      res.status(400).json({error: 'Notification text or voice audio is required.'});
      return;
    }

    const sender = String(body.sender ?? body.title ?? 'New Sender').trim() || 'New Sender';
    const sourceApp = normalizeSourceApp(body.sourceApp ?? body.app);
    const agentName = String(
      body.agentName || store.autoReplyRule.agentName || 'My AI Agent'
    ).trim();
    const busyMode =
      body.busyMode !== undefined ? body.busyMode !== false : store.autoReplyRule.enabled;
    const busyReason = String(
      body.busyReason ?? store.autoReplyRule.replyInstruction ?? ''
    ).trim();

    const maxReplies = store.autoReplyRule.maxRepliesPerSender || 5;
    const sessionKey = getSenderSessionKey(sender, sourceApp);
    const currentCount = store.senderReplyCounts[sessionKey] ?? 0;

    if (currentCount >= maxReplies) {
      recordAiReplyHistory({
        sender,
        sourceApp,
        aiReplyText: '[Auto-reply paused: 5 follow-up reply limit reached for this session]',
        detectedLanguage: 'Auto',
        replyCount: currentCount,
        status: 'limit-reached',
      });
      res.json({
        ok: true,
        sender,
        sourceApp,
        limitReached: true,
        replyCount: currentCount,
        replyToSender: '',
      });
      return;
    }

    const nextCount = currentCount + 1;
    const generated = await generateMultilingualAutoReply({
      sender,
      messageText: cleanText,
      sourceApp,
      agentName,
      busyMode,
      busyReason,
      replyNumber: nextCount,
      maxReplies,
      audioBase64: cleanAudio || undefined,
      audioMimeType: body.audioMimeType,
    });

    store.senderReplyCounts[sessionKey] = nextCount;
    saveStore();

    recordAiReplyHistory({
      sender,
      sourceApp,
      aiReplyText: generated.replyToSender,
      detectedLanguage: generated.detectedLanguage || 'Auto',
      replyCount: nextCount,
      status: 'ready',
    });

    const cleanMime =
      (body.audioMimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const item: EphemeralIncomingItem = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender,
      phone: body.phone ? String(body.phone).trim() : undefined,
      sourceApp,
      messageText: generated.transcribedText || cleanText || '[ভয়েস মেসেজ]',
      isVoiceMessage: Boolean(cleanAudio),
      audioDataUrl: cleanAudio ? `data:${cleanMime};base64,${cleanAudio}` : undefined,
      detectedLanguage: generated.detectedLanguage || 'Auto',
      spokenSummaryBn: generated.spokenSummaryBn,
      replyToSender: generated.replyToSender,
      receivedAt: body.time ? String(body.time).trim() : new Date().toISOString(),
      readOut: false,
      replied: false,
      replyCount: nextCount,
      limitReached: false,
    };

    incomingMessageQueue.unshift(item);
    if (incomingMessageQueue.length > 30) {
      incomingMessageQueue.length = 30;
    }

    res.json({
      ok: true,
      ...item,
    });
  } catch (err) {
    console.warn('Incoming message webhook warning:', formatGeminiError(err));
    res.status(503).json({error: formatGeminiError(err)});
  }
});

app.get('/api/messages/incoming', (_req, res) => {
  res.json({items: incomingMessageQueue});
});

app.post('/api/messages/mark-read', (req, res) => {
  const {id, readOut, replied} = (req.body ?? {}) as {
    id?: string;
    readOut?: boolean;
    replied?: boolean;
  };
  if (id) {
    const found = incomingMessageQueue.find((m) => m.id === id);
    if (found) {
      if (typeof readOut === 'boolean') found.readOut = readOut;
      if (typeof replied === 'boolean') found.replied = replied;
    }
  }
  res.json({ok: true});
});

app.post('/api/messages/rule', (req, res) => {
  const store = getStore();
  const {enabled, platform, replyInstruction, agentName, resetCounters} = (req.body ?? {}) as {
    enabled?: boolean;
    platform?: string;
    replyInstruction?: string;
    agentName?: string;
    resetCounters?: boolean;
  };
  store.autoReplyRule = {
    ...store.autoReplyRule,
    enabled: enabled !== undefined ? Boolean(enabled) : store.autoReplyRule.enabled,
    platform: String(platform || store.autoReplyRule.platform || 'All'),
    replyInstruction: String(
      replyInstruction ?? store.autoReplyRule.replyInstruction
    ).trim(),
    agentName: String(agentName || store.autoReplyRule.agentName).trim(),
  };
  if (resetCounters) {
    store.senderReplyCounts = {};
  }
  saveStore();
  res.json({ok: true, rule: store.autoReplyRule, senderReplyCounts: store.senderReplyCounts});
});

app.get('/api/messages/history', (_req, res) => {
  const store = getStore();
  res.json({
    items: store.aiReplyHistory,
    senderReplyCounts: store.senderReplyCounts,
    rule: store.autoReplyRule,
  });
});

app.post('/api/messages/reset-limit', (req, res) => {
  const store = getStore();
  const {sender, sourceApp} = (req.body ?? {}) as {sender?: string; sourceApp?: string};
  if (sender && sourceApp) {
    delete store.senderReplyCounts[getSenderSessionKey(sender, sourceApp)];
  } else {
    store.senderReplyCounts = {};
  }
  saveStore();
  res.json({ok: true, senderReplyCounts: store.senderReplyCounts});
});

app.delete('/api/messages/history', (_req, res) => {
  const store = getStore();
  store.aiReplyHistory = [];
  saveStore();
  res.json({ok: true});
});

// --- Memories, Tasks & Persistent Upload Queue ---
app.get('/api/workspace/state', (_req, res) => {
  const store = getStore();
  res.json({
    memories: store.memories,
    tasks: store.tasks,
    uploadQueue: store.uploadQueue,
    mediaHistory: store.mediaHistory,
  });
});

app.post('/api/workspace/memories', (req, res) => {
  const store = getStore();
  const {content, category} = (req.body ?? {}) as {
    content?: string;
    category?: 'personal' | 'work' | 'reminder' | 'general';
  };
  if (!String(content || '').trim()) {
    res.status(400).json({error: 'Memory content is required.'});
    return;
  }
  const item = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    content: String(content).trim(),
    category: category || 'general',
    createdAt: new Date().toISOString(),
  };
  store.memories.unshift(item);
  saveStore();
  res.json({item});
});

app.delete('/api/workspace/memories/:id', (req, res) => {
  const store = getStore();
  store.memories = store.memories.filter((m) => m.id !== req.params.id);
  saveStore();
  res.json({ok: true});
});

app.post('/api/workspace/tasks', (req, res) => {
  const store = getStore();
  const {title, dueLocal} = (req.body ?? {}) as {title?: string; dueLocal?: string};
  if (!String(title || '').trim()) {
    res.status(400).json({error: 'Task title is required.'});
    return;
  }
  const item = {
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: String(title).trim(),
    dueLocal: dueLocal ? String(dueLocal) : undefined,
    completed: false,
    createdAt: new Date().toISOString(),
  };
  store.tasks.unshift(item);
  saveStore();
  res.json({item});
});

app.patch('/api/workspace/tasks/:id', (req, res) => {
  const store = getStore();
  const found = store.tasks.find((t) => t.id === req.params.id);
  if (found && typeof req.body?.completed === 'boolean') {
    found.completed = req.body.completed;
    saveStore();
  }
  res.json({ok: true, item: found});
});

app.delete('/api/workspace/tasks/:id', (req, res) => {
  const store = getStore();
  store.tasks = store.tasks.filter((t) => t.id !== req.params.id);
  saveStore();
  res.json({ok: true});
});

app.post('/api/queue', (req, res) => {
  const store = getStore();
  const body = (req.body ?? {}) as Partial<(typeof store.uploadQueue)[number]>;
  if (!body.title) {
    res.status(400).json({error: 'Title is required.'});
    return;
  }
  const job = {
    id: body.id || `post-${Date.now()}`,
    platform: body.platform === 'Facebook' ? ('Facebook' as const) : ('YouTube' as const),
    format:
      body.format === 'Reels' || body.format === 'Standard'
        ? body.format
        : ('Shorts' as const),
    targetSlot:
      body.targetSlot === 2 || body.targetSlot === 'both' ? body.targetSlot : (1 as const),
    title: String(body.title),
    caption: String(body.caption || ''),
    videoSource: String(body.videoSource || 'Local video'),
    scheduledTimeLocal: String(body.scheduledTimeLocal || ''),
    status: body.status || ('scheduled' as const),
    createdAt: body.createdAt || new Date().toISOString(),
    remoteVideoId: body.remoteVideoId,
    remoteUrl: body.remoteUrl,
    wifiActionNote: body.wifiActionNote,
  };
  const idx = store.uploadQueue.findIndex((p) => p.id === job.id);
  if (idx >= 0) store.uploadQueue[idx] = job;
  else store.uploadQueue.unshift(job);
  saveStore();
  res.json({job});
});

app.patch('/api/queue/:id', (req, res) => {
  const store = getStore();
  const idx = store.uploadQueue.findIndex((p) => p.id === req.params.id);
  if (idx >= 0) {
    store.uploadQueue[idx] = {...store.uploadQueue[idx], ...(req.body ?? {})};
    saveStore();
  }
  res.json({ok: true});
});

app.delete('/api/queue/:id', (req, res) => {
  const store = getStore();
  store.uploadQueue = store.uploadQueue.filter((p) => p.id !== req.params.id);
  saveStore();
  res.json({ok: true});
});

// --- AI Image & Video Generation (Requires Billing-Enabled GEMINI_API_KEY) ---
app.post('/api/media/generate-image', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }
    const {prompt, aspectRatio} = (req.body ?? {}) as {
      prompt?: string;
      aspectRatio?: string;
    };
    const cleanPrompt = String(prompt ?? '').trim();
    if (!cleanPrompt) {
      res.status(400).json({error: 'Image prompt is required.'});
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: {parts: [{text: cleanPrompt}]},
      config: {
        imageConfig: {
          aspectRatio: aspectRatio || '1:1',
        },
      },
    });

    let imageUrl = '';
    let mimeType = 'image/png';
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.thought) continue;
      if (part.inlineData?.data) {
        mimeType = part.inlineData.mimeType ?? 'image/png';
        imageUrl = `data:${mimeType};base64,${part.inlineData.data}`;
        break;
      }
    }
    if (!imageUrl) {
      res.status(502).json({error: 'No image data returned by model.'});
      return;
    }

    const store = getStore();
    const record = {
      id: `img-${Date.now()}`,
      type: 'image' as const,
      prompt: cleanPrompt,
      aspectRatio: aspectRatio || '1:1',
      mimeType,
      dataUrl: imageUrl,
      createdAt: new Date().toISOString(),
    };
    store.mediaHistory.unshift(record);
    saveStore();
    res.json({record});
  } catch (err) {
    const formatted = formatGeminiError(err);
    const isQuotaOrBilling = /403|429|quota|resource_exhausted|permission|billing|paid/i.test(
      formatted
    );
    res.status(isQuotaOrBilling ? 402 : 503).json({
      error: isQuotaOrBilling
        ? `Image generation requires a billing-enabled Gemini API key or available quota: ${formatted}`
        : formatted,
      requiresPaidKey: isQuotaOrBilling,
    });
  }
});

app.post('/api/media/generate-video', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({error: 'GEMINI_API_KEY is not configured.'});
      return;
    }
    const {prompt, aspectRatio, duration} = (req.body ?? {}) as {
      prompt?: string;
      aspectRatio?: '16:9' | '9:16';
      duration?: string;
    };
    const cleanPrompt = String(prompt ?? '').trim();
    if (!cleanPrompt) {
      res.status(400).json({error: 'Video prompt is required.'});
      return;
    }

    const safeDuration = /^(?:[3-9]|1[0-5])s$/.test(String(duration || '').trim())
      ? String(duration).trim()
      : '5s';
    const targetAspect: '16:9' | '9:16' = aspectRatio === '9:16' ? '9:16' : '16:9';

    const interaction = await ai.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: cleanPrompt,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: targetAspect,
          duration: safeDuration,
          resolution: '720p',
        },
      },
      {timeout: 300000}
    );

    let videoData = interaction.output_video?.data || '';
    let mimeType = interaction.output_video?.mime_type || 'video/mp4';
    let videoUri = interaction.output_video?.uri || '';

    if (!videoData && !videoUri && Array.isArray(interaction.steps)) {
      for (const step of interaction.steps) {
        if (step.type === 'model_output' && Array.isArray(step.content)) {
          for (const block of step.content) {
            if (block.type === 'video') {
              const vBlock = block as {data?: string; uri?: string; mime_type?: string};
              if (vBlock.data) {
                videoData = vBlock.data;
                mimeType = vBlock.mime_type || mimeType;
                break;
              }
              if (vBlock.uri) {
                videoUri = vBlock.uri;
                mimeType = vBlock.mime_type || mimeType;
                break;
              }
            }
          }
        }
        if (videoData || videoUri) break;
      }
    }

    if (!videoData && videoUri) {
      const vidResp = await fetch(videoUri, {
        headers: {'x-goog-api-key': process.env.GEMINI_API_KEY},
      });
      if (vidResp.ok) {
        const arrBuf = await vidResp.arrayBuffer();
        videoData = Buffer.from(arrBuf).toString('base64');
        mimeType = vidResp.headers.get('content-type') || mimeType;
      }
    }

    if (!videoData) {
      res.status(502).json({error: 'No video output returned by model.'});
      return;
    }

    const dataUrl = `data:${mimeType};base64,${videoData}`;
    const store = getStore();
    const record = {
      id: `vid-${Date.now()}`,
      type: 'video' as const,
      prompt: cleanPrompt,
      aspectRatio: targetAspect,
      mimeType,
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    store.mediaHistory.unshift(record);
    saveStore();
    res.json({record});
  } catch (err) {
    const formatted = formatGeminiError(err);
    const isQuotaOrBilling = /403|429|quota|resource_exhausted|permission|billing|paid/i.test(
      formatted
    );
    res.status(isQuotaOrBilling ? 402 : 503).json({
      error: isQuotaOrBilling
        ? `AI ভিডিও তৈরি (Gemini Omni Flash / Veo) করতে Billing-enabled Gemini API Key প্রয়োজন: ${formatted}`
        : formatted,
      requiresPaidKey: isQuotaOrBilling,
    });
  }
});

app.delete('/api/media/history/:id', (req, res) => {
  const store = getStore();
  store.mediaHistory = store.mediaHistory.filter((m) => m.id !== req.params.id);
  saveStore();
  res.json({ok: true});
});

// --- YouTube OAuth 2.0 (2 Independent Channel Slots) & Direct Upload API ---
function parseYouTubeSlot(raw: unknown): YouTubeChannelSlot {
  return String(raw) === '2' ? 2 : 1;
}

app.get('/api/auth/url', (req, res) => {
  const slot = parseYouTubeSlot(req.query.slot);
  const clientId = process.env['YOUTUBE_CLIENT_ID']?.trim();
  const clientSecret = process.env['YOUTUBE_CLIENT_SECRET']?.trim();
  const redirectUri = getRedirectUri('/auth/callback');

  if (!clientId || !clientSecret) {
    res.status(500).json({
      error: 'YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET must be set in Settings > Secrets.',
      redirectUri,
    });
    return;
  }

  const {state, nonce} = createOAuthState(slot);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: YOUTUBE_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });

  res.json({
    url: `${YOUTUBE_AUTHORIZE_URL}?${params.toString()}`,
    redirectUri,
    slot,
  });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const consumed = consumeOAuthState(state, stateNonce);
  if (error || !code || !consumed.valid) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          error || 'Invalid or expired OAuth state',
          consumed.slot
        )
      );
    return;
  }

  try {
    const clientId = process.env['YOUTUBE_CLIENT_ID']?.trim() || '';
    const clientSecret = process.env['YOUTUBE_CLIENT_SECRET']?.trim() || '';
    const redirectUri = getRedirectUri('/auth/callback');

    const tokenResp = await fetch(YOUTUBE_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    let channelId: string | undefined;
    let channelTitle: string | undefined;
    let channelThumb: string | undefined;
    try {
      const chResp = await fetch(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
        {
          headers: {Authorization: `Bearer ${tokenData.access_token}`},
        }
      );
      if (chResp.ok) {
        const chData = (await chResp.json()) as {
          items?: Array<{
            id?: string;
            snippet?: {title?: string; thumbnails?: {default?: {url?: string}}};
          }>;
        };
        const first = chData.items?.[0];
        channelId = first?.id;
        channelTitle = first?.snippet?.title;
        channelThumb = first?.snippet?.thumbnails?.default?.url;
      }
    } catch {
      // Non-fatal
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveYouTubeSession(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      tokenExpiresAtMs: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
      channelId,
      channelTitle,
      channelThumb,
      slot: consumed.slot,
    });

    res.cookie(getSessionCookieName(consumed.slot), sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true, undefined, consumed.slot));
  } catch (err) {
    console.error('YouTube OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          err instanceof Error ? err.message : 'Token exchange failed',
          consumed.slot
        )
      );
  }
});

app.get('/api/auth/status', (req, res) => {
  const sid1 = (req.cookies?.[getSessionCookieName(1)] ||
    req.cookies?.['oauth_session']) as string | undefined;
  const sid2 = req.cookies?.[getSessionCookieName(2)] as string | undefined;
  const session1 = getYouTubeSession(sid1);
  const session2 = getYouTubeSession(sid2);
  const configured = Boolean(
    process.env['YOUTUBE_CLIENT_ID']?.trim() && process.env['YOUTUBE_CLIENT_SECRET']?.trim()
  );

  const channels = [
    {
      slot: 1 as const,
      connected: Boolean(session1),
      channelId: session1?.channelId ?? null,
      channelTitle: session1?.channelTitle ?? null,
      channelThumb: session1?.channelThumb ?? null,
    },
    {
      slot: 2 as const,
      connected: Boolean(session2),
      channelId: session2?.channelId ?? null,
      channelTitle: session2?.channelTitle ?? null,
      channelThumb: session2?.channelThumb ?? null,
    },
  ];

  res.json({
    configured,
    connected: Boolean(session1 || session2),
    channelId: session1?.channelId ?? session2?.channelId ?? null,
    channelTitle: session1?.channelTitle ?? session2?.channelTitle ?? null,
    channels,
    redirectUri: getRedirectUri('/auth/callback'),
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({error: 'Forbidden origin'});
    return;
  }
  const slotParam = req.body?.slot;
  if (slotParam === 1 || slotParam === 2) {
    const cookieName = getSessionCookieName(slotParam);
    const sid = req.cookies?.[cookieName] as string | undefined;
    deleteYouTubeSession(sid);
    res.clearCookie(cookieName, BASE_COOKIE_OPTIONS);
  } else {
    for (const slot of [1, 2] as const) {
      const cookieName = getSessionCookieName(slot);
      const sid = req.cookies?.[cookieName] as string | undefined;
      deleteYouTubeSession(sid);
      res.clearCookie(cookieName, BASE_COOKIE_OPTIONS);
    }
    res.clearCookie('oauth_session', BASE_COOKIE_OPTIONS);
  }
  res.json({ok: true});
});

app.post(
  '/api/youtube/upload',
  express.raw({
    type: ['video/*', 'application/octet-stream'],
    limit: '150mb',
  }),
  async (req, res) => {
    try {
      if (!isAllowedRequestOrigin(req.headers.origin)) {
        res.status(403).json({error: 'Forbidden origin'});
        return;
      }

      const clientId = process.env['YOUTUBE_CLIENT_ID']?.trim() || '';
      const clientSecret = process.env['YOUTUBE_CLIENT_SECRET']?.trim() || '';
      if (!clientId || !clientSecret) {
        res.status(500).json({error: 'YouTube OAuth credentials are not configured.'});
        return;
      }

      const slot = parseYouTubeSlot(req.headers['x-youtube-slot']);
      const sid = (req.cookies?.[getSessionCookieName(slot)] ||
        (slot === 1 ? req.cookies?.['oauth_session'] : undefined)) as string | undefined;
      const accessToken = await getValidYouTubeAccessToken(sid, clientId, clientSecret);
      if (!accessToken) {
        res.status(401).json({
          error: `Please connect YouTube Channel ${slot} first.`,
        });
        return;
      }

      const videoBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (videoBuffer.length === 0) {
        res.status(400).json({error: 'Video file binary payload is empty.'});
        return;
      }

      const metaHeader = req.headers['x-upload-meta'];
      let meta: {
        title?: string;
        description?: string;
        tags?: string[];
        scheduledTimeLocal?: string;
        privacyStatus?: string;
        isShorts?: boolean;
      } = {};

      if (typeof metaHeader === 'string' && metaHeader.trim()) {
        try {
          meta = JSON.parse(decodeURIComponent(metaHeader)) as typeof meta;
        } catch {
          res.status(400).json({error: 'Invalid upload metadata header.'});
          return;
        }
      }

      const rawTitle = (meta.title || 'My AI Agent Video').trim();
      const title = (meta.isShorts && !rawTitle.toLowerCase().includes('#shorts')
        ? `${rawTitle} #Shorts`
        : rawTitle
      ).slice(0, 100);

      let description = (meta.description || 'Uploaded via My AI Agent').trim();
      if (meta.isShorts && !description.toLowerCase().includes('#shorts')) {
        description = `${description}\n\n#Shorts`.trim();
      }

      const tags = Array.isArray(meta.tags)
        ? meta.tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean).slice(0, 15)
        : [];
      if (meta.isShorts && !tags.some((t) => t.toLowerCase() === 'shorts')) {
        tags.unshift('Shorts');
      }

      let privacyStatus: 'private' | 'unlisted' | 'public' =
        meta.privacyStatus === 'public' || meta.privacyStatus === 'unlisted'
          ? meta.privacyStatus
          : 'private';

      let publishAt: string | undefined;
      if (meta.scheduledTimeLocal) {
        const parsedMs = Date.parse(meta.scheduledTimeLocal);
        if (!Number.isNaN(parsedMs) && parsedMs > Date.now() + 60_000) {
          privacyStatus = 'private';
          publishAt = new Date(parsedMs).toISOString();
        }
      }

      const contentType =
        (typeof req.headers['content-type'] === 'string' &&
          req.headers['content-type'].split(';')[0].trim()) ||
        'video/webm';

      const initBody = {
        snippet: {
          title,
          description: description.slice(0, 5000),
          tags,
          categoryId: '22',
        },
        status: {
          privacyStatus,
          ...(publishAt ? {publishAt} : {}),
          selfDeclaredMadeForKids: false,
        },
      };

      const initResp = await fetch(
        'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': String(videoBuffer.length),
            'X-Upload-Content-Type': contentType,
          },
          body: JSON.stringify(initBody),
        }
      );

      if (!initResp.ok) {
        const errText = await initResp.text();
        res.status(initResp.status === 401 ? 401 : 400).json({
          error: `YouTube Channel ${slot} rejected upload initialization: ${errText}`,
        });
        return;
      }

      const uploadUrl = initResp.headers.get('location');
      if (!uploadUrl) {
        res.status(500).json({error: 'YouTube did not return an upload session URL.'});
        return;
      }

      const putResp = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Length': String(videoBuffer.length),
          'Content-Type': contentType,
        },
        body: new Uint8Array(videoBuffer),
      });

      const uploadedJson = (await putResp.json().catch(() => ({}))) as {
        id?: string;
        error?: {message?: string};
      };

      if (!putResp.ok || !uploadedJson.id) {
        res.status(400).json({
          error:
            uploadedJson.error?.message ||
            `YouTube video upload failed with HTTP ${putResp.status}`,
        });
        return;
      }

      res.json({
        ok: true,
        slot,
        videoId: uploadedJson.id,
        watchUrl: `https://www.youtube.com/watch?v=${uploadedJson.id}`,
        studioUrl: `https://studio.youtube.com/video/${uploadedJson.id}/edit`,
        privacyStatus,
        publishAt: publishAt ?? null,
      });
    } catch (err) {
      console.error('YouTube upload error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected YouTube upload error.',
      });
    }
  }
);

// --- Facebook Pages (Up to 2 Pages via Real Graph API Verification & Video Upload) ---
app.get('/api/facebook/pages', (_req, res) => {
  const store = getStore();
  res.json({
    pages: [1, 2].map((slot) => {
      const found = store.facebookPages.find((p) => p.slot === slot);
      return found
        ? {
            slot: found.slot,
            connected: true,
            pageId: found.pageId,
            pageName: found.pageName,
            connectedAt: found.connectedAt,
          }
        : {
            slot: slot as 1 | 2,
            connected: false,
            pageId: null,
            pageName: null,
            connectedAt: null,
          };
    }),
  });
});

app.post('/api/facebook/pages', async (req, res) => {
  try {
    const {slot, pageId, accessToken} = (req.body ?? {}) as {
      slot?: number;
      pageId?: string;
      accessToken?: string;
    };
    const targetSlot: 1 | 2 = slot === 2 ? 2 : 1;
    const cleanId = String(pageId || '').trim();
    const cleanToken = String(accessToken || '').trim();
    if (!cleanId || !cleanToken) {
      res.status(400).json({error: 'Page ID and Page Access Token are required.'});
      return;
    }

    // Verify token & Page against real Meta Graph API (never simulate!)
    const verifyRes = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(cleanId)}?fields=id,name&access_token=${encodeURIComponent(cleanToken)}`
    );
    const verifyData = (await verifyRes.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      error?: {message?: string};
    };

    if (!verifyRes.ok || !verifyData.id) {
      res.status(400).json({
        error:
          verifyData.error?.message ||
          'Meta Graph API rejected the Page ID or Page Access Token.',
      });
      return;
    }

    const store = getStore();
    store.facebookPages = store.facebookPages.filter((p) => p.slot !== targetSlot);
    store.facebookPages.push({
      slot: targetSlot,
      pageId: verifyData.id,
      pageName: verifyData.name || `Facebook Page ${targetSlot}`,
      accessToken: cleanToken,
      connectedAt: new Date().toISOString(),
    });
    saveStore();

    res.json({
      ok: true,
      page: {
        slot: targetSlot,
        connected: true,
        pageId: verifyData.id,
        pageName: verifyData.name || `Facebook Page ${targetSlot}`,
      },
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to verify Facebook Page.',
    });
  }
});

app.delete('/api/facebook/pages/:slot', (req, res) => {
  const slot = Number(req.params.slot) === 2 ? 2 : 1;
  const store = getStore();
  store.facebookPages = store.facebookPages.filter((p) => p.slot !== slot);
  saveStore();
  res.json({ok: true});
});

app.post(
  '/api/facebook/upload',
  express.raw({
    type: ['video/*', 'application/octet-stream'],
    limit: '150mb',
  }),
  async (req, res) => {
    try {
      const store = getStore();
      const slot = Number(req.headers['x-facebook-slot']) === 2 ? 2 : 1;
      const page = store.facebookPages.find((p) => p.slot === slot);
      if (!page) {
        res.status(401).json({
          error: `Facebook Page ${slot} is not connected. Connect it with a Meta Page Access Token first.`,
        });
        return;
      }

      const videoBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (videoBuffer.length === 0) {
        res.status(400).json({error: 'Video payload is empty.'});
        return;
      }

      const metaHeader = req.headers['x-upload-meta'];
      let meta: {title?: string; description?: string} = {};
      if (typeof metaHeader === 'string' && metaHeader.trim()) {
        meta = JSON.parse(decodeURIComponent(metaHeader)) as typeof meta;
      }

      const form = new FormData();
      form.append('access_token', page.accessToken);
      form.append('title', (meta.title || 'My AI Agent Video').slice(0, 200));
      form.append('description', (meta.description || 'Published via My AI Agent').slice(0, 4000));
      form.append(
        'source',
        new Blob([new Uint8Array(videoBuffer)], {type: 'video/mp4'}),
        'video.mp4'
      );

      const fbRes = await fetch(
        `https://graph-video.facebook.com/v20.0/${encodeURIComponent(page.pageId)}/videos`,
        {
          method: 'POST',
          body: form,
        }
      );
      const fbJson = (await fbRes.json().catch(() => ({}))) as {
        id?: string;
        error?: {message?: string};
      };

      if (!fbRes.ok || !fbJson.id) {
        res.status(400).json({
          error: fbJson.error?.message || `Facebook upload failed (HTTP ${fbRes.status}).`,
        });
        return;
      }

      res.json({
        ok: true,
        slot,
        videoId: fbJson.id,
        watchUrl: `https://www.facebook.com/${page.pageId}/videos/${fbJson.id}`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected Facebook upload error.',
      });
    }
  }
);

app.use('/api', (_req, res) => {
  res.status(404).json({error: 'API endpoint not found.'});
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/auth')) {
      const status =
        typeof (err as {status?: number})?.status === 'number'
          ? (err as {status: number}).status
          : 400;
      const message =
        err instanceof Error ? err.message : 'Invalid request payload.';
      res.status(status).json({error: message});
      return;
    }
    next(err);
  }
);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {server: httpServer},
        hmr: process.env.DISABLE_HMR === 'true' ? false : {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`My AI Agent server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
