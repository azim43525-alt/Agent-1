/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Bell,
  BellRing,
  CalendarClock,
  Film,
  Layers,
  MessageSquareText,
  Mic,
  Moon,
  Phone,
  ShieldAlert,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import {AgentWorkspace} from './components/AgentWorkspace';
import {AlertsPrayerPanel} from './components/AlertsPrayerPanel';
import {BackgroundPanel} from './components/BackgroundPanel';
import {FloatingBubble} from './components/FloatingBubble';
import {HubPanel} from './components/HubPanel';
import {MessagesPanel} from './components/MessagesPanel';
import {SchedulerPanel} from './components/SchedulerPanel';
import {ScreenOffStandby} from './components/ScreenOffStandby';
import {ShortsStudio} from './components/ShortsStudio';
import {useOnlineStatus, usePWAInstall} from './hooks/usePWAInstall';
import {useYouTubeAuth} from './hooks/useYouTubeAuth';
import {
  AgentTab,
  AiReplyHistoryItem,
  AlarmItem,
  BatteryAlertSettings,
  ChatMessage,
  DeviceControlState,
  FacebookPageSlotInfo,
  GeneratedMediaItem,
  HybridRouterMode,
  IncomingMessageItem,
  MemoryItem,
  PermissionStatusMap,
  PrayerName,
  PrayerSettings,
  PrayerTimingsMap,
  SavedContact,
  ScheduledPost,
  ShortsDraft,
  SupportedLanguage,
  TaskItem,
  VoicePersonaId,
} from './types/agent';
import {
  VOICE_PERSONAS,
  captureScreenFrame,
  formatLocalDateTimeInput,
  formatRemainingBn,
  parsePrayerAppScheduleText,
  playAlarmTone,
  playWakeChime,
  safeReadJsonResponse,
  setBackgroundKeepAlive,
  speakText,
  stopAlarmTone,
  stopSpeaking,
  tryLocalOnDeviceIntent,
  unlockAudioContext,
} from './utils/audioAndDevice';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: Event) => void) | null;
  onend: (() => void) | null;
}

interface BatteryManagerLike extends EventTarget {
  charging: boolean;
  level: number;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

type ConfirmModalState =
  | {kind: 'call'; name: string; phone: string}
  | {kind: 'clear-history'}
  | {kind: 'restore-backup'; jsonText: string};

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_SHORTS_DRAFT: ShortsDraft = {
  videoTitle: 'Daily AI Productivity Tip',
  hookText: 'এই ১টি ট্রিকস আপনার প্রতিদিন ১ ঘণ্টা বাঁচাবে!',
  captionOverlay: 'শেষ পর্যন্ত দেখুন — এখনই ট্রাই করুন',
  description: 'Created in My AI Agent Creative Studio.',
  hashtags: ['#Shorts', '#Productivity', '#MyAIAgent'],
  targetPlatform: 'YouTube Shorts',
  aspectRatio: '9:16',
  resolution: '1080p',
  subtitleFont: 'Noto Sans Bengali',
  watermarkText: '@AzimBhai',
  musicVolume: 0.4,
  trimStartSec: 0,
  trimEndSec: 15,
  colorPreset: 'contrast',
  zoomFill: true,
  subtitles: [],
};

const DEFAULT_BATTERY_SETTINGS: BatteryAlertSettings = {
  enabled: true,
  lowThresholdPercent: 20,
  alertLow: true,
  alertChargingStart: true,
  alertChargingStop: true,
  alertFull: true,
  lowMessageBn: 'আজিম ভাই, ফোনের চার্জ ২০ শতাংশে নেমে এসেছে। অনুগ্রহ করে চার্জার লাগান।',
  chargingStartMessageBn: 'চার্জার সংযুক্ত হয়েছে—ফোন এখন চার্জ হচ্ছে।',
  chargingStopMessageBn: 'চার্জার খোলা হয়েছে।',
  fullMessageBn: 'ফোন ১০০ শতাংশ চার্জ সম্পূর্ণ হয়েছে। এখন চার্জার খুলে ফেলতে পারেন।',
};

const DEFAULT_PRAYER_TIMINGS: PrayerTimingsMap = {
  Fajr: '05:12',
  Sunrise: '06:32',
  Dhuhr: '11:53',
  Asr: '15:38',
  Maghrib: '17:14',
  Isha: '18:34',
};

const DEFAULT_PRAYER_SETTINGS: PrayerSettings = {
  enabled: true,
  city: 'Dhaka',
  country: 'Bangladesh',
  method: 1,
  announce20MinBefore: true,
  announceAtTime: true,
  useManualMosqueTimes: false,
  manualTimings: DEFAULT_PRAYER_TIMINGS,
  enabledPrayers: {
    Fajr: true,
    Dhuhr: true,
    Asr: true,
    Maghrib: true,
    Isha: true,
  },
};

const PRAYER_BN_NAMES: Record<PrayerName, string> = {
  Fajr: 'ফজর',
  Dhuhr: 'যোহর',
  Asr: 'আসর',
  Maghrib: 'মাগরিব',
  Isha: 'এশা',
};

function hhmmToMinutes(hhmm: string): number | null {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export default function App() {
  const [agentName, setAgentName] = useState<string>(() => {
    const saved = loadJSON('mpa_agent_name', 'My AI Agent');
    return /maya/i.test(saved) ? 'My AI Agent' : saved;
  });
  const [activeTab, setActiveTab] = useState<AgentTab>('agent');
  const [darkMode, setDarkMode] = useState<boolean>(() => loadJSON('mpa_dark_mode', false));
  const [language, setLanguage] = useState<SupportedLanguage>(() =>
    loadJSON('mpa_language', 'bn-BD')
  );
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState<boolean>(() =>
    loadJSON('mpa_voice_reply', true)
  );
  const [voicePersona, setVoicePersona] = useState<VoicePersonaId>(() => {
    const raw = loadJSON<string>('mpa_voice_persona', 'neela');
    return raw === 'zayan' || raw === 'venom' ? raw : 'neela';
  });
  const [routerMode, setRouterMode] = useState<HybridRouterMode>(() =>
    loadJSON('mpa_router_mode', 'auto')
  );
  const [continuousVoice, setContinuousVoice] = useState<boolean>(() =>
    loadJSON('mpa_continuous_voice_v2', false)
  );
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [inputValue, setInputValue] = useState<string>('');
  const [screenPreview, setScreenPreview] = useState<{
    base64: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);
  const [pendingStudioVideo, setPendingStudioVideo] = useState<{
    dataUrl: string;
    title?: string;
    format?: 'shorts' | 'video';
  } | null>(null);

  const [alarms, setAlarms] = useState<AlarmItem[]>(() =>
    loadJSON('mpa_alarms', [
      {
        id: 'alarm-default-1',
        time24h: '06:30',
        label: 'সকালের ঘুম ভাঙার অ্যালার্ম',
        enabled: true,
        repeatDaily: true,
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
        ringtonePreset: 'chime',
        volume: 0.85,
        speakAnnouncement: true,
      },
    ])
  );
  const [ringingAlarm, setRingingAlarm] = useState<AlarmItem | null>(null);

  // Battery & Prayer States
  const [batterySettings, setBatterySettings] = useState<BatteryAlertSettings>(() =>
    loadJSON('mpa_battery_settings', DEFAULT_BATTERY_SETTINGS)
  );
  const [batteryLive, setBatteryLive] = useState<{
    supported: boolean;
    levelPct: number | null;
    charging: boolean | null;
  }>({
    supported: typeof navigator !== 'undefined' && 'getBattery' in navigator,
    levelPct: null,
    charging: null,
  });

  const [prayerSettings, setPrayerSettings] = useState<PrayerSettings>(() =>
    loadJSON('mpa_prayer_settings', DEFAULT_PRAYER_SETTINGS)
  );
  const [prayerTimings, setPrayerTimings] = useState<PrayerTimingsMap>(() =>
    loadJSON('mpa_prayer_timings', DEFAULT_PRAYER_TIMINGS)
  );
  const [prayerSource, setPrayerSource] = useState<string>('Dhaka Offline Cache');

  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPost[]>(() =>
    loadJSON('mpa_scheduled_posts', [])
  );
  const [facebookPages, setFacebookPages] = useState<FacebookPageSlotInfo[]>([
    {slot: 1, connected: false, pageId: null, pageName: null, connectedAt: null},
    {slot: 2, connected: false, pageId: null, pageName: null, connectedAt: null},
  ]);

  const [busyMode, setBusyMode] = useState<boolean>(() => loadJSON('mpa_busy_mode', true));
  const [busyReason, setBusyReason] = useState<string>(() =>
    loadJSON('mpa_busy_reason', 'আজিম ভাই এখন একটু ব্যস্ত আছেন, একটু পরে মেসেজ দিন')
  );
  const [messageInbox, setMessageInbox] = useState<IncomingMessageItem[]>(() =>
    loadJSON('mpa_message_inbox', [])
  );
  const [aiReplyHistory, setAiReplyHistory] = useState<AiReplyHistoryItem[]>([]);
  const [senderReplyCounts, setSenderReplyCounts] = useState<Record<string, number>>({});
  const [isProcessingMessage, setIsProcessingMessage] = useState<boolean>(false);
  const [messageError, setMessageError] = useState<string | null>(null);

  const [shortsDraft, setShortsDraft] = useState<ShortsDraft>(() => ({
    ...DEFAULT_SHORTS_DRAFT,
    ...loadJSON('mpa_shorts_draft', DEFAULT_SHORTS_DRAFT),
  }));

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [mediaHistory, setMediaHistory] = useState<GeneratedMediaItem[]>([]);
  const [contacts, setContacts] = useState<SavedContact[]>(() => loadJSON('mpa_contacts', []));
  const [aiStatus, setAiStatus] = useState<{
    geminiConfigured: boolean;
    primaryModel: string;
    ttsPersonas: string[];
  }>({
    geminiConfigured: true,
    primaryModel: 'gemini-4-hydrogen',
    ttsPersonas: ['neela', 'zayan', 'venom'],
  });

  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  const [deviceState, setDeviceState] = useState<DeviceControlState>({
    screenStandby: false,
    wakeLockActive: false,
    wifi: true,
    bluetooth: false,
    dnd: false,
    torch: false,
    wifiAfterUpload: loadJSON('mpa_wifi_after_upload', true),
    floatingAssistant: loadJSON('mpa_floating_bubble', true),
    backgroundKeepAlive: loadJSON('mpa_bg_keep_alive', true),
  });

  const [permissions, setPermissions] = useState<PermissionStatusMap>({
    microphone: 'prompt',
    notifications: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
    screenVision:
      typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia
        ? 'ready'
        : 'unsupported',
    wakeLock:
      typeof navigator !== 'undefined' && 'wakeLock' in navigator ? 'ready' : 'unsupported',
    batteryApi:
      typeof navigator !== 'undefined' && 'getBattery' in navigator ? 'active' : 'unsupported',
    contactsApi:
      typeof navigator !== 'undefined' && 'contacts' in navigator ? 'ready' : 'unsupported',
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadJSON('mpa_messages', [
      {
        id: 'welcome-1',
        role: 'model',
        text: 'আসসালামু আলাইকুম আজিম ভাই! আমি আপনার My AI Agent। ভয়েস, অফলাইন কুইক কমান্ড, নামাজের রিমাইন্ডার, ব্যাটারি অ্যালার্ট, অটো-রিপ্লাই, এবং ভিডিও স্টুডিও ও আপলোড সিডিউলার সব প্রস্তুত আছে।',
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ])
  );

  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();
  const youtubeAuth = useYouTubeAuth();

  const videoFilesRef = useRef<Map<string, Blob>>(new Map());
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const silenceRafRef = useRef<number | null>(null);
  const silenceAudioCtxRef = useRef<AudioContext | null>(null);
  const maxRecordTimerRef = useRef<number | null>(null);
  const wakeLockSentinelRef = useRef<{release: () => Promise<void>} | null>(null);
  const standbyRef = useRef(deviceState.screenStandby);
  const continuousRef = useRef(continuousVoice);
  const agentNameRef = useRef(agentName);
  const routerModeRef = useRef(routerMode);
  const speechFatalErrorRef = useRef(false);
  const cancelRecordingDiscardRef = useRef(false);
  const recorderHeardSpeechRef = useRef(true);
  const speechBufferRef = useRef<string>('');
  const speechInterimRef = useRef<string>('');
  const speechFlushTimerRef = useRef<number | null>(null);
  const userPausedVoiceRef = useRef<boolean>(false);
  const lastInputWasVoiceRef = useRef<boolean>(false);
  const autoResumedCaptureRef = useRef<boolean>(false);
  const activeTabRef = useRef<AgentTab>(activeTab);
  const startListeningRef = useRef<(() => Promise<void>) | null>(null);

  // Anti-repeat tracking refs for battery & prayer voice notifications
  const prevBatteryRef = useRef<{charging: boolean | null; levelPct: number | null}>({
    charging: null,
    levelPct: null,
  });
  const lowBatteryNotifiedRef = useRef(false);
  const fullBatteryNotifiedRef = useRef(false);
  const prayerFiredSetRef = useRef<Set<string>>(new Set());

  const safeSaveJSON = useCallback((key: string, val: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    standbyRef.current = deviceState.screenStandby;
  }, [deviceState.screenStandby]);
  useEffect(() => {
    continuousRef.current = continuousVoice;
    safeSaveJSON('mpa_continuous_voice_v2', continuousVoice);
  }, [continuousVoice, safeSaveJSON]);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  useEffect(() => {
    agentNameRef.current = agentName;
    safeSaveJSON('mpa_agent_name', agentName);
  }, [agentName, safeSaveJSON]);
  useEffect(() => {
    routerModeRef.current = routerMode;
    safeSaveJSON('mpa_router_mode', routerMode);
  }, [routerMode, safeSaveJSON]);

  useEffect(() => {
    safeSaveJSON('mpa_dark_mode', darkMode);
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_language', language);
  }, [language, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_voice_reply', voiceReplyEnabled);
  }, [voiceReplyEnabled, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_voice_persona', voicePersona);
  }, [voicePersona, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_alarms', alarms);
  }, [alarms, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_battery_settings', batterySettings);
  }, [batterySettings, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_prayer_settings', prayerSettings);
  }, [prayerSettings, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_prayer_timings', prayerTimings);
  }, [prayerTimings, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_scheduled_posts', scheduledPosts);
  }, [scheduledPosts, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_busy_mode', busyMode);
  }, [busyMode, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_busy_reason', busyReason);
  }, [busyReason, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_contacts', contacts);
  }, [contacts, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_floating_bubble', deviceState.floatingAssistant);
    safeSaveJSON('mpa_wifi_after_upload', deviceState.wifiAfterUpload);
    safeSaveJSON('mpa_bg_keep_alive', deviceState.backgroundKeepAlive);
  }, [
    deviceState.backgroundKeepAlive,
    deviceState.floatingAssistant,
    deviceState.wifiAfterUpload,
    safeSaveJSON,
  ]);

  useEffect(() => {
    setBackgroundKeepAlive(deviceState.backgroundKeepAlive);
    if (!deviceState.backgroundKeepAlive) return;
    const onFirstGesture = () => {
      unlockAudioContext();
    };
    window.addEventListener('pointerdown', onFirstGesture, {passive: true});
    window.addEventListener('keydown', onFirstGesture, {passive: true});
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [deviceState.backgroundKeepAlive]);
  useEffect(() => {
    const storageSafeInbox = messageInbox.slice(0, 30).map((m) => ({
      ...m,
      audioDataUrl: undefined,
    }));
    safeSaveJSON('mpa_message_inbox', storageSafeInbox);
  }, [messageInbox, safeSaveJSON]);
  useEffect(() => {
    safeSaveJSON('mpa_shorts_draft', shortsDraft);
  }, [shortsDraft, safeSaveJSON]);
  useEffect(() => {
    const storageSafeMessages = messages.slice(-30).map((m) => ({
      ...m,
      attachedVideo: undefined,
    }));
    safeSaveJSON('mpa_messages', storageSafeMessages);
  }, [messages, safeSaveJSON]);

  useEffect(() => {
    if (!isOnline) return;
    void fetch('/api/messages/rule', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        enabled: busyMode,
        replyInstruction: busyReason,
        agentName,
      }),
    }).catch(() => {});
  }, [agentName, busyMode, busyReason, isOnline]);

  // Initial Hydrate from Server Store (AI Status, Memories, Tasks, Queue, AI History, Facebook Pages)
  const refreshMessageHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/messages/history');
      if (!res.ok) return;
      const data = await safeReadJsonResponse<{
        items?: AiReplyHistoryItem[];
        senderReplyCounts?: Record<string, number>;
      }>(res);
      if (Array.isArray(data.items)) setAiReplyHistory(data.items);
      if (data.senderReplyCounts) setSenderReplyCounts(data.senderReplyCounts);
    } catch {
      // ignore
    }
  }, []);

  const refreshFacebookPages = useCallback(async () => {
    try {
      const res = await fetch('/api/facebook/pages');
      if (!res.ok) return;
      const data = await safeReadJsonResponse<{pages?: FacebookPageSlotInfo[]}>(res);
      if (Array.isArray(data.pages)) setFacebookPages(data.pages);
    } catch {
      // ignore
    }
  }, []);

  const refreshPrayerTimes = useCallback(
    async (coords?: {lat: number; lng: number}) => {
      try {
        const savedCoords = coords || loadJSON<{lat: number; lng: number} | null>('mpa_prayer_coords', null);
        const q = new URLSearchParams({
          method: String(prayerSettings.method || 1),
          school: '1',
        });
        if (savedCoords && !coords) {
          q.set('lat', String(savedCoords.lat));
          q.set('lng', String(savedCoords.lng));
        } else if (coords) {
          safeSaveJSON('mpa_prayer_coords', coords);
          q.set('lat', String(coords.lat));
          q.set('lng', String(coords.lng));
        } else {
          q.set('city', prayerSettings.city || 'Dhaka');
          q.set('country', prayerSettings.country || 'Bangladesh');
        }
        const res = await fetch(`/api/prayer-times?${q.toString()}`);
        if (!res.ok) return;
        const data = await safeReadJsonResponse<{
          source?: string;
          timings?: PrayerTimingsMap;
        }>(res);
        if (data.timings) {
          setPrayerTimings(data.timings);
          setPrayerSource(
            data.source === 'aladhan-live'
              ? coords || savedCoords
                ? 'Aladhan GPS Live (Hanafi)'
                : `Aladhan Live · ${prayerSettings.city} (Hanafi)`
              : 'Dhaka Offline Fallback (Hanafi)'
          );
        }
      } catch {
        setPrayerSource('Offline Cached Timings');
      }
    },
    [prayerSettings.city, prayerSettings.country, prayerSettings.method, safeSaveJSON]
  );

  const handleDetectGpsPrayerTimes = useCallback(async (): Promise<string> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      throw new Error('এই ব্রাউজারে GPS লোকেশন সাপোর্ট করে না।');
    }
    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 10000,
      });
    });
    const coords = {
      lat: Number(pos.coords.latitude.toFixed(4)),
      lng: Number(pos.coords.longitude.toFixed(4)),
    };
    await refreshPrayerTimes(coords);
    setPrayerSettings((prev) => ({...prev, useManualMosqueTimes: false}));
    return `GPS (${coords.lat}, ${coords.lng}) অনুযায়ী নামাজের সময় আপডেট হয়েছে।`;
  }, [refreshPrayerTimes]);

  const handleSyncPrayerAppSchedule = useCallback((rawText: string): Partial<PrayerTimingsMap> => {
    const parsed = parsePrayerAppScheduleText(rawText);
    if (!parsed) {
      throw new Error('টেক্সট থেকে কোনো নামাজের সময় খুঁজে পাওয়া যায়নি। উদাহরণ: Fajr 05:12, Dhuhr 11:53, Asr 15:38, Maghrib 17:14, Isha 18:34');
    }
    setPrayerSettings((prev) => ({
      ...prev,
      useManualMosqueTimes: true,
      manualTimings: {
        ...prev.manualTimings,
        ...parsed,
      },
    }));
    return parsed;
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    void fetch('/api/ai/status')
      .then((r) => r.json())
      .then((d) => {
        if (typeof d?.geminiConfigured === 'boolean') setAiStatus(d);
      })
      .catch(() => {});

    void fetch('/api/workspace/state')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.memories)) setMemories(d.memories);
        if (Array.isArray(d?.tasks)) setTasks(d.tasks);
        if (Array.isArray(d?.mediaHistory)) setMediaHistory(d.mediaHistory);
        if (Array.isArray(d?.uploadQueue) && d.uploadQueue.length > 0) {
          setScheduledPosts((prev) => (prev.length === 0 ? d.uploadQueue : prev));
        }
      })
      .catch(() => {});

    void refreshMessageHistory();
    void refreshFacebookPages();
    void refreshPrayerTimes();
  }, [isOnline, refreshFacebookPages, refreshMessageHistory, refreshPrayerTimes]);

  // Effective prayer timings (Aladhan or Connected Prayer App / Manual override)
  const effectivePrayerTimings = useMemo(
    () => (prayerSettings.useManualMosqueTimes ? prayerSettings.manualTimings : prayerTimings),
    [prayerSettings.manualTimings, prayerSettings.useManualMosqueTimes, prayerTimings]
  );

  // Compute Next Prayer info with accurate Bengali math
  const nextPrayerInfo = useMemo(() => {
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const order: PrayerName[] = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    for (const name of order) {
      const t = effectivePrayerTimings[name];
      const mins = hhmmToMinutes(t);
      if (mins !== null && mins > nowMins) {
        const diff = mins - nowMins;
        return {name, time: t, remainingText: formatRemainingBn(diff)};
      }
    }
    const fajrMins = hhmmToMinutes(effectivePrayerTimings.Fajr) ?? 312;
    return {
      name: 'Fajr' as PrayerName,
      time: effectivePrayerTimings.Fajr,
      remainingText: formatRemainingBn(1440 - nowMins + fajrMins),
    };
  }, [effectivePrayerTimings]);

  const sendSystemNotification = useCallback((title: string, body: string) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if ('serviceWorker' in navigator) {
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_AGENT_NOTIFICATION',
          title,
          body,
          tag: `my-ai-agent-${title.toLowerCase().replace(/\s+/g, '-')}`,
        });
        return;
      }
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, {body}))
        .catch(() => {});
    } else {
      try {
        new Notification(title, {body});
      } catch {
        // ignore
      }
    }
  }, []);

  // Battery Status Live Monitor & Voice Alerts
  useEffect(() => {
    const nav = navigator as Navigator & {getBattery?: () => Promise<BatteryManagerLike>};
    if (!nav.getBattery) {
      setBatteryLive({supported: false, levelPct: null, charging: null});
      return;
    }

    let batteryObj: BatteryManagerLike | null = null;
    const syncBattery = () => {
      if (!batteryObj) return;
      const pct = Math.round(batteryObj.level * 100);
      const charging = batteryObj.charging;
      setBatteryLive({supported: true, levelPct: pct, charging});

      const prev = prevBatteryRef.current;
      if (prev.charging !== null && prev.charging !== charging && batterySettings.enabled) {
        if (charging && batterySettings.alertChargingStart) {
          lowBatteryNotifiedRef.current = false;
          sendSystemNotification('Battery Charging', batterySettings.chargingStartMessageBn);
          if (voiceReplyEnabled) {
            void speakText(batterySettings.chargingStartMessageBn, language, voicePersona);
          }
        } else if (!charging && batterySettings.alertChargingStop) {
          fullBatteryNotifiedRef.current = false;
          sendSystemNotification('Charger Unplugged', batterySettings.chargingStopMessageBn);
          if (voiceReplyEnabled) {
            void speakText(batterySettings.chargingStopMessageBn, language, voicePersona);
          }
        }
      }

      if (
        batterySettings.enabled &&
        batterySettings.alertLow &&
        !charging &&
        pct <= batterySettings.lowThresholdPercent &&
        !lowBatteryNotifiedRef.current
      ) {
        lowBatteryNotifiedRef.current = true;
        sendSystemNotification(`Low Battery (${pct}%)`, batterySettings.lowMessageBn);
        if (voiceReplyEnabled) {
          void speakText(batterySettings.lowMessageBn, language, voicePersona);
        }
      } else if (pct > batterySettings.lowThresholdPercent + 5) {
        lowBatteryNotifiedRef.current = false;
      }

      if (
        batterySettings.enabled &&
        batterySettings.alertFull &&
        charging &&
        pct >= 100 &&
        !fullBatteryNotifiedRef.current
      ) {
        fullBatteryNotifiedRef.current = true;
        sendSystemNotification('Battery Full (100%)', batterySettings.fullMessageBn);
        if (voiceReplyEnabled) {
          void speakText(batterySettings.fullMessageBn, language, voicePersona);
        }
      } else if (pct < 98) {
        fullBatteryNotifiedRef.current = false;
      }

      prevBatteryRef.current = {charging, levelPct: pct};
    };

    nav
      .getBattery()
      .then((bm) => {
        batteryObj = bm;
        syncBattery();
        bm.addEventListener('levelchange', syncBattery);
        bm.addEventListener('chargingchange', syncBattery);
      })
      .catch(() => {
        setBatteryLive({supported: false, levelPct: null, charging: null});
      });

    return () => {
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', syncBattery);
        batteryObj.removeEventListener('chargingchange', syncBattery);
      }
    };
  }, [batterySettings, language, sendSystemNotification, voicePersona, voiceReplyEnabled]);

  const triggerAlarmNow = useCallback(
    (alarm: AlarmItem) => {
      setRingingAlarm(alarm);
      setDeviceState((prev) => ({...prev, screenStandby: false}));
      playAlarmTone(
        alarm.ringtonePreset || 'chime',
        alarm.volume ?? 0.85,
        alarm.customRingtoneDataUrl
      );

      sendSystemNotification(`${agentNameRef.current} · Alarm`, `${alarm.time24h} — ${alarm.label}`);

      if (voiceReplyEnabled && alarm.speakAnnouncement !== false) {
        const isBn = /[\u0980-\u09FF]/.test(alarm.label);
        const greeting = isBn
          ? `সুপ্রভাত আজিম ভাই! এখন ${alarm.time24h} বাজে। ${alarm.label}।`
          : `Good morning Azim Bhai! It is ${alarm.time24h}. ${alarm.label}.`;
        window.setTimeout(() => void speakText(greeting, language, voicePersona), 1600);
      }
    },
    [language, sendSystemNotification, voicePersona, voiceReplyEnabled]
  );

  // 1-second Watcher for Alarms (with repeatDays), Prayer Reminders (20-min before & at time), and Upload Queue
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const dayOfWeek = now.getDay();
      const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

      const nowMins = now.getHours() * 60 + now.getMinutes();
      const inTriggerWindow = (targetMins: number) =>
        nowMins >= targetMins && nowMins <= targetMins + 2;

      // Check Alarms (2-min tolerant window for background browser throttling)
      setAlarms((prev) => {
        let changed = false;
        const next = prev.map((a) => {
          const dayAllowed =
            !a.repeatDays || a.repeatDays.length === 0 || a.repeatDays.includes(dayOfWeek);
          const alarmMins = hhmmToMinutes(a.time24h);
          if (
            a.enabled &&
            dayAllowed &&
            alarmMins !== null &&
            inTriggerWindow(alarmMins) &&
            a.lastTriggeredDate !== todayKey
          ) {
            changed = true;
            window.setTimeout(() => triggerAlarmNow(a), 0);
            const hasRepeat = a.repeatDaily || (a.repeatDays && a.repeatDays.length > 0);
            return {
              ...a,
              lastTriggeredDate: todayKey,
              enabled: Boolean(hasRepeat),
            };
          }
          return a;
        });
        return changed ? next : prev;
      });

      // Check Prayer Times (20 minutes before current waqt ends / next waqt starts, plus exact start)
      if (prayerSettings.enabled) {
        const endingWarnings: Array<{
          key: string;
          targetTime: string;
          enabled: boolean;
          title: string;
          messageBn: string;
        }> = [
          {
            key: 'FajrEnd',
            targetTime: effectivePrayerTimings.Sunrise,
            enabled: prayerSettings.enabledPrayers.Fajr,
            title: 'Fajr Waqt Ending (20m left)',
            messageBn: 'ভাই, আপনার ফজরের নামাজের সময় শেষ হতে আর মাত্র ২০ মিনিট বাকি! সূর্যোদয়ের আগেই ফজরের নামাজ আদায় করে নিন।',
          },
          {
            key: 'DhuhrEnd',
            targetTime: effectivePrayerTimings.Asr,
            enabled: prayerSettings.enabledPrayers.Dhuhr,
            title: 'Dhuhr Ending / Asr in 20m',
            messageBn: 'ভাই, যোহরের নামাজের সময় শেষ হয়ে আসর শুরু হতে আর মাত্র ২০ মিনিট বাকি! নামাজ বাকি থাকলে এখনি আদায় করে নিন।',
          },
          {
            key: 'AsrEnd',
            targetTime: effectivePrayerTimings.Maghrib,
            enabled: prayerSettings.enabledPrayers.Asr,
            title: 'Asr Ending / Maghrib in 20m',
            messageBn: 'ভাই, আসরের নামাজের সময় শেষ হয়ে মাগরিব শুরু হতে আর মাত্র ২০ মিনিট বাকি! আসরের নামাজ বাকি থাকলে তাড়াতাড়ি পড়ে নিন।',
          },
          {
            key: 'MaghribEnd',
            targetTime: effectivePrayerTimings.Isha,
            enabled: prayerSettings.enabledPrayers.Maghrib,
            title: 'Maghrib Ending / Isha in 20m',
            messageBn: 'ভাই, মাগরিবের নামাজের সময় শেষ হয়ে এশা শুরু হতে আর মাত্র ২০ মিনিট বাকি! মাগরিব বাকি থাকলে এখনি আদায় করে নিন।',
          },
        ];

        if (prayerSettings.announce20MinBefore) {
          for (const warn of endingWarnings) {
            if (!warn.enabled) continue;
            const targetMins = hhmmToMinutes(warn.targetTime);
            if (targetMins === null || targetMins < 20) continue;
            const preKey = `${todayKey}:${warn.key}:pre20`;
            if (inTriggerWindow(targetMins - 20) && !prayerFiredSetRef.current.has(preKey)) {
              prayerFiredSetRef.current.add(preKey);
              sendSystemNotification(warn.title, warn.messageBn);
              if (voiceReplyEnabled) {
                void speakText(warn.messageBn, language, voicePersona);
              }
            }
          }
        }

        const prayerKeys: PrayerName[] = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
        for (const pName of prayerKeys) {
          if (!prayerSettings.enabledPrayers[pName]) continue;
          const timeStr = effectivePrayerTimings[pName];
          const targetMins = hhmmToMinutes(timeStr);
          if (targetMins === null) continue;

          if (prayerSettings.announceAtTime) {
            const atKey = `${todayKey}:${pName}:atTime`;
            if (inTriggerWindow(targetMins) && !prayerFiredSetRef.current.has(atKey)) {
              prayerFiredSetRef.current.add(atKey);
              const bnMsg = `আজিম ভাই, এখন ${PRAYER_BN_NAMES[pName]} নামাজের ওয়াক্ত শুরু হয়েছে (${timeStr})।`;
              sendSystemNotification(`${pName} Time (${timeStr})`, bnMsg);
              if (voiceReplyEnabled) {
                void speakText(bnMsg, language, voicePersona);
              }
            }
          }
        }
      }

      // Check Scheduled Social Posts
      const nowIsoMs = now.getTime();
      setScheduledPosts((prev) => {
        let changed = false;
        const next = prev.map((p) => {
          if (p.status === 'scheduled') {
            const targetMs = new Date(p.scheduledTimeLocal).getTime();
            if (!Number.isNaN(targetMs) && targetMs <= nowIsoMs) {
              changed = true;
              sendSystemNotification(
                `${p.platform} Upload Ready`,
                `"${p.title}" is scheduled for now.`
              );
              return {...p, status: 'due' as const};
            }
          }
          return p;
        });
        return changed ? next : prev;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    effectivePrayerTimings,
    language,
    prayerSettings,
    sendSystemNotification,
    triggerAlarmNow,
    voicePersona,
    voiceReplyEnabled,
  ]);

  // Poll incoming message webhook notifications (optional endpoint) & refresh privacy-safe history
  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;

    const pollIncoming = async () => {
      try {
        const res = await fetch('/api/messages/incoming');
        if (!res.ok || cancelled) return;
        const data = await safeReadJsonResponse<{items?: IncomingMessageItem[]}>(res);
        const serverItems = Array.isArray(data.items) ? data.items : [];
        const unread = serverItems.filter((item) => !item.readOut);
        if (unread.length === 0 || cancelled) return;

        setMessageInbox((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const fresh = unread
            .filter((u) => !existingIds.has(u.id))
            .map((u) => ({...u, readOut: true}));
          return fresh.length > 0 ? [...fresh, ...prev].slice(0, 30) : prev;
        });

        for (const item of unread) {
          void fetch('/api/messages/mark-read', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({id: item.id, readOut: true}),
          }).catch(() => {});

          sendSystemNotification(`${item.sender} (${item.sourceApp})`, item.messageText);
        }

        void refreshMessageHistory();

        const latest = unread[0];
        if (voiceReplyEnabled && latest?.spokenSummaryBn) {
          void speakText(latest.spokenSummaryBn, language, voicePersona);
        }
      } catch {
        // Ignore transient polling failures
      }
    };

    const interval = window.setInterval(() => {
      void pollIncoming();
    }, 6000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isOnline, language, refreshMessageHistory, sendSystemNotification, voicePersona, voiceReplyEnabled]);

  const handleToggleWakeLock = useCallback(
    async (forceOn?: boolean) => {
      const nav = navigator as Navigator & {
        wakeLock?: {request: (type: 'screen') => Promise<{release: () => Promise<void>}>};
      };
      const nextState = forceOn !== undefined ? forceOn : !deviceState.wakeLockActive;

      if (!nav.wakeLock) {
        setDeviceState((prev) => ({...prev, wakeLockActive: nextState}));
        return;
      }

      try {
        if (nextState) {
          wakeLockSentinelRef.current = await nav.wakeLock.request('screen');
          setDeviceState((prev) => ({...prev, wakeLockActive: true}));
          setPermissions((prev) => ({...prev, wakeLock: 'active'}));
        } else {
          await wakeLockSentinelRef.current?.release();
          wakeLockSentinelRef.current = null;
          setDeviceState((prev) => ({...prev, wakeLockActive: false}));
          setPermissions((prev) => ({...prev, wakeLock: 'ready'}));
        }
      } catch {
        setDeviceState((prev) => ({...prev, wakeLockActive: false}));
      }
    },
    [deviceState.wakeLockActive]
  );

  const handleToggleDevice = useCallback(
    (key: keyof DeviceControlState) => {
      if (key === 'wakeLockActive') {
        void handleToggleWakeLock();
        return;
      }
      if (key === 'backgroundKeepAlive') {
        setDeviceState((prev) => {
          const next = !prev.backgroundKeepAlive;
          setBackgroundKeepAlive(next);
          return {...prev, backgroundKeepAlive: next};
        });
        return;
      }
      setDeviceState((prev) => ({...prev, [key]: !prev[key]}));
    },
    [handleToggleWakeLock]
  );

  const handleCaptureScreen = useCallback(async () => {
    try {
      const frame = await captureScreenFrame();
      setScreenPreview(frame);
      setPermissions((prev) => ({...prev, screenVision: 'active'}));
      setActiveTab('agent');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screen capture cancelled.';
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'model',
          text: msg,
          timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
        },
      ]);
    }
  }, []);

  const handleUploadVisionImage = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setScreenPreview({
        base64,
        mimeType: file.type || 'image/png',
        dataUrl,
      });
      setActiveTab('agent');
    };
    reader.readAsDataURL(file);
  }, []);

  const applyToolCalls = useCallback(
    (toolCalls: Array<{name: string; args: Record<string, unknown>}>): string[] => {
      const badges: string[] = [];

      for (const call of toolCalls) {
        if (call.name === 'set_alarm') {
          const time24h = String(call.args.time24h || '07:00').slice(0, 5);
          const label = String(call.args.label || 'Wake-up Alarm');
          const repeatDaily = Boolean(call.args.repeatDaily ?? true);
          setAlarms((prev) => [
            {
              id: `alarm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              time24h,
              label,
              enabled: true,
              repeatDaily,
              repeatDays: repeatDaily ? [0, 1, 2, 3, 4, 5, 6] : [],
              ringtonePreset: 'chime',
              volume: 0.85,
              speakAnnouncement: true,
            },
            ...prev,
          ]);
          badges.push(`Alarm ${time24h}`);
        } else if (call.name === 'schedule_social_upload') {
          const platform =
            String(call.args.platform || 'YouTube').toLowerCase().includes('face')
              ? 'Facebook'
              : 'YouTube';
          const formatRaw = String(call.args.format || '');
          const format: ScheduledPost['format'] = formatRaw.includes('Reel')
            ? 'Reels'
            : formatRaw.includes('Standard')
              ? 'Standard'
              : platform === 'Facebook'
                ? 'Reels'
                : 'Shorts';
          const scheduledTimeLocal =
            String(call.args.scheduledTimeLocal || '').slice(0, 16) ||
            formatLocalDateTimeInput(new Date(Date.now() + 3600000));
          const slotArg = String(call.args.accountSlot || '1');
          const targetSlot: 1 | 2 | 'both' =
            slotArg === 'both' ? 'both' : slotArg === '2' ? 2 : 1;
          setScheduledPosts((prev) => [
            {
              id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              platform,
              format,
              targetSlot,
              title: String(call.args.title || 'Scheduled Video'),
              caption: String(call.args.caption || ''),
              videoSource: String(call.args.videoUrlOrNote || 'Attached video'),
              scheduledTimeLocal,
              status: 'scheduled',
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ]);
          badges.push(`${platform} Scheduled`);
        } else if (call.name === 'prepare_shorts_edit') {
          const targetPlatform = String(call.args.targetPlatform || '').includes('Facebook')
            ? 'Facebook Reels'
            : 'YouTube Shorts';
          const trimDurationSec = Math.min(Math.max(Number(call.args.trimDurationSec) || 25, 5), 59);
          setShortsDraft((prev) => ({
            ...prev,
            videoTitle: String(call.args.videoTitle || prev.videoTitle),
            hookText: String(call.args.hookText || prev.hookText),
            targetPlatform,
            trimStartSec: 0,
            trimEndSec: trimDurationSec,
          }));
          setActiveTab('studio');
          badges.push('Video Studio Ready');
        } else if (call.name === 'call_contact') {
          const cName = String(call.args.contactName || 'Contact').trim();
          const matched = contacts.find((c) =>
            c.name.toLowerCase().includes(cName.toLowerCase())
          );
          const phone = String(call.args.phoneNumber || matched?.phone || '').trim();
          if (phone) {
            setConfirmModal({kind: 'call', name: matched?.name || cName, phone});
            badges.push(`Confirm Call: ${matched?.name || cName}`);
          } else {
            setActiveTab('hub');
            badges.push('Add Contact Number');
          }
        } else if (call.name === 'save_memory_or_task') {
          const kind = String(call.args.kind || 'memory');
          const content = String(call.args.content || '').trim();
          if (content) {
            if (kind === 'task') {
              setTasks((prev) => [
                {
                  id: `task-${Date.now()}`,
                  title: content,
                  dueLocal: call.args.dueLocal ? String(call.args.dueLocal) : undefined,
                  completed: false,
                  createdAt: new Date().toISOString(),
                },
                ...prev,
              ]);
              badges.push('Task Saved');
            } else {
              const cat = String(call.args.category || 'general') as MemoryItem['category'];
              setMemories((prev) => [
                {
                  id: `mem-${Date.now()}`,
                  content,
                  category: cat,
                  createdAt: new Date().toISOString(),
                },
                ...prev,
              ]);
              badges.push('Memory Saved');
            }
          }
        } else if (call.name === 'control_device') {
          const action = String(call.args.action || '');
          if (action === 'voice_on') {
            continuousRef.current = true;
            setContinuousVoice(true);
            userPausedVoiceRef.current = false;
            lastInputWasVoiceRef.current = true;
            playWakeChime();
            badges.push('Voice On');
          } else if (action === 'voice_off') {
            continuousRef.current = false;
            setContinuousVoice(false);
            userPausedVoiceRef.current = true;
            badges.push('Voice Off');
          } else if (action === 'sleep_screen') {
            setDeviceState((prev) => ({...prev, screenStandby: true}));
            badges.push('Screen Off');
          } else if (action === 'wake_screen') {
            setDeviceState((prev) => ({...prev, screenStandby: false}));
            playWakeChime();
            badges.push('Screen Awake');
          } else if (action === 'toggle_torch') {
            setDeviceState((prev) => ({...prev, torch: !prev.torch}));
            badges.push('Torch Toggled');
          } else if (action === 'toggle_dnd') {
            setDeviceState((prev) => ({...prev, dnd: !prev.dnd}));
            badges.push('DND Toggled');
          } else if (action === 'toggle_wifi') {
            setDeviceState((prev) => ({...prev, wifi: !prev.wifi}));
            badges.push('Wi-Fi Toggled');
          } else if (action === 'toggle_bluetooth') {
            setDeviceState((prev) => ({...prev, bluetooth: !prev.bluetooth}));
            badges.push('Bluetooth Toggled');
          } else if (action === 'request_screen_vision') {
            void handleCaptureScreen();
            badges.push('Screen Vision');
          } else if (action === 'open_permissions' || action === 'open_hub') {
            setActiveTab('hub');
            badges.push('System Hub');
          } else if (action === 'open_alarms') {
            setActiveTab('alerts');
            badges.push('Alerts & Prayer');
          } else if (action === 'open_messages') {
            setActiveTab('messages');
            badges.push('Messages');
          } else if (action === 'open_shorts') {
            setActiveTab('studio');
            badges.push('Video Studio');
          } else if (action === 'open_scheduler') {
            setActiveTab('scheduler');
            badges.push('Scheduler');
          }
        } else if (call.name === 'set_message_auto_reply_rule') {
          const enabled = call.args.enabled !== false;
          const platform = String(call.args.platform || 'All');
          const instruction = String(call.args.replyInstruction || '').trim();
          setBusyMode(enabled);
          if (instruction) setBusyReason(instruction);
          badges.push(
            enabled
              ? `${platform === 'All' ? 'Message' : platform} Auto-Reply On`
              : 'Auto-Reply Off'
          );
        } else if (call.name === 'rename_agent') {
          const newName = String(call.args.newName || '').trim();
          if (newName && !/maya/i.test(newName)) {
            setAgentName(newName);
            badges.push(`Renamed: ${newName}`);
          }
        } else if (call.name === 'set_prayer_schedule') {
          const useAuto = Boolean(call.args.useAutoLocation);
          if (useAuto) {
            setPrayerSettings((prev) => ({...prev, useManualMosqueTimes: false}));
            void refreshPrayerTimes();
            badges.push('Prayer Auto Sync');
          } else {
            const patch: Partial<PrayerTimingsMap> = {};
            const keys: Array<keyof PrayerTimingsMap> = [
              'Fajr',
              'Sunrise',
              'Dhuhr',
              'Asr',
              'Maghrib',
              'Isha',
            ];
            for (const k of keys) {
              const v = call.args[k.toLowerCase()];
              if (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v.trim())) {
                patch[k] = v.trim().padStart(5, '0');
              }
            }
            if (Object.keys(patch).length > 0) {
              setPrayerSettings((prev) => ({
                ...prev,
                useManualMosqueTimes: true,
                manualTimings: {...prev.manualTimings, ...patch},
              }));
              badges.push('Prayer Schedule Synced');
            }
          }
        }
      }

      return badges;
    },
    [contacts, handleCaptureScreen, refreshPrayerTimes]
  );

  const resumeHandsFreeIfEligible = useCallback(() => {
    if (
      (continuousRef.current || standbyRef.current) &&
      !userPausedVoiceRef.current &&
      (lastInputWasVoiceRef.current || standbyRef.current) &&
      activeTabRef.current === 'agent'
    ) {
      window.setTimeout(() => {
        if (
          (continuousRef.current || standbyRef.current) &&
          !userPausedVoiceRef.current &&
          activeTabRef.current === 'agent'
        ) {
          autoResumedCaptureRef.current = true;
          void startListeningRef.current?.();
        }
      }, 380);
    }
  }, []);

  const sendMessage = useCallback(
    async (overrideText?: string, fromVoice = false) => {
      const textToSend = (overrideText ?? inputValue).trim();
      if (!textToSend && !screenPreview) return;
      unlockAudioContext();
      lastInputWasVoiceRef.current = fromVoice;

      const timestamp = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: textToSend || 'Please inspect my screen.',
        timestamp,
        attachedImage: screenPreview?.dataUrl,
      };

      setMessages((prev) => [...prev, userMsg]);
      if (!overrideText) setInputValue('');

      const attachedFrame = screenPreview;
      setScreenPreview(null);

      // Hybrid AI Router Step 1: Local On-Device check (Auto or Forced Local)
      if (!attachedFrame && routerModeRef.current !== 'cloud') {
        const prayerSummary = `পরবর্তী নামাজ ${PRAYER_BN_NAMES[nextPrayerInfo.name]} ${nextPrayerInfo.time}-এ (${nextPrayerInfo.remainingText})।`;
        const localIntent = tryLocalOnDeviceIntent(
          textToSend,
          agentNameRef.current,
          {
            batteryLevelPct: batteryLive.levelPct,
            batteryCharging: batteryLive.charging,
            nextPrayerText: prayerSummary,
          },
          routerModeRef.current === 'local'
        );
        if (localIntent?.handled) {
          const badges = applyToolCalls(localIntent.toolCalls);
          setMessages((prev) => [
            ...prev,
            {
              id: `m-${Date.now()}`,
              role: 'model',
              text: localIntent.replyText,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
              actionBadges: badges,
              source: 'on-device',
            },
          ]);
          if (voiceReplyEnabled) {
            await speakText(localIntent.replyText, language, voicePersona);
          }
          resumeHandsFreeIfEligible();
          return;
        }
      }

      setIsSending(true);
      let spokenReplyToPlay: Promise<void> | null = null;
      try {
        const historyPayload = messages
          .filter((m) => !m.id.startsWith('err-') && m.text.trim().length > 0)
          .slice(-8)
          .map((m) => ({role: m.role, text: m.text}));

        const nowDate = new Date();
        const pad2 = (n: number) => String(n).padStart(2, '0');
        const currentTime24h = `${pad2(nowDate.getHours())}:${pad2(nowDate.getMinutes())}`;
        const contextSummary = `Current Local Time: ${currentTime24h} (${nowDate.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}). Battery: ${
          batteryLive.supported && batteryLive.levelPct !== null
            ? `${batteryLive.levelPct}% (${batteryLive.charging ? 'charging' : 'on battery'})`
            : 'unavailable'
        }. Prayer Schedule (${prayerSettings.useManualMosqueTimes ? 'Connected App/Manual' : prayerSource}): Fajr=${effectivePrayerTimings.Fajr}, Sunrise=${effectivePrayerTimings.Sunrise}, Dhuhr=${effectivePrayerTimings.Dhuhr}, Asr=${effectivePrayerTimings.Asr}, Maghrib=${effectivePrayerTimings.Maghrib}, Isha=${effectivePrayerTimings.Isha}. Next prayer: ${nextPrayerInfo.name} at ${nextPrayerInfo.time} (${nextPrayerInfo.remainingText}). Alarms: ${
          alarms.map((a) => `${a.time24h} (${a.label})`).join('; ') || 'none'
        }. Scheduled posts: ${
          scheduledPosts
            .map((p) => `${p.platform} Slot ${p.targetSlot || 1} "${p.title}" at ${p.scheduledTimeLocal}`)
            .join('; ') || 'none'
        }. YouTube channels: ${
          youtubeAuth.channels
            .filter((c) => c.connected)
            .map((c) => `Ch${c.slot}: ${c.channelTitle || 'Connected'}`)
            .join(', ') || 'none'
        }. Message Auto-Reply: ${busyMode ? `ON ("${busyReason}")` : 'OFF'}.`;

        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            message: textToSend,
            history: historyPayload,
            agentName: agentNameRef.current,
            language,
            voiceName: voiceReplyEnabled ? voicePersona : undefined,
            screenImageBase64: attachedFrame?.base64,
            screenMimeType: attachedFrame?.mimeType,
            currentTimeISO: formatLocalDateTimeInput(new Date()),
            contextSummary,
          }),
        });

        const data = await safeReadJsonResponse<{
          replyText?: string;
          toolCalls?: Array<{name: string; args: Record<string, unknown>}>;
          error?: string;
        }>(res);
        if (!res.ok) throw new Error(data.error || 'Unable to reach agent service.');

        const toolCalls = Array.isArray(data.toolCalls) ? data.toolCalls : [];
        const badges = applyToolCalls(toolCalls);
        const replyText = String(data.replyText || 'Done.');
        const videoTool = toolCalls.find((tc) => tc.name === 'generate_ai_video');
        const imageTool = !videoTool ? toolCalls.find((tc) => tc.name === 'generate_ai_image') : undefined;
        const modelMsgId = `m-${Date.now()}`;

        const mediaFormat: 'shorts' | 'video' | undefined = videoTool
          ? String(videoTool.args.format || '').toLowerCase() === 'shorts'
            ? 'shorts'
            : 'video'
          : undefined;
        const mediaPrompt = videoTool
          ? String(videoTool.args.prompt || textToSend)
          : imageTool
            ? String(imageTool.args.prompt || textToSend)
            : undefined;
        const mediaTitle = videoTool
          ? String(videoTool.args.title || (mediaFormat === 'shorts' ? 'AI Shorts Video' : 'AI Video'))
          : imageTool
            ? 'AI Generated Image'
            : undefined;

        setMessages((prev) => [
          ...prev,
          {
            id: modelMsgId,
            role: 'model',
            text: replyText,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            actionBadges: badges,
            source: 'gemini',
            mediaType: videoTool ? 'video' : imageTool ? 'image' : undefined,
            mediaFormat,
            mediaTitle,
            mediaPrompt,
            isGeneratingMedia: Boolean(videoTool || imageTool),
          },
        ]);

        if (voiceReplyEnabled) {
          spokenReplyToPlay = speakText(replyText, language, voicePersona);
        }

        if (videoTool) {
          const aspectRatio: '9:16' | '16:9' = mediaFormat === 'shorts' ? '9:16' : '16:9';
          const duration = String(videoTool.args.duration || '5s');
          const captionOverlay = String(videoTool.args.caption || '');

          setShortsDraft((prev) => ({
            ...prev,
            videoTitle: mediaTitle || prev.videoTitle,
            hookText: captionOverlay || mediaPrompt?.slice(0, 70) || prev.hookText,
            aspectRatio,
            targetPlatform: aspectRatio === '9:16' ? 'YouTube Shorts' : prev.targetPlatform,
          }));

          void (async () => {
            try {
              const vRes = await fetch('/api/media/generate-video', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                  prompt: mediaPrompt,
                  aspectRatio,
                  duration,
                }),
              });
              const vData = await safeReadJsonResponse<{
                record?: GeneratedMediaItem;
                error?: string;
                requiresPaidKey?: boolean;
              }>(vRes);

              if (!vRes.ok || !vData.record?.dataUrl) {
                const needPaid = Boolean(vData.requiresPaidKey || vRes.status === 402 || vRes.status === 403 || vRes.status === 429);
                const failMsg = needPaid
                  ? language === 'bn-BD'
                    ? `AI ${aspectRatio === '9:16' ? 'Shorts' : 'Video'} সরাসরি রেন্ডার করতে বিলিং-চালু (Paid) Gemini API Key প্রয়োজন। তবে আপনার "${mediaTitle}" প্রম্পট Studio-তে সেট করা হয়েছে—নিচের বাটনে চাপ দিয়ে ফ্রি Local Canvas Studio থেকে ভিডিও এক্সপোর্ট করতে পারবেন।`
                    : vData.error || 'Billing-enabled Gemini API key is required for AI video rendering.'
                  : vData.error || 'Video generation failed.';
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === modelMsgId
                      ? {
                          ...m,
                          isGeneratingMedia: false,
                          requiresPaidKey: needPaid,
                          text: `${m.text}\n\n${failMsg}`,
                        }
                      : m
                  )
                );
                return;
              }

              const created = vData.record;
              setMediaHistory((prev) => [created, ...prev]);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === modelMsgId
                    ? {
                        ...m,
                        isGeneratingMedia: false,
                        attachedVideo: created.dataUrl,
                        actionBadges: [...(m.actionBadges || []), `${aspectRatio} Ready`],
                      }
                    : m
                )
              );
              if (voiceReplyEnabled) {
                const doneLine =
                  language === 'bn-BD'
                    ? `আজিম ভাই, আপনার ${mediaFormat === 'shorts' ? 'শর্টস' : 'ভিডিও'} তৈরি হয়ে গেছে! এখন প্লে বা ডাউনলোড করতে পারেন।`
                    : `Azim Bhai, your ${mediaFormat === 'shorts' ? 'Shorts' : 'video'} is ready to play or download!`;
                void speakText(doneLine, language, voicePersona);
              }
            } catch (err) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === modelMsgId
                    ? {
                        ...m,
                        isGeneratingMedia: false,
                        text: `${m.text}\n\n${err instanceof Error ? err.message : 'Video generation error.'}`,
                      }
                    : m
                )
              );
            }
          })();
        } else if (imageTool) {
          const aspectRatio = String(imageTool.args.aspectRatio || '1:1');
          void (async () => {
            try {
              const iRes = await fetch('/api/media/generate-image', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({prompt: mediaPrompt, aspectRatio}),
              });
              const iData = await safeReadJsonResponse<{
                record?: GeneratedMediaItem;
                error?: string;
                requiresPaidKey?: boolean;
              }>(iRes);
              if (!iRes.ok || !iData.record?.dataUrl) {
                const needPaid = Boolean(iData.requiresPaidKey || iRes.status === 402 || iRes.status === 403 || iRes.status === 429);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === modelMsgId
                      ? {
                          ...m,
                          isGeneratingMedia: false,
                          requiresPaidKey: needPaid,
                          text: `${m.text}\n\n${iData.error || 'Image generation failed.'}`,
                        }
                      : m
                  )
                );
                return;
              }
              const created = iData.record;
              setMediaHistory((prev) => [created, ...prev]);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === modelMsgId
                    ? {
                        ...m,
                        isGeneratingMedia: false,
                        attachedImage: created.dataUrl,
                        actionBadges: [...(m.actionBadges || []), 'Image Ready'],
                      }
                    : m
                )
              );
            } catch (err) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === modelMsgId
                    ? {
                        ...m,
                        isGeneratingMedia: false,
                        text: `${m.text}\n\n${err instanceof Error ? err.message : 'Image generation error.'}`,
                      }
                    : m
                )
              );
            }
          })();
        }
      } catch (err) {
        const rawErr = err instanceof Error ? err.message : '';
        const looksTechnical =
          !rawErr || /unexpected token|syntaxerror|failed to fetch|networkerror|json/i.test(rawErr);
        const errorText = looksTechnical
          ? language === 'bn-BD'
            ? 'দুঃখিত ভাই, একটু সংযোগ সমস্যা হয়েছিল—অনুগ্রহ করে আরেকবার বলুন বা পাঠান!'
            : 'Sorry, there was a brief connection hiccup. Please try asking again!'
          : rawErr;
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'model',
            text: errorText,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
      } finally {
        setIsSending(false);
      }

      if (spokenReplyToPlay) {
        await spokenReplyToPlay;
      }
      resumeHandsFreeIfEligible();
    },
    [
      alarms,
      applyToolCalls,
      batteryLive.charging,
      batteryLive.levelPct,
      batteryLive.supported,
      busyMode,
      busyReason,
      inputValue,
      language,
      messages,
      nextPrayerInfo,
      prayerSettings.city,
      resumeHandsFreeIfEligible,
      scheduledPosts,
      screenPreview,
      voicePersona,
      voiceReplyEnabled,
      youtubeAuth.channels,
    ]
  );

  // Dual-Engine Voice Setup
  const speechCtor =
    typeof window !== 'undefined'
      ? (
          window as unknown as {
            SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
            webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
          }
        ).SpeechRecognition ||
        (
          window as unknown as {
            webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
          }
        ).webkitSpeechRecognition
      : undefined;

  const speechSupported = Boolean(speechCtor);
  const recorderSupported =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const voiceAvailable = speechSupported || recorderSupported;

  const [voiceEngine, setVoiceEngine] = useState<'speech' | 'recorder'>(() =>
    speechSupported ? 'speech' : 'recorder'
  );
  const voiceEngineRef = useRef<'speech' | 'recorder'>(voiceEngine);
  useEffect(() => {
    voiceEngineRef.current = voiceEngine;
  }, [voiceEngine]);

  const cleanupRecorderResources = useCallback(() => {
    if (silenceRafRef.current !== null) {
      window.cancelAnimationFrame(silenceRafRef.current);
      silenceRafRef.current = null;
    }
    if (maxRecordTimerRef.current !== null) {
      window.clearTimeout(maxRecordTimerRef.current);
      maxRecordTimerRef.current = null;
    }
    if (silenceAudioCtxRef.current) {
      silenceAudioCtxRef.current.close().catch(() => {});
      silenceAudioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  const clearSpeechBuffers = useCallback(() => {
    if (speechFlushTimerRef.current !== null) {
      window.clearTimeout(speechFlushTimerRef.current);
      speechFlushTimerRef.current = null;
    }
    speechBufferRef.current = '';
    speechInterimRef.current = '';
  }, []);

  const handleRecognizedTranscript = useCallback(
    (spokenRaw: string) => {
      const spoken = spokenRaw.trim();
      if (!spoken) return;

      const wakeWord = agentNameRef.current.toLowerCase();
      const spokenLower = spoken.toLowerCase();

      if (standbyRef.current) {
        if (
          spokenLower.includes(wakeWord) ||
          spokenLower.includes('agent') ||
          spokenLower.includes('এজেন্ট') ||
          spokenLower.includes('wake') ||
          spokenLower.includes('স্ক্রিন অন')
        ) {
          setDeviceState((prev) => ({...prev, screenStandby: false}));
          playWakeChime();
          setLiveTranscript('');
          const escapedWake = wakeWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const stripped = spoken.replace(new RegExp(escapedWake, 'ig'), '').trim();
          if (stripped.length > 2) {
            void sendMessage(stripped, true);
          } else {
            const wakeReply =
              language === 'bn-BD'
                ? 'জি, বলুন! কী অবস্থা?'
                : `Yes, I am ${agentNameRef.current}. How can I help?`;
            lastInputWasVoiceRef.current = true;
            if (voiceReplyEnabled) {
              void speakText(wakeReply, language, voicePersona).then(() =>
                resumeHandsFreeIfEligible()
              );
            } else {
              resumeHandsFreeIfEligible();
            }
          }
        }
        return;
      }

      setLiveTranscript('');
      void sendMessage(spoken, true);
    },
    [language, resumeHandsFreeIfEligible, sendMessage, voicePersona, voiceReplyEnabled]
  );

  const stopListening = useCallback(
    (discardRecorder = true) => {
      speechFatalErrorRef.current = true;
      clearSpeechBuffers();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;

      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelRecordingDiscardRef.current = discardRecorder;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          cleanupRecorderResources();
        }
      } else {
        cleanupRecorderResources();
      }

      setIsListening(false);
      setLiveTranscript('');
    },
    [cleanupRecorderResources, clearSpeechBuffers]
  );

  const startRecorderCapture = useCallback(async () => {
    if (!recorderSupported) {
      setVoiceError('এই ব্রাউজারে মাইক্রোফোন ভয়েস রেকর্ডিং সাপোর্ট করে না।');
      setIsListening(false);
      return;
    }

    stopSpeaking();
    cleanupRecorderResources();
    setVoiceError(null);
    cancelRecordingDiscardRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      mediaStreamRef.current = stream;
      setPermissions((prev) => ({...prev, microphone: 'granted'}));

      const candidateTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const mimeType =
        candidateTypes.find(
          (t) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t)
        ) || '';

      const recorder = mimeType
        ? new MediaRecorder(stream, {mimeType})
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const shouldDiscard = cancelRecordingDiscardRef.current;
        const heardAnySpeech = recorderHeardSpeechRef.current;
        const chunks = [...audioChunksRef.current];
        const recordedMime = recorder.mimeType || mimeType || 'audio/webm';
        cleanupRecorderResources();
        setIsListening(false);

        if (shouldDiscard || chunks.length === 0) return;

        if (!heardAnySpeech) {
          if (!autoResumedCaptureRef.current) {
            setVoiceError('কোনো কথা শোনা যায়নি—অনুগ্রহ করে মাইকের কাছে স্পষ্টভাবে বলুন।');
          }
          autoResumedCaptureRef.current = false;
          return;
        }
        autoResumedCaptureRef.current = false;

        const blob = new Blob(chunks, {type: recordedMime});
        if (blob.size < 600) return;

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: recordedMime,
              language,
            }),
          });
          const data = await safeReadJsonResponse<{transcript?: string; error?: string}>(res);
          if (!res.ok) throw new Error(data.error || 'Voice transcription failed.');
          const transcript = String(data.transcript || '').trim();
          if (transcript) {
            handleRecognizedTranscript(transcript);
          } else {
            setVoiceError('কোনো স্পষ্ট কথা শোনা যায়নি—অনুগ্রহ করে মাইকের কাছে স্পষ্টভাবে বলুন।');
          }
        } catch (err) {
          setVoiceError(
            err instanceof Error ? err.message : 'ভয়েস প্রসেস করতে সমস্যা হয়েছে।'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (AudioCtx) {
        try {
          const audioCtx = new AudioCtx();
          silenceAudioCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.fftSize);

          let heardSpeech = false;
          recorderHeardSpeechRef.current = false;
          let silenceStart: number | null = null;
          const startedAt = Date.now();

          const checkVolume = () => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') {
              return;
            }
            analyser.getByteTimeDomainData(dataArray);
            let sumSquares = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const norm = (dataArray[i] - 128) / 128;
              sumSquares += norm * norm;
            }
            const rms = Math.sqrt(sumSquares / dataArray.length);
            const nowMs = Date.now();

            if (rms > 0.012) {
              heardSpeech = true;
              recorderHeardSpeechRef.current = true;
              silenceStart = null;
            } else if (heardSpeech && nowMs - startedAt > 1200) {
              if (silenceStart === null) {
                silenceStart = nowMs;
              } else if (nowMs - silenceStart > 2000) {
                cancelRecordingDiscardRef.current = false;
                recorder.stop();
                return;
              }
            }
            silenceRafRef.current = window.requestAnimationFrame(checkVolume);
          };
          silenceRafRef.current = window.requestAnimationFrame(checkVolume);
        } catch {
          // AudioContext optional
        }
      }

      maxRecordTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          cancelRecordingDiscardRef.current = false;
          mediaRecorderRef.current.stop();
        }
      }, 45000);

      recorder.start(250);
      setIsListening(true);
    } catch (err) {
      cleanupRecorderResources();
      setIsListening(false);
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setPermissions((prev) => ({...prev, microphone: 'denied'}));
        setVoiceError('মাইক্রোফোন পারমিশন ব্লক করা আছে। অনুগ্রহ করে ব্রাউজারের Mic আইকন থেকে Allow দিন।');
      } else {
        setVoiceError('মাইক্রোফোন চালু করা যায়নি। আবার চেষ্টা করুন।');
      }
    }
  }, [cleanupRecorderResources, handleRecognizedTranscript, language, recorderSupported]);

  const startListening = useCallback(async () => {
    setVoiceError(null);
    if (!voiceAvailable) {
      setVoiceError('এই ব্রাউজারে মাইক্রোফোন সাপোর্ট নেই। অনুগ্রহ করে নিচে টাইপ করে কমান্ড দিন।');
      return;
    }
    if (voiceEngineRef.current === 'recorder' || !speechCtor) {
      setVoiceEngine('recorder');
      await startRecorderCapture();
      return;
    }

    stopSpeaking();
    if (permissions.microphone !== 'granted' && navigator.mediaDevices?.getUserMedia) {
      try {
        const probeStream = await navigator.mediaDevices.getUserMedia({audio: true});
        probeStream.getTracks().forEach((t) => t.stop());
        setPermissions((prev) => ({...prev, microphone: 'granted'}));
      } catch (err) {
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setPermissions((prev) => ({...prev, microphone: 'denied'}));
          setVoiceError('মাইক্রোফোন পারমিশন ব্লক করা আছে। অনুগ্রহ করে Mic Allow দিন।');
          setIsListening(false);
          return;
        }
      }
    }

    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }

    speechFatalErrorRef.current = false;
    clearSpeechBuffers();
    const rec = new speechCtor();
    rec.lang = language;
    rec.continuous = true;
    rec.interimResults = true;

    const flushSpeechBuffer = () => {
      const combined = `${speechBufferRef.current} ${speechInterimRef.current}`.trim();
      clearSpeechBuffers();
      if (!combined) return;
      speechFatalErrorRef.current = true;
      try {
        rec.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsListening(false);
      setLiveTranscript('');
      handleRecognizedTranscript(combined);
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalChunk += chunk + ' ';
        else interim += chunk;
      }
      if (finalChunk.trim()) {
        speechBufferRef.current = `${speechBufferRef.current} ${finalChunk}`.trim();
      }
      speechInterimRef.current = interim.trim();
      const preview = `${speechBufferRef.current} ${speechInterimRef.current}`.trim();
      if (preview) {
        setLiveTranscript(preview);
        if (speechFlushTimerRef.current !== null) {
          window.clearTimeout(speechFlushTimerRef.current);
        }
        speechFlushTimerRef.current = window.setTimeout(flushSpeechBuffer, 1850);
      }
    };

    rec.onerror = (ev: Event) => {
      const errCode = (ev as unknown as {error?: string}).error || '';
      if (
        errCode === 'network' ||
        errCode === 'service-not-allowed' ||
        errCode === 'language-not-supported'
      ) {
        speechFatalErrorRef.current = true;
        clearSpeechBuffers();
        recognitionRef.current = null;
        setVoiceEngine('recorder');
        void startRecorderCapture();
        return;
      }
      if (errCode === 'not-allowed') {
        speechFatalErrorRef.current = true;
        clearSpeechBuffers();
        setPermissions((prev) => ({...prev, microphone: 'denied'}));
        setVoiceError('মাইক্রোফোন পারমিশন ব্লক করা আছে।');
        setIsListening(false);
        return;
      }
      if (errCode === 'no-speech' && !continuousRef.current && !standbyRef.current) {
        setIsListening(false);
      }
    };

    rec.onend = () => {
      const pendingText = `${speechBufferRef.current} ${speechInterimRef.current}`.trim();
      if (!speechFatalErrorRef.current && pendingText) {
        flushSpeechBuffer();
        return;
      }
      if (
        !speechFatalErrorRef.current &&
        !userPausedVoiceRef.current &&
        (continuousRef.current || standbyRef.current)
      ) {
        window.setTimeout(() => {
          if (
            !speechFatalErrorRef.current &&
            !userPausedVoiceRef.current &&
            (continuousRef.current || standbyRef.current)
          ) {
            try {
              rec.start();
              setIsListening(true);
            } catch {
              setIsListening(false);
            }
          }
        }, 300);
      } else {
        setIsListening(false);
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
      setIsListening(true);
    } catch {
      if (recorderSupported) {
        setVoiceEngine('recorder');
        await startRecorderCapture();
      } else {
        setIsListening(false);
      }
    }
  }, [
    clearSpeechBuffers,
    handleRecognizedTranscript,
    language,
    permissions.microphone,
    recorderSupported,
    speechCtor,
    startRecorderCapture,
    voiceAvailable,
  ]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Check microphone permission state on mount (do NOT auto-start listening until user clicks or says "ভয়েস অন")
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    let cancelled = false;
    navigator.permissions
      .query({name: 'microphone' as PermissionName})
      .then((perm) => {
        if (cancelled) return;
        setPermissions((prev) => ({...prev, microphone: perm.state}));
        perm.onchange = () => {
          if (!cancelled) setPermissions((prev) => ({...prev, microphone: perm.state}));
        };
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleListening = useCallback(() => {
    unlockAudioContext();
    if (isListening) {
      if (voiceEngineRef.current === 'recorder' && mediaRecorderRef.current?.state === 'recording') {
        cancelRecordingDiscardRef.current = false;
        mediaRecorderRef.current.stop();
      } else {
        const pending = `${speechBufferRef.current} ${speechInterimRef.current}`.trim();
        if (pending) {
          clearSpeechBuffers();
          speechFatalErrorRef.current = true;
          try {
            recognitionRef.current?.stop();
          } catch {
            // ignore
          }
          recognitionRef.current = null;
          setIsListening(false);
          setLiveTranscript('');
          handleRecognizedTranscript(pending);
        } else {
          userPausedVoiceRef.current = true;
          stopListening(true);
        }
      }
    } else {
      userPausedVoiceRef.current = false;
      autoResumedCaptureRef.current = false;
      void startListening();
    }
  }, [clearSpeechBuffers, handleRecognizedTranscript, isListening, startListening, stopListening]);

  const cancelListening = useCallback(() => {
    userPausedVoiceRef.current = true;
    autoResumedCaptureRef.current = false;
    stopListening(true);
  }, [stopListening]);

  useEffect(() => {
    if (isListening && voiceEngineRef.current === 'speech') {
      stopListening(true);
      window.setTimeout(() => void startListening(), 120);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  useEffect(() => {
    return () => {
      clearSpeechBuffers();
      cleanupRecorderResources();
    };
  }, [cleanupRecorderResources, clearSpeechBuffers]);

  const requestMicrophonePermission = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      stream.getTracks().forEach((t) => t.stop());
      setPermissions((prev) => ({...prev, microphone: 'granted'}));
      setVoiceError(null);
    } catch {
      setPermissions((prev) => ({...prev, microphone: 'denied'}));
      setVoiceError('মাইক্রোফোন পারমিশন ব্লক করা আছে।');
    }
  };

  const requestNotificationsPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setPermissions((prev) => ({...prev, notifications: perm}));
  };

  const handleSnoozeAlarm = () => {
    if (!ringingAlarm) return;
    stopAlarmTone();
    const snoozeDate = new Date(Date.now() + 5 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const snoozeTime = `${pad(snoozeDate.getHours())}:${pad(snoozeDate.getMinutes())}`;
    setAlarms((prev) => [
      {
        id: `snooze-${Date.now()}`,
        time24h: snoozeTime,
        label: `Snoozed: ${ringingAlarm.label}`,
        enabled: true,
        repeatDaily: false,
        ringtonePreset: ringingAlarm.ringtonePreset,
        volume: ringingAlarm.volume,
        speakAnnouncement: ringingAlarm.speakAnnouncement,
      },
      ...prev,
    ]);
    setRingingAlarm(null);
  };

  const handleDismissAlarm = () => {
    stopAlarmTone();
    stopSpeaking();
    setRingingAlarm(null);
  };

  const handleSendShortsToScheduler = (
    draft: ShortsDraft,
    videoSourceNote: string,
    videoBlob?: Blob
  ) => {
    const platform = draft.targetPlatform.includes('Facebook') ? 'Facebook' : 'YouTube';
    const format = platform === 'Facebook' ? 'Reels' : 'Shorts';
    const defaultTime = formatLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000));
    const newId = `post-${Date.now()}`;
    if (videoBlob) videoFilesRef.current.set(newId, videoBlob);
    const newPost: ScheduledPost = {
      id: newId,
      platform,
      format,
      targetSlot: 1,
      title: draft.videoTitle || 'Edited Video Clip',
      caption: `${draft.description} ${draft.hashtags.join(' ')}`.trim(),
      videoSource: `Video Studio (${videoSourceNote})`,
      scheduledTimeLocal: defaultTime,
      status: 'scheduled',
      createdAt: new Date().toISOString(),
      hasLocalFile: Boolean(videoBlob),
    };
    setScheduledPosts((prev) => [newPost, ...prev]);
    void fetch('/api/queue', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(newPost),
    }).catch(() => {});
    setActiveTab('scheduler');
  };

  const uploadSingleFacebookSlot = async (
    slot: 1 | 2,
    file: Blob,
    title: string,
    description: string
  ) => {
    const meta = encodeURIComponent(JSON.stringify({title, description}));
    const resp = await fetch('/api/facebook/upload', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'video/mp4',
        'X-Facebook-Slot': String(slot),
        'X-Upload-Meta': meta,
      },
      body: file,
    });
    const data = (await resp.json().catch(() => ({}))) as {
      videoId?: string;
      watchUrl?: string;
      error?: string;
    };
    if (!resp.ok || !data.videoId) {
      throw new Error(data.error || `Facebook Page ${slot} upload failed.`);
    }
    return data as {videoId: string; watchUrl: string};
  };

  const handleUploadQueuedPostToYouTube = async (
    post: ScheduledPost,
    overrideFile?: Blob,
    privacyStatus: 'private' | 'unlisted' | 'public' = 'private'
  ) => {
    const fileToUpload = overrideFile ?? videoFilesRef.current.get(post.id);
    if (!fileToUpload) throw new Error('Please attach a video file first.');

    const slots: Array<1 | 2> =
      post.targetSlot === 'both' ? [1, 2] : [post.targetSlot === 2 ? 2 : 1];

    let lastRes: {videoId: string; watchUrl: string; publishAt: string | null} | null = null;
    for (const s of slots) {
      if (!youtubeAuth.channels.find((c) => c.slot === s)?.connected) continue;
      lastRes = await youtubeAuth.uploadVideo({
        file: fileToUpload,
        title: post.title,
        description: post.caption,
        scheduledTimeLocal: post.scheduledTimeLocal,
        privacyStatus,
        isShorts: post.format === 'Shorts',
        slot: s,
      });
    }
    if (!lastRes) throw new Error('Requested YouTube channel slot is not connected.');

    videoFilesRef.current.delete(post.id);
    setScheduledPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              status: 'published',
              youtubeVideoId: lastRes!.videoId,
              youtubeUrl: lastRes!.watchUrl,
              youtubePublishAt: lastRes!.publishAt,
              hasLocalFile: false,
            }
          : p
      )
    );
  };

  const handleUploadQueuedPostToFacebook = async (post: ScheduledPost, overrideFile?: Blob) => {
    const fileToUpload = overrideFile ?? videoFilesRef.current.get(post.id);
    if (!fileToUpload) throw new Error('Please attach a video file first.');

    const slots: Array<1 | 2> =
      post.targetSlot === 'both' ? [1, 2] : [post.targetSlot === 2 ? 2 : 1];

    let lastRes: {videoId: string; watchUrl: string} | null = null;
    for (const s of slots) {
      if (!facebookPages.find((pg) => pg.slot === s)?.connected) continue;
      lastRes = await uploadSingleFacebookSlot(s, fileToUpload, post.title, post.caption);
    }
    if (!lastRes) throw new Error('Requested Facebook Page slot is not connected.');

    videoFilesRef.current.delete(post.id);
    setScheduledPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              status: 'published',
              youtubeVideoId: lastRes!.videoId,
              youtubeUrl: lastRes!.watchUrl,
              hasLocalFile: false,
            }
          : p
      )
    );
  };

  const handleCreateAndUploadDirect = async (
    post: Omit<ScheduledPost, 'id' | 'createdAt' | 'status'>,
    file: Blob,
    privacyStatus: 'private' | 'unlisted' | 'public'
  ) => {
    const slots: Array<1 | 2> =
      post.targetSlot === 'both' ? [1, 2] : [post.targetSlot === 2 ? 2 : 1];

    if (post.platform === 'Facebook') {
      let lastRes: {videoId: string; watchUrl: string} | null = null;
      for (const s of slots) {
        if (!facebookPages.find((pg) => pg.slot === s)?.connected) continue;
        lastRes = await uploadSingleFacebookSlot(s, file, post.title, post.caption);
      }
      if (!lastRes) throw new Error('Connected Facebook Page slot required.');
      setScheduledPosts((prev) => [
        {
          ...post,
          id: `post-${Date.now()}`,
          status: 'published',
          createdAt: new Date().toISOString(),
          youtubeVideoId: lastRes!.videoId,
          youtubeUrl: lastRes!.watchUrl,
          hasLocalFile: false,
        },
        ...prev,
      ]);
      return;
    }

    let lastRes: {videoId: string; watchUrl: string; publishAt: string | null} | null = null;
    for (const s of slots) {
      if (!youtubeAuth.channels.find((c) => c.slot === s)?.connected) continue;
      lastRes = await youtubeAuth.uploadVideo({
        file,
        title: post.title,
        description: post.caption,
        scheduledTimeLocal: post.scheduledTimeLocal,
        privacyStatus,
        isShorts: post.format === 'Shorts',
        slot: s,
      });
    }
    if (!lastRes) throw new Error('Connected YouTube Channel slot required.');

    setScheduledPosts((prev) => [
      {
        ...post,
        id: `post-${Date.now()}`,
        status: 'published',
        createdAt: new Date().toISOString(),
        youtubeVideoId: lastRes!.videoId,
        youtubeUrl: lastRes!.watchUrl,
        youtubePublishAt: lastRes!.publishAt,
        hasLocalFile: false,
      },
      ...prev,
    ]);
  };

  const handleProcessIncomingMessage = async (input: {
    sender: string;
    phone?: string;
    sourceApp: IncomingMessageItem['sourceApp'];
    messageText: string;
    audioBase64?: string;
    audioMimeType?: string;
    audioDataUrl?: string;
    isVoiceMessage?: boolean;
  }) => {
    unlockAudioContext();
    setIsProcessingMessage(true);
    setMessageError(null);
    try {
      const res = await fetch('/api/messages/auto-reply', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          sender: input.sender,
          sourceApp: input.sourceApp,
          messageText: input.messageText,
          audioBase64: input.audioBase64,
          audioMimeType: input.audioMimeType,
          agentName,
          busyMode,
          busyReason,
        }),
      });
      const data = await safeReadJsonResponse<{
        detectedLanguage?: string;
        transcribedText?: string;
        messageText?: string;
        spokenSummaryBn?: string;
        replyToSender?: string;
        replyCount?: number;
        limitReached?: boolean;
        isVoiceMessage?: boolean;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'মেসেজটি প্রসেস করা যায়নি।');

      const resolvedText =
        data.transcribedText || data.messageText || input.messageText || '[ভয়েস মেসেজ]';

      const newItem: IncomingMessageItem = {
        id: `msg-${Date.now()}`,
        sender: input.sender,
        phone: input.phone,
        sourceApp: input.sourceApp,
        messageText: resolvedText,
        isVoiceMessage: Boolean(input.isVoiceMessage || data.isVoiceMessage),
        audioDataUrl: input.audioDataUrl,
        detectedLanguage: data.detectedLanguage || 'Auto',
        spokenSummaryBn:
          data.spokenSummaryBn || `${input.sender} লিখেছেন: ${resolvedText}`,
        replyToSender: data.replyToSender || '',
        receivedAt: new Date().toISOString(),
        readOut: true,
        replied: false,
        replyCount: data.replyCount ?? 1,
        limitReached: Boolean(data.limitReached),
      };
      setMessageInbox((prev) => [newItem, ...prev].slice(0, 30));
      await refreshMessageHistory();

      if (voiceReplyEnabled && newItem.spokenSummaryBn) {
        void speakText(newItem.spokenSummaryBn, language, voicePersona);
      }
    } catch (err) {
      setMessageError(err instanceof Error ? err.message : 'মেসেজ প্রসেস করতে সমস্যা হয়েছে।');
    } finally {
      setIsProcessingMessage(false);
    }
  };

  // Backup Export & Confirmed Restore
  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      appName: 'My AI Agent',
      agentName,
      voicePersona,
      routerMode,
      alarms,
      batterySettings,
      prayerSettings,
      contacts,
      scheduledPosts,
      memories,
      tasks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my-ai-agent-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const executeConfirmedAction = async () => {
    if (!confirmModal) return;
    if (confirmModal.kind === 'call') {
      const cleaned = confirmModal.phone.replace(/[^\d+]/g, '');
      window.location.href = `tel:${cleaned}`;
    } else if (confirmModal.kind === 'clear-history') {
      await fetch('/api/messages/history', {method: 'DELETE'}).catch(() => {});
      setAiReplyHistory([]);
    } else if (confirmModal.kind === 'restore-backup') {
      try {
        const parsed = JSON.parse(confirmModal.jsonText) as Record<string, unknown>;
        if (typeof parsed.agentName === 'string' && !/maya/i.test(parsed.agentName)) {
          setAgentName(parsed.agentName);
        }
        if (Array.isArray(parsed.alarms)) setAlarms(parsed.alarms as AlarmItem[]);
        if (parsed.batterySettings) {
          setBatterySettings(parsed.batterySettings as BatteryAlertSettings);
        }
        if (parsed.prayerSettings) {
          setPrayerSettings(parsed.prayerSettings as PrayerSettings);
        }
        if (Array.isArray(parsed.contacts)) setContacts(parsed.contacts as SavedContact[]);
        if (Array.isArray(parsed.scheduledPosts)) {
          setScheduledPosts(parsed.scheduledPosts as ScheduledPost[]);
        }
      } catch {
        // Invalid backup JSON
      }
    }
    setConfirmModal(null);
  };

  const navItems: Array<{id: AgentTab; label: string; mobileLabel: string; icon: React.ReactNode}> =
    [
      {id: 'agent', label: 'Agent', mobileLabel: 'Agent', icon: <Mic className="h-5 w-5" />},
      {id: 'alerts', label: 'Alerts & Prayer', mobileLabel: 'Alerts', icon: <Bell className="h-5 w-5" />},
      {
        id: 'messages',
        label: 'Messages',
        mobileLabel: 'Msgs',
        icon: <MessageSquareText className="h-5 w-5" />,
      },
      {id: 'studio', label: 'Video Studio', mobileLabel: 'Studio', icon: <Film className="h-5 w-5" />},
      {
        id: 'scheduler',
        label: 'Scheduler',
        mobileLabel: 'Queue',
        icon: <CalendarClock className="h-5 w-5" />,
      },
      {
        id: 'background',
        label: 'Background',
        mobileLabel: 'BG',
        icon: <SlidersHorizontal className="h-5 w-5" />,
      },
      {id: 'hub', label: 'Hub', mobileLabel: 'Hub', icon: <Layers className="h-5 w-5" />},
    ];

  const nextEnabledAlarm = alarms.find((a) => a.enabled) ?? null;

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      {/* Screen-Off Standby Overlay */}
      {deviceState.screenStandby && (
        <ScreenOffStandby
          agentName={agentName}
          isListening={isListening}
          lastTranscript={liveTranscript}
          voiceError={voiceError}
          nextAlarm={nextEnabledAlarm}
          onToggleListening={toggleListening}
          onWakeScreen={(spoken) => {
            setDeviceState((prev) => ({...prev, screenStandby: false}));
            playWakeChime();
            if (spoken) void sendMessage(spoken);
          }}
        />
      )}

      {/* Active Ringing Alarm Modal */}
      {ringingAlarm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white">
              <BellRing className="h-7 w-7" />
            </div>
            <p className="font-mono-tabular mt-4 text-4xl font-bold text-slate-900 dark:text-slate-100">
              {ringingAlarm.time24h}
            </p>
            <p className="mt-1 text-base font-medium text-slate-700 dark:text-slate-200">
              {ringingAlarm.label}
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={handleSnoozeAlarm}
                className="min-h-[46px] flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Snooze 5 min
              </button>
              <button
                type="button"
                onClick={handleDismissAlarm}
                className="min-h-[46px] flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal (Call / Clear History / Restore Backup) */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                {confirmModal.kind === 'call' ? (
                  <Phone className="h-5 w-5" />
                ) : (
                  <ShieldAlert className="h-5 w-5" />
                )}
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {confirmModal.kind === 'call' && `Call ${confirmModal.name}?`}
                {confirmModal.kind === 'clear-history' && 'Clear AI Reply History?'}
                {confirmModal.kind === 'restore-backup' && 'Restore Backup Settings?'}
              </h3>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {confirmModal.kind === 'call' &&
                `Confirm dialing ${confirmModal.phone} on your phone dialer. No call is placed without your tap.`}
              {confirmModal.kind === 'clear-history' &&
                'This permanently clears all saved AI auto-reply log entries from persistent storage.'}
              {confirmModal.kind === 'restore-backup' &&
                'This replaces your current alarms, prayer preferences, battery alerts, and contacts with the backup file.'}
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className="min-h-[42px] flex-1 rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-500"
              >
                {confirmModal.kind === 'call' ? 'Dial Now' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('agent')}
            className="text-left text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            {agentName}
          </button>

          <nav className="hidden items-center gap-5 md:flex">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`border-b-2 py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setDeviceState((prev) => ({...prev, screenStandby: true}));
                if (voiceAvailable && !isListening) void startListening();
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Screen Off</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 md:pb-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-balance text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              {activeTab === 'agent' && `${agentName} Chat & Voice Prompts`}
              {activeTab === 'alerts' && 'Smart Alarms, Prayer & Battery Alerts'}
              {activeTab === 'messages' && 'Message Assistant & Privacy History'}
              {activeTab === 'studio' && 'Creative Video & AI Media Studio'}
              {activeTab === 'scheduler' && 'Multi-Channel Upload Queue'}
              {activeTab === 'background' && 'Background Schedules, Auto-Msgs & Controls'}
              {activeTab === 'hub' && 'Hybrid Engine, Memory, Backup & Hub'}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {activeTab === 'agent' &&
                'কথাবার্তা, ভয়েস কমান্ড, স্ক্রিন ভিশন এবং প্রম্পট — শুধু চ্যাট ও অ্যাসিস্ট্যান্টের উত্তর'}
              {activeTab === 'alerts' &&
                'Repeat alarms, Dhaka Aladhan/Mosque 20-min prayer reminders, and spoken battery alerts'}
              {activeTab === 'messages' &&
                'Reads WhatsApp/Messenger/imo/SMS aloud, drafts auto-replies (max 5/sender), and stores AI replies only'}
              {activeTab === 'studio' &&
                'Multi-clip timeline, background music & voiceover mix, Bengali .SRT subtitles, and AI Image/Video Gen'}
              {activeTab === 'scheduler' &&
                'Schedule and upload directly to 2 YouTube channels & 2 Facebook Pages'}
              {activeTab === 'background' &&
                'ব্যাকগ্রাউন্ডে সেট করা অ্যালার্ম, নামাজ, AI অটো-মেসেজ, ভিডিও শিডিউল, টাস্ক ও Wi-Fi/ডিভাইস কন্ট্রোল'}
              {activeTab === 'hub' &&
                'Manage Hybrid AI modes, voice packs, personal memory, safe calling, JSON backup & setup wizard'}
            </p>
          </div>
        </div>

        {activeTab === 'agent' && (
          <AgentWorkspace
            agentName={agentName}
            messages={messages}
            inputValue={inputValue}
            onInputChange={setInputValue}
            onSendMessage={(txt) => void sendMessage(txt, false)}
            isSending={isSending}
            isListening={isListening}
            continuousVoice={continuousVoice}
            onToggleContinuousVoice={() => {
              setContinuousVoice((v) => {
                const next = !v;
                continuousRef.current = next;
                if (next) {
                  userPausedVoiceRef.current = false;
                } else {
                  userPausedVoiceRef.current = true;
                  stopListening(true);
                }
                return next;
              });
            }}
            onToggleListening={toggleListening}
            onCancelListening={cancelListening}
            voiceReplyEnabled={voiceReplyEnabled}
            onToggleVoiceReply={() => setVoiceReplyEnabled((v) => !v)}
            voicePersona={voicePersona}
            onChangeVoicePersona={setVoicePersona}
            routerMode={routerMode}
            onChangeRouterMode={setRouterMode}
            language={language}
            onChangeLanguage={setLanguage}
            voiceAvailable={voiceAvailable}
            voiceEngine={voiceEngine}
            isTranscribing={isTranscribing}
            voiceError={voiceError}
            onClearVoiceError={() => setVoiceError(null)}
            liveTranscript={liveTranscript}
            screenPreviewDataUrl={screenPreview?.dataUrl ?? null}
            onCaptureScreen={handleCaptureScreen}
            onUploadVisionImage={handleUploadVisionImage}
            onClearScreenPreview={() => setScreenPreview(null)}
            onOpenVideoInStudio={(videoDataUrl, title, format) => {
              setPendingStudioVideo({dataUrl: videoDataUrl, title, format});
              setActiveTab('studio');
            }}
            onOpenStudioTab={() => setActiveTab('studio')}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsPrayerPanel
            alarms={alarms}
            onAddAlarm={(alarm) =>
              setAlarms((prev) => [{...alarm, id: `alarm-${Date.now()}`}, ...prev])
            }
            onToggleAlarm={(id) =>
              setAlarms((prev) =>
                prev.map((a) => (a.id === id ? {...a, enabled: !a.enabled} : a))
              )
            }
            onDeleteAlarm={(id) => setAlarms((prev) => prev.filter((a) => a.id !== id))}
            onTestAlarm={triggerAlarmNow}
            batterySettings={batterySettings}
            onUpdateBatterySettings={setBatterySettings}
            batteryLive={batteryLive}
            onTestSpeak={(txt) => {
              unlockAudioContext();
              void speakText(txt, language, voicePersona);
            }}
            prayerSettings={prayerSettings}
            onUpdatePrayerSettings={setPrayerSettings}
            prayerTimings={effectivePrayerTimings}
            prayerSource={prayerSource}
            onRefreshPrayerTimes={() => void refreshPrayerTimes()}
            onDetectGpsPrayerTimes={handleDetectGpsPrayerTimes}
            onSyncPrayerAppSchedule={handleSyncPrayerAppSchedule}
            nextPrayerInfo={nextPrayerInfo}
          />
        )}

        {activeTab === 'messages' && (
          <MessagesPanel
            agentName={agentName}
            busyMode={busyMode}
            onToggleBusyMode={() => setBusyMode((b) => !b)}
            busyReason={busyReason}
            onChangeBusyReason={setBusyReason}
            inbox={messageInbox}
            aiHistory={aiReplyHistory}
            senderReplyCounts={senderReplyCounts}
            isProcessing={isProcessingMessage}
            errorMessage={messageError}
            onClearError={() => setMessageError(null)}
            onProcessMessage={handleProcessIncomingMessage}
            onSpeakText={(txt) => {
              unlockAudioContext();
              void speakText(txt, language, voicePersona);
            }}
            onUpdateReplyText={(id, replyText) =>
              setMessageInbox((prev) =>
                prev.map((m) => (m.id === id ? {...m, replyToSender: replyText} : m))
              )
            }
            onMarkReplied={(id) =>
              setMessageInbox((prev) =>
                prev.map((m) => (m.id === id ? {...m, replied: true} : m))
              )
            }
            onDeleteItem={(id) => setMessageInbox((prev) => prev.filter((m) => m.id !== id))}
            onResetSenderLimit={async (targetSender, targetApp) => {
              await fetch('/api/messages/reset-limit', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({sender: targetSender, sourceApp: targetApp}),
              }).catch(() => {});
              await refreshMessageHistory();
            }}
            onClearAiHistory={() => setConfirmModal({kind: 'clear-history'})}
          />
        )}

        {activeTab === 'studio' && (
          <ShortsStudio
            draft={shortsDraft}
            onUpdateDraft={setShortsDraft}
            onSendToScheduler={handleSendShortsToScheduler}
            mediaHistory={mediaHistory}
            onMediaCreated={(item) => setMediaHistory((prev) => [item, ...prev])}
            onDeleteMedia={async (id) => {
              await fetch(`/api/media/history/${id}`, {method: 'DELETE'}).catch(() => {});
              setMediaHistory((prev) => prev.filter((m) => m.id !== id));
            }}
            incomingVideoToLoad={pendingStudioVideo}
            onClearIncomingVideo={() => setPendingStudioVideo(null)}
          />
        )}

        {activeTab === 'scheduler' && (
          <SchedulerPanel
            posts={scheduledPosts}
            onAddPost={(post, attachedFile) => {
              const newId = `post-${Date.now()}`;
              if (attachedFile) videoFilesRef.current.set(newId, attachedFile);
              const created: ScheduledPost = {
                ...post,
                id: newId,
                status: 'scheduled',
                createdAt: new Date().toISOString(),
                hasLocalFile: Boolean(attachedFile),
              };
              setScheduledPosts((prev) => [created, ...prev]);
              void fetch('/api/queue', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(created),
              }).catch(() => {});
            }}
            onUpdateStatus={(id, status) => {
              setScheduledPosts((prev) => prev.map((p) => (p.id === id ? {...p, status} : p)));
              void fetch(`/api/queue/${id}`, {
                method: 'PATCH',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({status}),
              }).catch(() => {});
            }}
            onDeletePost={(id) => {
              videoFilesRef.current.delete(id);
              setScheduledPosts((prev) => prev.filter((p) => p.id !== id));
              void fetch(`/api/queue/${id}`, {method: 'DELETE'}).catch(() => {});
            }}
            youtubeAuth={{
              configured: youtubeAuth.configured,
              connected: youtubeAuth.connected,
              channels: youtubeAuth.channels,
              connectingSlot: youtubeAuth.connectingSlot,
              error: youtubeAuth.error,
              onConnect: (slot) => void youtubeAuth.connect(slot),
              onDisconnect: (slot) => void youtubeAuth.disconnect(slot),
              onClearError: youtubeAuth.clearError,
            }}
            facebookPages={facebookPages}
            onConnectFacebookPage={async (slot, pageId, accessToken) => {
              const res = await fetch('/api/facebook/pages', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({slot, pageId, accessToken}),
              });
              const data = (await res.json().catch(() => ({}))) as {error?: string};
              if (!res.ok) throw new Error(data.error || 'Facebook Page verification failed.');
              await refreshFacebookPages();
            }}
            onDisconnectFacebookPage={async (slot) => {
              await fetch(`/api/facebook/pages/${slot}`, {method: 'DELETE'}).catch(() => {});
              await refreshFacebookPages();
            }}
            wifiAfterUpload={deviceState.wifiAfterUpload}
            onToggleWifiAfterUpload={() => handleToggleDevice('wifiAfterUpload')}
            hasAttachedBlob={(postId) => videoFilesRef.current.has(postId)}
            onUploadQueuedPostToYouTube={handleUploadQueuedPostToYouTube}
            onUploadQueuedPostToFacebook={handleUploadQueuedPostToFacebook}
            onCreateAndUploadDirect={handleCreateAndUploadDirect}
          />
        )}

        {activeTab === 'background' && (
          <BackgroundPanel
            alarms={alarms}
            onToggleAlarm={(id) =>
              setAlarms((prev) =>
                prev.map((a) => (a.id === id ? {...a, enabled: !a.enabled} : a))
              )
            }
            prayerSettings={prayerSettings}
            nextPrayerInfo={nextPrayerInfo}
            onUpdatePrayerSettings={setPrayerSettings}
            scheduledPosts={scheduledPosts}
            busyMode={busyMode}
            onToggleBusyMode={() => setBusyMode((b) => !b)}
            busyReason={busyReason}
            onChangeBusyReason={setBusyReason}
            aiHistory={aiReplyHistory}
            tasks={tasks}
            onAddTask={async (title, dueLocal) => {
              const res = await fetch('/api/workspace/tasks', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({title, dueLocal}),
              });
              const data = (await res.json().catch(() => ({}))) as {item?: TaskItem};
              if (data.item) setTasks((prev) => [data.item!, ...prev]);
            }}
            onToggleTask={async (id, completed) => {
              setTasks((prev) => prev.map((t) => (t.id === id ? {...t, completed} : t)));
              await fetch(`/api/workspace/tasks/${id}`, {
                method: 'PATCH',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({completed}),
              }).catch(() => {});
            }}
            onDeleteTask={async (id) => {
              await fetch(`/api/workspace/tasks/${id}`, {method: 'DELETE'}).catch(() => {});
              setTasks((prev) => prev.filter((t) => t.id !== id));
            }}
            deviceState={deviceState}
            onToggleDevice={handleToggleDevice}
            onEnterScreenStandby={() => {
              setDeviceState((prev) => ({...prev, screenStandby: true}));
              if (voiceAvailable && !isListening) void startListening();
            }}
            batteryLive={batteryLive}
            pwaInstallable={pwa.isInstallable}
            pwaInstalled={pwa.isInstalled}
            pwaIsIOS={pwa.isIOS}
            onInstallPWA={() => void pwa.install()}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'hub' && (
          <HubPanel
            agentName={agentName}
            onRenameAgent={setAgentName}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            voicePersona={voicePersona}
            onChangeVoicePersona={setVoicePersona}
            onTestVoice={(persona) => {
              unlockAudioContext();
              const meta = VOICE_PERSONAS.find((p) => p.id === persona);
              const sample =
                language === 'bn-BD'
                  ? meta?.sampleBn || 'হ্যালো আজিম ভাই!'
                  : meta?.sampleEn || 'Hello Azim Bhai!';
              void speakText(sample, language, persona);
            }}
            routerMode={routerMode}
            onChangeRouterMode={setRouterMode}
            aiStatus={aiStatus}
            permissions={permissions}
            onRequestMicrophone={requestMicrophonePermission}
            onRequestNotifications={requestNotificationsPermission}
            onCaptureScreen={handleCaptureScreen}
            deviceState={deviceState}
            onToggleDevice={handleToggleDevice}
            pwaInstallable={pwa.isInstallable}
            pwaInstalled={pwa.isInstalled}
            pwaIsIOS={pwa.isIOS}
            onInstallPWA={() => void pwa.install()}
            memories={memories}
            onAddMemory={async (content, category) => {
              const res = await fetch('/api/workspace/memories', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({content, category}),
              });
              const data = (await res.json().catch(() => ({}))) as {item?: MemoryItem};
              if (data.item) setMemories((prev) => [data.item!, ...prev]);
            }}
            onDeleteMemory={async (id) => {
              await fetch(`/api/workspace/memories/${id}`, {method: 'DELETE'}).catch(() => {});
              setMemories((prev) => prev.filter((m) => m.id !== id));
            }}
            tasks={tasks}
            onAddTask={async (title, dueLocal) => {
              const res = await fetch('/api/workspace/tasks', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({title, dueLocal}),
              });
              const data = (await res.json().catch(() => ({}))) as {item?: TaskItem};
              if (data.item) setTasks((prev) => [data.item!, ...prev]);
            }}
            onToggleTask={async (id, completed) => {
              setTasks((prev) => prev.map((t) => (t.id === id ? {...t, completed} : t)));
              await fetch(`/api/workspace/tasks/${id}`, {
                method: 'PATCH',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({completed}),
              }).catch(() => {});
            }}
            onDeleteTask={async (id) => {
              await fetch(`/api/workspace/tasks/${id}`, {method: 'DELETE'}).catch(() => {});
              setTasks((prev) => prev.filter((t) => t.id !== id));
            }}
            contacts={contacts}
            onAddContact={(c) =>
              setContacts((prev) => [{...c, id: `c-${Date.now()}`}, ...prev])
            }
            onDeleteContact={(id) => setContacts((prev) => prev.filter((c) => c.id !== id))}
            onRequestCallContact={(c) =>
              setConfirmModal({kind: 'call', name: c.name, phone: c.phone})
            }
            onExportBackup={handleExportBackup}
            onRequestRestoreBackup={(jsonText) =>
              setConfirmModal({kind: 'restore-backup', jsonText})
            }
          />
        )}
      </main>

      {/* Floating Assistant Bubble */}
      <FloatingBubble
        visible={deviceState.floatingAssistant}
        agentName={agentName}
        isListening={isListening}
        onToggleListening={toggleListening}
        onQuickWakeGreeting={() => {
          setActiveTab('agent');
          void sendMessage('Hey Agent!', true);
        }}
        onOpenChatTab={() => setActiveTab('agent')}
        onCloseBubble={() => handleToggleDevice('floatingAssistant')}
      />

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden"
      >
        <div className="grid h-14 grid-cols-7 items-center">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Indicator */}
      {!isOnline && (
        <div className="fixed bottom-16 left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg md:bottom-4">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Offline Mode · Local commands, alarms &amp; Dhaka prayer alerts active</span>
        </div>
      )}
    </div>
  );
}
