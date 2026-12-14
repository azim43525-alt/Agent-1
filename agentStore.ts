import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'agent-store.json');

export interface AiReplyHistoryRecord {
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

export interface FacebookPageSlot {
  slot: 1 | 2;
  pageId: string;
  pageName: string;
  accessToken: string;
  connectedAt: string;
}

export interface GeneratedMediaRecord {
  id: string;
  type: 'image' | 'video';
  prompt: string;
  aspectRatio: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
}

export interface ServerUploadJob {
  id: string;
  platform: 'YouTube' | 'Facebook';
  format: 'Shorts' | 'Reels' | 'Standard';
  targetSlot: 1 | 2 | 'both';
  title: string;
  caption: string;
  videoSource: string;
  scheduledTimeLocal: string;
  status: 'scheduled' | 'due' | 'published' | 'failed';
  createdAt: string;
  remoteVideoId?: string;
  remoteUrl?: string;
  errorMessage?: string;
  wifiActionNote?: string;
}

export interface PersistedAgentStore {
  autoReplyRule: {
    enabled: boolean;
    platform: string;
    replyInstruction: string;
    agentName: string;
    creatorName: string;
    maxRepliesPerSender: number;
  };
  senderReplyCounts: Record<string, number>;
  aiReplyHistory: AiReplyHistoryRecord[];
  memories: MemoryItem[];
  tasks: TaskItem[];
  facebookPages: FacebookPageSlot[];
  uploadQueue: ServerUploadJob[];
  mediaHistory: GeneratedMediaRecord[];
}

const DEFAULT_STORE: PersistedAgentStore = {
  autoReplyRule: {
    enabled: true,
    platform: 'All',
    replyInstruction: 'এখন একটু ব্যস্ত আছেন',
    agentName: 'My AI Agent',
    creatorName: 'Azim Bhai',
    maxRepliesPerSender: 5,
  },
  senderReplyCounts: {},
  aiReplyHistory: [],
  memories: [],
  tasks: [],
  facebookPages: [],
  uploadQueue: [],
  mediaHistory: [],
};

let storeCache: PersistedAgentStore | null = null;

function ensureStoreLoaded(): PersistedAgentStore {
  if (storeCache) return storeCache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, {recursive: true});
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedAgentStore>;
      storeCache = {
        ...DEFAULT_STORE,
        ...parsed,
        autoReplyRule: {
          ...DEFAULT_STORE.autoReplyRule,
          ...(parsed.autoReplyRule ?? {}),
          creatorName: 'Azim Bhai',
          maxRepliesPerSender: 5,
        },
        senderReplyCounts: parsed.senderReplyCounts ?? {},
        aiReplyHistory: Array.isArray(parsed.aiReplyHistory) ? parsed.aiReplyHistory : [],
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        facebookPages: Array.isArray(parsed.facebookPages) ? parsed.facebookPages : [],
        uploadQueue: Array.isArray(parsed.uploadQueue) ? parsed.uploadQueue : [],
        mediaHistory: Array.isArray(parsed.mediaHistory) ? parsed.mediaHistory : [],
      };
      return storeCache;
    }
  } catch {
    // Fall back to defaults
  }
  storeCache = structuredClone(DEFAULT_STORE);
  return storeCache;
}

export function getStore(): PersistedAgentStore {
  return ensureStoreLoaded();
}

export function saveStore(): void {
  const current = ensureStoreLoaded();
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, {recursive: true});
    }
    // Keep mediaHistory bounded so JSON store remains fast
    if (current.mediaHistory.length > 16) {
      current.mediaHistory = current.mediaHistory.slice(0, 16);
    }
    if (current.aiReplyHistory.length > 200) {
      current.aiReplyHistory = current.aiReplyHistory.slice(0, 200);
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(current, null, 2), 'utf8');
  } catch {
    // Ignore disk write issues in read-only environments
  }
}

export function getSenderSessionKey(sender: string, sourceApp: string): string {
  return `${sourceApp.toLowerCase()}::${sender.trim().toLowerCase()}`;
}
