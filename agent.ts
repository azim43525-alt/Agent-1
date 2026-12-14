export type AgentTab =
  | 'agent'
  | 'alerts'
  | 'messages'
  | 'studio'
  | 'scheduler'
  | 'background'
  | 'hub';

export type SupportedLanguage = 'bn-BD' | 'en-US' | 'hi-IN' | 'ar-SA' | 'es-ES';

export type VoicePersonaId = 'neela' | 'zayan' | 'venom';

export type HybridRouterMode = 'auto' | 'local' | 'cloud';

export interface AlarmItem {
  id: string;
  time24h: string; // HH:MM
  label: string;
  enabled: boolean;
  repeatDaily: boolean;
  repeatDays?: number[]; // 0=Sun..6=Sat
  ringtonePreset?: 'chime' | 'bell' | 'gentle' | 'custom';
  customRingtoneName?: string;
  customRingtoneDataUrl?: string;
  volume?: number; // 0..1
  speakAnnouncement?: boolean;
  lastTriggeredDate?: string; // YYYY-MM-DD
}

export interface BatteryAlertSettings {
  enabled: boolean;
  lowThresholdPercent: number;
  alertLow: boolean;
  alertChargingStart: boolean;
  alertChargingStop: boolean;
  alertFull: boolean;
  lowMessageBn: string;
  chargingStartMessageBn: string;
  chargingStopMessageBn: string;
  fullMessageBn: string;
}

export interface PrayerTimingsMap {
  Fajr: string;
  Sunrise: string;
  Dhuhr: string;
  Asr: string;
  Maghrib: string;
  Isha: string;
}

export type PrayerName = 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';

export interface PrayerSettings {
  enabled: boolean;
  city: string;
  country: string;
  method: number;
  announce20MinBefore: boolean;
  announceAtTime: boolean;
  useManualMosqueTimes: boolean;
  manualTimings: PrayerTimingsMap;
  enabledPrayers: Record<PrayerName, boolean>;
}

export interface ScheduledPost {
  id: string;
  platform: 'YouTube' | 'Facebook';
  format: 'Shorts' | 'Reels' | 'Standard';
  targetSlot: 1 | 2 | 'both';
  title: string;
  caption: string;
  videoSource: string;
  scheduledTimeLocal: string; // YYYY-MM-DDTHH:MM
  status: 'scheduled' | 'due' | 'published' | 'failed';
  createdAt: string;
  youtubeVideoId?: string;
  youtubeUrl?: string;
  youtubePublishAt?: string | null;
  wifiGuidanceNote?: string;
  hasLocalFile?: boolean;
}

export interface VideoSubtitleEntry {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface ShortsDraft {
  videoTitle: string;
  hookText: string;
  captionOverlay: string;
  description: string;
  hashtags: string[];
  targetPlatform: 'YouTube Shorts' | 'Facebook Reels';
  aspectRatio: '9:16' | '16:9' | '1:1';
  resolution: '720p' | '1080p';
  subtitleFont: 'Noto Sans Bengali' | 'Hind Siliguri';
  watermarkText: string;
  musicVolume: number;
  trimStartSec: number;
  trimEndSec: number;
  colorPreset: 'natural' | 'contrast' | 'warm';
  zoomFill: boolean;
  subtitles: VideoSubtitleEntry[];
}

export interface DeviceControlState {
  screenStandby: boolean;
  wakeLockActive: boolean;
  wifi: boolean;
  bluetooth: boolean;
  dnd: boolean;
  torch: boolean;
  wifiAfterUpload: boolean;
  floatingAssistant: boolean;
  backgroundKeepAlive: boolean;
}

export interface PermissionStatusMap {
  microphone: 'granted' | 'denied' | 'prompt' | 'unknown';
  notifications: NotificationPermission | 'unsupported';
  screenVision: 'ready' | 'active' | 'unsupported';
  wakeLock: 'active' | 'ready' | 'unsupported';
  batteryApi: 'active' | 'unsupported';
  contactsApi: 'ready' | 'unsupported';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  actionBadges?: string[];
  attachedImage?: string;
  attachedVideo?: string;
  mediaType?: 'image' | 'video';
  mediaFormat?: 'shorts' | 'video';
  mediaTitle?: string;
  mediaPrompt?: string;
  isGeneratingMedia?: boolean;
  requiresPaidKey?: boolean;
  source?: 'gemini' | 'on-device';
  engineNote?: string;
}

export interface IncomingMessageItem {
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
  replyCount?: number;
  limitReached?: boolean;
}

export interface AiReplyHistoryItem {
  id: string;
  sender: string;
  sourceApp: 'WhatsApp' | 'Messenger' | 'imo' | 'SMS' | 'Instagram' | 'Other';
  aiReplyText: string;
  detectedLanguage: string;
  timestamp: string;
  replyCount: number;
  status: 'sent' | 'ready' | 'limit-reached';
}

export interface MemoryItem {
  id: string;
  content: string;
  category: 'personal' | 'work' | 'reminder' | 'general';
  createdAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  dueLocal?: string;
  completed: boolean;
  createdAt: string;
}

export interface SavedContact {
  id: string;
  name: string;
  phone: string;
  relation?: string;
}

export interface YouTubeChannelSlotInfo {
  slot: 1 | 2;
  connected: boolean;
  channelId: string | null;
  channelTitle: string | null;
  channelThumb: string | null;
}

export interface FacebookPageSlotInfo {
  slot: 1 | 2;
  connected: boolean;
  pageId: string | null;
  pageName: string | null;
  connectedAt: string | null;
}

export interface GeneratedMediaItem {
  id: string;
  type: 'image' | 'video';
  prompt: string;
  aspectRatio: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
}
