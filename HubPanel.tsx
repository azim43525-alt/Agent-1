import React, {useRef, useState} from 'react';
import {
  Bell,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  Eye,
  HardDriveDownload,
  Mic,
  Moon,
  Phone,
  Plus,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
} from 'lucide-react';
import {
  DeviceControlState,
  HybridRouterMode,
  MemoryItem,
  PermissionStatusMap,
  SavedContact,
  TaskItem,
  VoicePersonaId,
} from '../types/agent';
import {playAudioAssetUrl, VOICE_PERSONAS} from '../utils/audioAndDevice';

interface HubPanelProps {
  agentName: string;
  onRenameAgent: (name: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  voicePersona: VoicePersonaId;
  onChangeVoicePersona: (persona: VoicePersonaId) => void;
  onTestVoice: (persona: VoicePersonaId) => void;
  routerMode: HybridRouterMode;
  onChangeRouterMode: (mode: HybridRouterMode) => void;
  aiStatus: {geminiConfigured: boolean; primaryModel: string; ttsPersonas: string[]};
  permissions: PermissionStatusMap;
  onRequestMicrophone: () => void;
  onRequestNotifications: () => void;
  onCaptureScreen: () => void;
  deviceState: DeviceControlState;
  onToggleDevice: (key: keyof DeviceControlState) => void;
  pwaInstallable: boolean;
  pwaInstalled: boolean;
  pwaIsIOS: boolean;
  onInstallPWA: () => void;
  memories: MemoryItem[];
  onAddMemory: (content: string, category: MemoryItem['category']) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  tasks: TaskItem[];
  onAddTask: (title: string, dueLocal?: string) => Promise<void>;
  onToggleTask: (id: string, completed: boolean) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  contacts: SavedContact[];
  onAddContact: (c: Omit<SavedContact, 'id'>) => void;
  onDeleteContact: (id: string) => void;
  onRequestCallContact: (contact: {name: string; phone: string}) => void;
  onExportBackup: () => void;
  onRequestRestoreBackup: (jsonText: string) => void;
}

export const HubPanel: React.FC<HubPanelProps> = ({
  agentName,
  onRenameAgent,
  darkMode,
  onToggleDarkMode,
  voicePersona,
  onChangeVoicePersona,
  onTestVoice,
  routerMode,
  onChangeRouterMode,
  aiStatus,
  permissions,
  onRequestMicrophone,
  onRequestNotifications,
  onCaptureScreen,
  deviceState,
  onToggleDevice,
  pwaInstallable,
  pwaInstalled,
  pwaIsIOS,
  onInstallPWA,
  memories,
  onAddMemory,
  onDeleteMemory,
  tasks,
  onAddTask,
  onDeleteTask,
  onToggleTask,
  contacts,
  onAddContact,
  onDeleteContact,
  onRequestCallContact,
  onExportBackup,
  onRequestRestoreBackup,
}) => {
  const [subTab, setSubTab] = useState<'engine' | 'memory' | 'contacts' | 'backup' | 'wizard'>(
    'engine'
  );
  const [nameInput, setNameInput] = useState(agentName);
  const [savedNameOk, setSavedNameOk] = useState(false);

  // Memory & Task inputs
  const [memInput, setMemInput] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryItem['category']>('personal');
  const [taskInput, setTaskInput] = useState('');
  const [taskDue, setTaskDue] = useState('');

  // Contact inputs
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRelation, setContactRelation] = useState('');
  const [contactNote, setContactNote] = useState<string | null>(null);

  const backupFileRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    if (/maya/i.test(trimmed)) return;
    onRenameAgent(trimmed);
    setSavedNameOk(true);
    window.setTimeout(() => setSavedNameOk(false), 2000);
  };

  const handlePickDeviceContacts = async () => {
    setContactNote(null);
    const nav = navigator as Navigator & {
      contacts?: {
        select: (
          props: string[],
          opts?: {multiple?: boolean}
        ) => Promise<Array<{name?: string[]; tel?: string[]}>>;
      };
    };
    if (!nav.contacts?.select) {
      setContactNote(
        'এই ব্রাউজারে Contact Picker API সাপোর্ট নেই (Android Chrome-এ সরাসরি কাজ করে)। নিচ থেকে ম্যানুয়ালি কন্টাক্ট যোগ করতে পারেন।'
      );
      return;
    }
    try {
      const picked = await nav.contacts.select(['name', 'tel'], {multiple: true});
      picked.forEach((p) => {
        const name = p.name?.[0]?.trim();
        const phone = p.tel?.[0]?.trim();
        if (name && phone) {
          onAddContact({name, phone});
        }
      });
    } catch {
      setContactNote('Contact selection cancelled.');
    }
  };

  const handleRestoreFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      onRequestRestoreBackup(String(reader.result || ''));
      setBackupNotice('Backup file loaded — confirm restore in dialog.');
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            {id: 'engine', label: 'AI Engine & Voices', icon: <Cpu className="h-3.5 w-3.5" />},
            {id: 'memory', label: 'Memory & Tasks', icon: <Brain className="h-3.5 w-3.5" />},
            {id: 'contacts', label: 'Contacts & Call', icon: <Phone className="h-3.5 w-3.5" />},
            {id: 'backup', label: 'Backup & Restore', icon: <HardDriveDownload className="h-3.5 w-3.5" />},
            {id: 'wizard', label: 'Setup Wizard', icon: <Shield className="h-3.5 w-3.5" />},
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Sub-Tab 1: AI Engine & Voice Personas */}
      {subTab === 'engine' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Hybrid AI Router (Local + Gemini Cloud)
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Server Gemini Engine:{' '}
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {aiStatus.geminiConfigured
                    ? `Connected (${aiStatus.primaryModel})`
                    : 'Not configured on server'}
                </span>
              </p>
            </div>

            <div className="space-y-2">
              {(
                [
                  {
                    id: 'auto' as const,
                    title: 'Automatic Hybrid Router (Recommended)',
                    desc: 'Simple time, battery, prayer & device actions run locally on-device; complex chat, coding, translation & vision route to Gemini.',
                  },
                  {
                    id: 'local' as const,
                    title: 'Local On-Device Mode',
                    desc: 'Private offline zero-latency intents for quick phone controls, battery, prayer & math.',
                  },
                  {
                    id: 'cloud' as const,
                    title: 'Gemini Cloud Reasoning',
                    desc: 'Full conversational Gemini routing for nuanced Bengali/English reasoning and tool calls.',
                  },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeRouterMode(m.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    routerMode === m.id
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/50'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {m.title}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {m.desc}
                  </p>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Android Native GGUF Model Manager (8 GB RAM · Dimensity 810)
              </p>
              <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
                ইনক্লুডেড Native Android APK-তে{' '}
                <span className="font-mono-tabular">Qwen3 4B Q4_K_M</span> (~2.6 GB) এবং ফলব্যাক{' '}
                <span className="font-mono-tabular">Qwen2.5 3B Instruct Q4_K_M</span> (~2.0 GB)
                ডাউনলোড, মেমরি/কনটেক্সট সেটিং ও GPU/CPU অ্যাক্সেলারেশন যুক্ত করা আছে—ইউজারের
                অনুমতি ছাড়া কোনো বড় ফাইল ডাউনলোড হয় না।
              </p>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Three Distinct Voice Personas (Neela · Zayan · Venom)
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Neela (স্বাভাবিক তরুণী কণ্ঠ), Zayan (স্বাভাবিক পুরুষ কণ্ঠ) ও Venom (Symbiote ডিপ গ্র্যাভেলি ভয়েস) — প্রতিটি উত্তর একটানা ন্যাচারাল Gemini ভয়েসে আসে, মাঝপথে রোবটিক হয়ে যায় না।
              </p>
            </div>

            <div className="space-y-3">
              {VOICE_PERSONAS.map((persona) => {
                const selected = voicePersona === persona.id;
                return (
                  <div
                    key={persona.id}
                    className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 ${
                      selected
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/25'
                        : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {persona.name}
                        </p>
                        <span className="text-slate-400">·</span>
                        <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                          {persona.badge}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-[11px] text-slate-500">{persona.languages}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {persona.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {persona.referenceAudioUrl && (
                        <button
                          type="button"
                          onClick={() => void playAudioAssetUrl(persona.referenceAudioUrl!)}
                          className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:border-slate-700"
                        >
                          <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                          Original Sound
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onTestVoice(persona.id)}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-blue-600" />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeVoicePersona(persona.id)}
                        className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                          selected
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        }`}
                      >
                        {selected ? 'Active' : 'Select'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Sub-Tab 2: Memory & Tasks */}
      {subTab === 'memory' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Personal Smart Memory ({memories.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Saved facts &amp; notes that {agentName} remembers for Azim Bhai across restarts.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!memInput.trim()) return;
                void onAddMemory(memInput.trim(), memCategory).then(() => setMemInput(''));
              }}
              className="mt-4 flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={memInput}
                onChange={(e) => setMemInput(e.target.value)}
                placeholder="যেমন: আমার সকালের কফি চিনি ছাড়া পছন্দ..."
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={memCategory}
                onChange={(e) => setMemCategory(e.target.value as MemoryItem['category'])}
                className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="personal">Personal</option>
                <option value="work">Work</option>
                <option value="reminder">Reminder</option>
                <option value="general">General</option>
              </select>
              <button
                type="submit"
                className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Save
              </button>
            </form>

            <ul className="mt-4 space-y-2">
              {memories.map((m) => (
                <li
                  key={m.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div>
                    <span className="font-semibold uppercase text-blue-600 dark:text-blue-400">
                      {m.category}
                    </span>
                    <p className="mt-0.5 text-sm text-slate-800 dark:text-slate-200">{m.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteMemory(m.id)}
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Daily Tasks &amp; Reminders ({tasks.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Add tasks manually or ask {agentName} by voice.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!taskInput.trim()) return;
                void onAddTask(taskInput.trim(), taskDue || undefined).then(() => {
                  setTaskInput('');
                  setTaskDue('');
                });
              }}
              className="mt-4 flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={taskInput}
                onChange={(e) => setTaskInput(e.target.value)}
                placeholder="নতুন কাজ লিখুন..."
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="datetime-local"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                className="font-mono-tabular min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>

            <ul className="mt-4 space-y-2">
              {tasks.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <button
                    type="button"
                    onClick={() => void onToggleTask(t.id, !t.completed)}
                    className="flex flex-1 items-center gap-2.5 text-left"
                  >
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        t.completed ? 'text-emerald-600' : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                    <span
                      className={`text-sm ${
                        t.completed
                          ? 'text-slate-400 line-through'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {t.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteTask(t.id)}
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* Sub-Tab 3: Contacts & Safe Calling */}
      {subTab === 'contacts' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Add &amp; Import Contacts
              </h2>
              <button
                type="button"
                onClick={() => void handlePickDeviceContacts()}
                className="flex min-h-[36px] items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Pick From Phone
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Every outgoing call always asks for your explicit confirmation first.
            </p>
            {contactNote && (
              <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                {contactNote}
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!contactName.trim() || !contactPhone.trim()) return;
                onAddContact({
                  name: contactName.trim(),
                  phone: contactPhone.trim(),
                  relation: contactRelation.trim() || undefined,
                });
                setContactName('');
                setContactPhone('');
                setContactRelation('');
              }}
              className="mt-4 space-y-3"
            >
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Contact Name (e.g. আম্মু / Rahim)"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+8801..."
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={contactRelation}
                onChange={(e) => setContactRelation(e.target.value)}
                placeholder="Relation / Note (optional)"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Save Contact
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Quick Call Directory ({contacts.length})
            </h2>
            {contacts.length === 0 ? (
              <div className="py-12 text-center">
                <Phone className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm text-slate-500">No contacts saved yet.</p>
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {contacts.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {c.name}
                        {c.relation && (
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            · {c.relation}
                          </span>
                        )}
                      </p>
                      <p className="font-mono-tabular text-xs text-slate-500">{c.phone}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRequestCallContact({name: c.name, phone: c.phone})}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        Call (Confirm First)
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteContact(c.id)}
                        className="p-2 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Sub-Tab 4: Backup & Restore */}
      {subTab === 'backup' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Full Local JSON Backup &amp; Restore
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Export all Alarms, Prayer Timings, Battery Voice Alert Settings, Contacts, Memories,
              Tasks, Voice Persona &amp; Scheduled Queue to one encrypted-ready JSON file, or restore anytime.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onExportBackup}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Download className="h-4 w-4" />
                Export Backup (.json)
              </button>

              <button
                type="button"
                onClick={() => backupFileRef.current?.click()}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Upload className="h-4 w-4" />
                Restore from Backup (.json)
              </button>
              <input
                ref={backupFileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleRestoreFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            {backupNotice && (
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">{backupNotice}</p>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Google Drive &amp; Android SMS Backup Limitations
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              1. <strong>Google Drive Backup</strong>: ওয়েব ব্রাউজারে দ্রুত লোকাল JSON এক্সপোর্ট ও
              ইমপোর্ট সরাসরি কাজ করে; Android Kotlin APK-তে Google Sign-In ও Drive{' '}
              <span className="font-mono-tabular">appDataFolder</span> মডিউল যুক্ত করা হয়েছে (OAuth Client ID সেটআপ সাপেক্ষে)।
            </p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              2. <strong>SMS &amp; WhatsApp History Privacy</strong>: Android Google Play নীতিমালায় ডিফল্ট
              এসএমএস হ্যান্ডলার ছাড়া সরাসরি <span className="font-mono-tabular">READ_SMS</span> ব্যাকআপ অনুমোদিত নয়, আর প্রাইভেসি অনুযায়ী আমাদের অ্যাপে ব্যক্তিগত ইনকামিং মেসেজ সংরক্ষণ করা হয় না—শুধু অ্যালার্ম, সেটিংস ও AI-এর নিজস্ব উত্তর ব্যাকআপ হয়।
            </p>
          </section>
        </div>
      )}

      {/* Sub-Tab 5: First-Launch Setup Wizard & Access */}
      {subTab === 'wizard' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                App Identity &amp; Floating Bubble
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Official App Identity: <strong>MY AGENT · My AI Agent</strong> (Created for Azim Bhai)
              </p>

              <form onSubmit={handleSaveName} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="My AI Agent"
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Save Wake Name
                </button>
              </form>
              {savedNameOk && (
                <p className="mt-1.5 text-xs text-emerald-600">Updated to “{agentName}”</p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {darkMode ? 'Light Mode' : 'Dark Mode'}
              </button>

              <button
                type="button"
                onClick={() => onToggleDevice('floatingAssistant')}
                className={`flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
                  deviceState.floatingAssistant
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                Floating Bubble: {deviceState.floatingAssistant ? 'ON' : 'OFF'}
              </button>

              {!pwaInstalled && pwaInstallable && (
                <button
                  type="button"
                  onClick={onInstallPWA}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                >
                  <Download className="h-4 w-4" />
                  Install PWA
                </button>
              )}
            </div>
            {!pwaInstalled && pwaIsIOS && (
              <p className="text-xs text-slate-500">
                iPhone/iPad Safari: Share &gt; Add to Home Screen.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Permission Setup Wizard
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Step-by-step check for Microphone, Notifications, Screen Vision, Wake Lock, Battery &amp; Contacts.
            </p>

            <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <Mic className="h-4 w-4 text-blue-600" />
                  <div>
                    <p className="text-sm font-medium">1. Microphone &amp; Continuous Voice</p>
                    <p className="text-xs text-slate-500">Status: {permissions.microphone}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRequestMicrophone}
                  className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-slate-700"
                >
                  Allow Mic
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <Bell className="h-4 w-4 text-blue-600" />
                  <div>
                    <p className="text-sm font-medium">2. Alarm, Prayer &amp; Message Alerts</p>
                    <p className="text-xs text-slate-500">Status: {permissions.notifications}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRequestNotifications}
                  className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-slate-700"
                >
                  Allow Notifications
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <Eye className="h-4 w-4 text-blue-600" />
                  <div>
                    <p className="text-sm font-medium">3. Screen Vision Frame Capture</p>
                    <p className="text-xs text-slate-500">Status: {permissions.screenVision}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCaptureScreen}
                  className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-slate-700"
                >
                  Share Frame
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <Smartphone className="h-4 w-4 text-blue-600" />
                  <div>
                    <p className="text-sm font-medium">4. Screen Wake Lock &amp; Battery API</p>
                    <p className="text-xs text-slate-500">
                      Wake Lock: {deviceState.wakeLockActive ? 'Active' : permissions.wakeLock} ·
                      Battery API: {permissions.batteryApi} · Contacts API: {permissions.contactsApi}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleDevice('wakeLockActive')}
                  className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-slate-700"
                >
                  Toggle Wake Lock
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <Volume2 className="h-4 w-4 text-blue-600" />
                  <div>
                    <p className="text-sm font-medium">5. Background Voice &amp; Home-Screen Keep-Alive</p>
                    <p className="text-xs text-slate-500">
                      Status: {deviceState.backgroundKeepAlive ? 'Active (MediaSession + SW)' : 'Paused'} · হোম বাটনে মিনিমাইজ করলেও ভয়েস ও অ্যালার্ট সচল রাখে
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleDevice('backgroundKeepAlive')}
                  className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold ${
                    deviceState.backgroundKeepAlive
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {deviceState.backgroundKeepAlive ? 'Keep-Alive: ON' : 'Keep-Alive: OFF'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
