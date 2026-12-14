import React, {useState} from 'react';
import {
  AlarmClock,
  BatteryCharging,
  BellOff,
  Bluetooth,
  CalendarClock,
  CheckCircle2,
  Compass,
  Download,
  Film,
  Flashlight,
  Layers,
  MessageSquareText,
  Moon,
  Plus,
  Radio,
  Smartphone,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  AgentTab,
  AiReplyHistoryItem,
  AlarmItem,
  DeviceControlState,
  PrayerName,
  PrayerSettings,
  ScheduledPost,
  TaskItem,
} from '../types/agent';

interface BackgroundPanelProps {
  alarms: AlarmItem[];
  onToggleAlarm: (id: string) => void;
  prayerSettings: PrayerSettings;
  nextPrayerInfo: {name: PrayerName; time: string; remainingText: string} | null;
  onUpdatePrayerSettings: (next: PrayerSettings) => void;
  scheduledPosts: ScheduledPost[];
  busyMode: boolean;
  onToggleBusyMode: () => void;
  busyReason: string;
  onChangeBusyReason: (val: string) => void;
  aiHistory: AiReplyHistoryItem[];
  tasks: TaskItem[];
  onAddTask: (title: string, dueLocal?: string) => Promise<void>;
  onToggleTask: (id: string, completed: boolean) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  deviceState: DeviceControlState;
  onToggleDevice: (key: keyof DeviceControlState) => void;
  onEnterScreenStandby: () => void;
  batteryLive: {supported: boolean; levelPct: number | null; charging: boolean | null};
  pwaInstallable: boolean;
  pwaInstalled: boolean;
  pwaIsIOS: boolean;
  onInstallPWA: () => void;
  onNavigateTab: (tab: AgentTab) => void;
}

export const BackgroundPanel: React.FC<BackgroundPanelProps> = ({
  alarms,
  onToggleAlarm,
  prayerSettings,
  nextPrayerInfo,
  onUpdatePrayerSettings,
  scheduledPosts,
  busyMode,
  onToggleBusyMode,
  busyReason,
  onChangeBusyReason,
  aiHistory,
  tasks,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  deviceState,
  onToggleDevice,
  onEnterScreenStandby,
  batteryLive,
  pwaInstallable,
  pwaInstalled,
  pwaIsIOS,
  onInstallPWA,
  onNavigateTab,
}) => {
  const [subTab, setSubTab] = useState<'schedules' | 'automations' | 'device'>('schedules');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');

  const activeAlarms = alarms.filter((a) => a.enabled);
  const queuedVideos = scheduledPosts.filter((p) => p.status !== 'published');

  return (
    <div className="space-y-6">
      {/* Segmented sub-navigation so each category stays cleanly separated */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {(
          [
            {
              id: 'schedules',
              label: `Background Schedules (${activeAlarms.length + queuedVideos.length})`,
            },
            {
              id: 'automations',
              label: `AI Auto-Msgs & Tasks (${aiHistory.length + tasks.length})`,
            },
            {id: 'device', label: 'Device, Wi-Fi & Power'},
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === tab.id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* --- SUBTAB 1: SCHEDULED TIMINGS & VIDEOS --- */}
      {subTab === 'schedules' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Active Timings: Alarms + Prayer */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <AlarmClock className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Scheduled Alarms &amp; Prayer Alerts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('alerts')}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Manage All
              </button>
            </div>

            {/* Prayer Background Guard Row */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-start gap-3">
                <Compass className="mt-0.5 h-5 w-5 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {nextPrayerInfo
                      ? `Next: ${nextPrayerInfo.name} (${nextPrayerInfo.time})`
                      : 'Prayer Auto-Alerts'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {nextPrayerInfo ? `${nextPrayerInfo.remainingText} · ` : ''}
                    20m waqt-ending voice alerts {prayerSettings.announce20MinBefore ? 'ON' : 'OFF'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePrayerSettings({...prayerSettings, enabled: !prayerSettings.enabled})
                }
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold ${
                  prayerSettings.enabled
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {prayerSettings.enabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Alarm List */}
            {alarms.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                কোনো অ্যালার্ম সেট করা নেই। Alerts ট্যাব বা ভয়েস দিয়ে অ্যালার্ম যোগ করুন।
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {alarms.map((alarm) => (
                  <li key={alarm.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-mono-tabular text-lg font-bold text-slate-900 dark:text-slate-100">
                        {alarm.time24h}{' '}
                        <span className="font-sans text-xs font-medium text-slate-600 dark:text-slate-300">
                          · {alarm.label}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {alarm.repeatDaily ? 'Daily background schedule' : 'One-time'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleAlarm(alarm.id)}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                        alarm.enabled
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {alarm.enabled ? 'Active' : 'Off'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Scheduled Videos & Upload Queue */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Film className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Scheduled Videos ({scheduledPosts.length})
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateTab('studio')}
                  className="text-xs font-medium text-slate-600 hover:underline dark:text-slate-300"
                >
                  Open Studio
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('scheduler')}
                  className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Open Queue
                </button>
              </div>
            </div>

            {scheduledPosts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <CalendarClock className="h-7 w-7 text-slate-400" />
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  কোনো ভিডিও শিডিউল করা নেই। Studio বা Queue থেকে ভিডিও শিডিউল করলে এখানে দেখাবে।
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {scheduledPosts.slice(0, 8).map((post) => (
                  <li key={post.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {post.title}
                      </p>
                      <p className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                        {post.platform} (Slot {post.targetSlot || 1}) · {post.format} ·{' '}
                        {post.scheduledTimeLocal.replace('T', ' ')}
                      </p>
                    </div>
                    <span
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold uppercase ${
                        post.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : post.status === 'due'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                      }`}
                    >
                      {post.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* --- SUBTAB 2: AI AUTO-MESSAGES & TASKS --- */}
      {subTab === 'automations' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* AI Message Auto-Reply Rule & History */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Background AI Message Auto-Reply
                </h2>
              </div>
              <button
                type="button"
                onClick={onToggleBusyMode}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold ${
                  busyMode
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {busyMode ? 'Auto-Reply: ON' : 'Auto-Reply: OFF'}
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                কেউ মেসেজ দিলে AI কী উত্তর পাঠাবে (Rule)
              </label>
              <input
                type="text"
                value={busyReason}
                onChange={(e) => onChangeBusyReason(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                AI-এর পাঠানো সাম্প্রতিক মেসেজ ({aiHistory.length})
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('messages')}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Open Full Messages
              </button>
            </div>

            {aiHistory.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                ব্যাকগ্রাউন্ডে AI এখনো কোনো মেসেজের উত্তর পাঠায়নি।
              </p>
            ) : (
              <ul className="max-h-60 space-y-2 overflow-y-auto">
                {aiHistory.slice(0, 6).map((h) => (
                  <li
                    key={h.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                      <span>
                        {h.sender} · {h.sourceApp}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-blue-600 dark:text-blue-400">
                        Reply #{h.replyCount}/5
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{h.aiReplyText}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Scheduled Background Tasks & Reminders */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Scheduled Tasks &amp; Reminders ({tasks.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('hub')}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Open Memory Hub
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!taskTitle.trim()) return;
                void onAddTask(taskTitle.trim(), taskDue || undefined).then(() => {
                  setTaskTitle('');
                  setTaskDue('');
                });
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="নতুন কোনো শিডিউল বা রিমাইন্ডার লিখুন..."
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
                className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Set
              </button>
            </form>

            {tasks.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                এখনো কোনো টাস্ক সেট করা নেই।
              </p>
            ) : (
              <ul className="space-y-2">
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
                      <div>
                        <p
                          className={`text-sm ${
                            t.completed
                              ? 'text-slate-400 line-through'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {t.title}
                        </p>
                        {t.dueLocal && (
                          <p className="font-mono-tabular text-[11px] text-slate-500">
                            {t.dueLocal.replace('T', ' ')}
                          </p>
                        )}
                      </div>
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
            )}
          </section>
        </div>
      )}

      {/* --- SUBTAB 3: SEPARATE DEVICE, WI-FI, BACKGROUND POWER & PWA CONTROLS --- */}
      {subTab === 'device' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Device, Wi-Fi &amp; Background System Controls
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                ওয়াইফাই, ব্লুটুথ, ডিসপ্লে, ব্যাকগ্রাউন্ড ভয়েস এবং ডিভাইস কন্ট্রোল সব এখানে আলাদাভাবে সাজানো আছে।
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    key: 'backgroundKeepAlive' as const,
                    label: 'Background Voice Keep-Alive',
                    desc: 'হোম বাটনে বের হলেও ভয়েস ও নামাজ/চার্জিং অ্যালার্ট চালু রাখে',
                    icon: <Radio className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
                  },
                  {
                    key: 'wifi' as const,
                    label: 'Wi-Fi Link',
                    desc: 'অটো-সিঙ্ক ও আপলোডের জন্য Wi-Fi স্ট্যাটাস',
                    icon: <Wifi className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
                  },
                  {
                    key: 'bluetooth' as const,
                    label: 'Bluetooth Audio Link',
                    desc: 'নেকব্যান্ড/ইয়ারবাডস হ্যান্ডস-ফ্রি ভয়েস রাউটিং',
                    icon: <Bluetooth className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
                  },
                  {
                    key: 'dnd' as const,
                    label: 'Do Not Disturb (DND)',
                    desc: 'কাজের সময় অপ্রয়োজনীয় পপআপ নীরব রাখে',
                    icon: <BellOff className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
                  },
                  {
                    key: 'wakeLockActive' as const,
                    label: 'Keep Screen On',
                    desc: 'ভয়েস বা রেন্ডারিংয়ের সময় স্ক্রিন চালু রাখে',
                    icon: <Smartphone className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
                  },
                  {
                    key: 'torch' as const,
                    label: 'Flashlight Toggle',
                    desc: 'ডিভাইস টর্চ কন্ট্রোল (APK নেটিভ সাপোর্ট)',
                    icon: <Flashlight className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
                  },
                  {
                    key: 'floatingAssistant' as const,
                    label: 'Floating Assistant Bubble',
                    desc: 'স্ক্রিনে ভাসমান কুইক এজেন্ট বাবল',
                    icon: <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
                  },
                  {
                    key: 'wifiAfterUpload' as const,
                    label: 'Wi-Fi Alert After Upload',
                    desc: 'ভিডিও আপলোড শেষে Wi-Fi চেক রিমাইন্ডার',
                    icon: <Wifi className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
                  },
                ]
              ).map((item) => {
                const active = deviceState[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onToggleDevice(item.key)}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500/60 dark:bg-blue-950/30'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5">{item.icon}</div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.label}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono-tabular shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {active ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Live Power &amp; Home Screen App
            </h2>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-3">
                <BatteryCharging className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="font-mono-tabular text-xl font-bold text-slate-900 dark:text-slate-100">
                    {batteryLive.levelPct !== null ? `${batteryLive.levelPct}%` : 'N/A'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {batteryLive.supported
                      ? batteryLive.charging
                        ? 'Charger Connected · Charging'
                        : 'On Battery Power'
                      : 'Battery API ready on Android Chrome / APK'}
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onEnterScreenStandby}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Moon className="h-4 w-4 text-blue-600" />
              Enter Screen-Off Voice Standby
            </button>

            {!pwaInstalled && pwaInstallable && (
              <button
                type="button"
                onClick={onInstallPWA}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                <Download className="h-4 w-4" />
                Add to Home Screen (PWA)
              </button>
            )}

            {!pwaInstalled && pwaIsIOS && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                iPhone/iPad: Share &gt; Add to Home Screen
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
