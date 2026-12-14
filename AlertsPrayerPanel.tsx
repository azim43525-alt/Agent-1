import React, {useState} from 'react';
import {
  BatteryCharging,
  Bell,
  BellRing,
  Clock,
  Compass,
  Link2,
  MapPin,
  Music,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  AlarmItem,
  BatteryAlertSettings,
  PrayerName,
  PrayerSettings,
  PrayerTimingsMap,
} from '../types/agent';

interface AlertsPrayerPanelProps {
  alarms: AlarmItem[];
  onAddAlarm: (alarm: Omit<AlarmItem, 'id'>) => void;
  onToggleAlarm: (id: string) => void;
  onDeleteAlarm: (id: string) => void;
  onTestAlarm: (alarm: AlarmItem) => void;
  batterySettings: BatteryAlertSettings;
  onUpdateBatterySettings: (next: BatteryAlertSettings) => void;
  batteryLive: {supported: boolean; levelPct: number | null; charging: boolean | null};
  onTestSpeak: (text: string) => void;
  prayerSettings: PrayerSettings;
  onUpdatePrayerSettings: (next: PrayerSettings) => void;
  prayerTimings: PrayerTimingsMap;
  prayerSource: string;
  onRefreshPrayerTimes: () => void;
  onDetectGpsPrayerTimes: () => Promise<string>;
  onSyncPrayerAppSchedule: (rawText: string) => Partial<PrayerTimingsMap>;
  nextPrayerInfo: {name: PrayerName; time: string; remainingText: string} | null;
}

const WEEK_DAYS = [
  {idx: 0, label: 'Sun'},
  {idx: 1, label: 'Mon'},
  {idx: 2, label: 'Tue'},
  {idx: 3, label: 'Wed'},
  {idx: 4, label: 'Thu'},
  {idx: 5, label: 'Fri'},
  {idx: 6, label: 'Sat'},
];

const PRAYER_LABELS: Array<{key: PrayerName; labelEn: string; labelBn: string}> = [
  {key: 'Fajr', labelEn: 'Fajr', labelBn: 'ফজর'},
  {key: 'Dhuhr', labelEn: 'Dhuhr', labelBn: 'যোহর'},
  {key: 'Asr', labelEn: 'Asr', labelBn: 'আসর'},
  {key: 'Maghrib', labelEn: 'Maghrib', labelBn: 'মাগরিব'},
  {key: 'Isha', labelEn: 'Isha', labelBn: 'এশা'},
];

export const AlertsPrayerPanel: React.FC<AlertsPrayerPanelProps> = ({
  alarms,
  onAddAlarm,
  onToggleAlarm,
  onDeleteAlarm,
  onTestAlarm,
  batterySettings,
  onUpdateBatterySettings,
  batteryLive,
  onTestSpeak,
  prayerSettings,
  onUpdatePrayerSettings,
  prayerTimings,
  prayerSource,
  onRefreshPrayerTimes,
  onDetectGpsPrayerTimes,
  onSyncPrayerAppSchedule,
  nextPrayerInfo,
}) => {
  const [subTab, setSubTab] = useState<'alarms' | 'prayer' | 'battery'>('alarms');
  const [prayerAppPaste, setPrayerAppPaste] = useState('');
  const [prayerSyncMsg, setPrayerSyncMsg] = useState<string | null>(null);
  const [isDetectingGps, setIsDetectingGps] = useState(false);

  // Alarm form state
  const [time24h, setTime24h] = useState('06:30');
  const [label, setLabel] = useState('সকালের ঘুম ভাঙার অ্যালার্ম');
  const [repeatDays, setRepeatDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [ringtonePreset, setRingtonePreset] =
    useState<AlarmItem['ringtonePreset']>('chime');
  const [customRingtoneName, setCustomRingtoneName] = useState<string>('');
  const [customRingtoneDataUrl, setCustomRingtoneDataUrl] = useState<string>('');
  const [volume, setVolume] = useState<number>(0.85);
  const [speakAnnouncement, setSpeakAnnouncement] = useState<boolean>(true);

  const handleGpsSync = async () => {
    setPrayerSyncMsg(null);
    setIsDetectingGps(true);
    try {
      const msg = await onDetectGpsPrayerTimes();
      setPrayerSyncMsg(msg);
    } catch (err) {
      setPrayerSyncMsg(
        err instanceof Error ? err.message : 'GPS লোকেশন পাওয়া যায়নি। শহরের নাম দিয়ে Refresh করুন।'
      );
    } finally {
      setIsDetectingGps(false);
    }
  };

  const handleApplyAppSchedule = (text: string) => {
    setPrayerSyncMsg(null);
    try {
      const parsed = onSyncPrayerAppSchedule(text);
      const count = Object.keys(parsed).length;
      setPrayerSyncMsg(
        `আপনার নামাজের অ্যাপের ${count}টি ওয়াক্ত সিঙ্ক হয়েছে (${Object.entries(parsed)
          .map(([k, v]) => `${k} ${v}`)
          .join(', ')})।`
      );
      setPrayerAppPaste('');
    } catch (err) {
      setPrayerSyncMsg(err instanceof Error ? err.message : 'সময়গুলো পড়া যায়নি।');
    }
  };

  const toggleDay = (dayIdx: number) => {
    setRepeatDays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort()
    );
  };

  const handleRingtoneFile = (file: File) => {
    if (file.size > 3 * 1024 * 1024) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCustomRingtoneDataUrl(String(reader.result || ''));
      setCustomRingtoneName(file.name);
      setRingtonePreset('custom');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitAlarm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!time24h) return;
    onAddAlarm({
      time24h,
      label: label.trim() || 'My AI Agent Alarm',
      enabled: true,
      repeatDaily: repeatDays.length === 7,
      repeatDays: [...repeatDays],
      ringtonePreset,
      customRingtoneName: customRingtoneName || undefined,
      customRingtoneDataUrl: customRingtoneDataUrl || undefined,
      volume,
      speakAnnouncement,
    });
    setLabel('সকালের ঘুম ভাঙার অ্যালার্ম');
  };

  const activeTimings = prayerSettings.useManualMosqueTimes
    ? prayerSettings.manualTimings
    : prayerTimings;

  return (
    <div className="space-y-6">
      {/* Sub-navigation segmented bar */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {(
          [
            {id: 'alarms', label: 'Smart Alarms'},
            {id: 'prayer', label: 'Prayer Reminders (Dhaka)'},
            {id: 'battery', label: 'Battery Voice Alerts'},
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

      {/* --- TAB 1: ALARMS --- */}
      {subTab === 'alarms' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Add Smart Alarm
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Choose repeat days, custom ringtone from device storage, volume, and voice announcement.
            </p>

            <form onSubmit={handleSubmitAlarm} className="mt-5 flex flex-col gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Wake-Up Time
                </label>
                <input
                  type="time"
                  value={time24h}
                  onChange={(e) => setTime24h(e.target.value)}
                  className="font-mono-tabular min-h-[48px] w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xl font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Label &amp; Voice Announcement
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. ফজর ও সকালের কাজ"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Repeat Days
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEK_DAYS.map((d) => {
                    const active = repeatDays.includes(d.idx);
                    return (
                      <button
                        key={d.idx}
                        type="button"
                        onClick={() => toggleDay(d.idx)}
                        className={`min-h-[36px] min-w-[44px] rounded-lg border px-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Ringtone
                  </label>
                  <select
                    value={ringtonePreset}
                    onChange={(e) =>
                      setRingtonePreset(e.target.value as AlarmItem['ringtonePreset'])
                    }
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="chime">Crisp Digital Chime</option>
                    <option value="bell">Classic Wake Bell</option>
                    <option value="gentle">Gentle Harmonic</option>
                    {customRingtoneDataUrl && (
                      <option value="custom">Custom: {customRingtoneName}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Volume (<span className="font-mono-tabular">{Math.round(volume * 100)}%</span>)
                  </label>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="mt-2.5 w-full accent-blue-600"
                  />
                </div>
              </div>

              <label className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                <span className="flex items-center gap-2 truncate">
                  <Music className="h-4 w-4 text-blue-600" />
                  {customRingtoneName || 'Pick Ringtone Audio from Phone (MP3/WAV/M4A)'}
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleRingtoneFile(f);
                    e.target.value = '';
                  }}
                />
              </label>

              <label className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200">
                <span>Speak greeting using active AI voice persona</span>
                <input
                  type="checkbox"
                  checked={speakAnnouncement}
                  onChange={(e) => setSpeakAnnouncement(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <button
                type="submit"
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
              >
                <Plus className="h-4 w-4" />
                Save Alarm
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Scheduled Alarms
              </h2>
              <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                {alarms.filter((a) => a.enabled).length} active · {alarms.length} total
              </span>
            </div>

            {alarms.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <Bell className="h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                  No alarms yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Create one on the left or tell My AI Agent “সকাল ৬:৩০টায় অ্যালার্ম দাও”.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {alarms.map((alarm) => {
                  const daysSummary =
                    alarm.repeatDays && alarm.repeatDays.length > 0 && alarm.repeatDays.length < 7
                      ? alarm.repeatDays.map((d) => WEEK_DAYS[d]?.label).join(', ')
                      : alarm.repeatDaily
                        ? 'Every day'
                        : 'One-time';
                  return (
                    <li
                      key={alarm.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-4"
                    >
                      <div>
                        <div className="flex items-baseline gap-3">
                          <span
                            className={`font-mono-tabular text-3xl font-bold ${
                              alarm.enabled
                                ? 'text-slate-900 dark:text-slate-100'
                                : 'text-slate-400 dark:text-slate-600'
                            }`}
                          >
                            {alarm.time24h}
                          </span>
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                            {alarm.label}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {daysSummary} · {alarm.customRingtoneName || alarm.ringtonePreset || 'chime'} ·{' '}
                          {alarm.enabled ? 'Armed' : 'Paused'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onTestAlarm(alarm)}
                          className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Volume2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                          Test
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleAlarm(alarm.id)}
                          className={`flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                            alarm.enabled
                              ? 'bg-blue-600 text-white hover:bg-blue-500'
                              : 'border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          <BellRing className="h-3.5 w-3.5" />
                          {alarm.enabled ? 'On' : 'Off'}
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteAlarm(alarm.id)}
                          aria-label={`Delete alarm ${alarm.time24h}`}
                          className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* --- TAB 2: SMART PRAYER REMINDER SYSTEM --- */}
      {subTab === 'prayer' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Prayer Voice Alerts
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Default: Dhaka, Bangladesh · Offline cached fallback ready
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePrayerSettings({
                    ...prayerSettings,
                    enabled: !prayerSettings.enabled,
                  })
                }
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold ${
                  prayerSettings.enabled
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {prayerSettings.enabled ? 'Alerts: ON' : 'Alerts: OFF'}
              </button>
            </div>

            {nextPrayerInfo && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <p className="text-xs text-slate-500 dark:text-slate-400">Next Upcoming Prayer</p>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-xl font-bold text-slate-900 dark:text-slate-100">
                    {nextPrayerInfo.name}
                  </span>
                  <span className="font-mono-tabular text-xl font-bold text-blue-600 dark:text-blue-400">
                    {nextPrayerInfo.time}
                  </span>
                </div>
                <p className="font-mono-tabular mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {nextPrayerInfo.remainingText}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  City
                </label>
                <input
                  type="text"
                  value={prayerSettings.city}
                  onChange={(e) =>
                    onUpdatePrayerSettings({...prayerSettings, city: e.target.value})
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Country
                </label>
                <input
                  type="text"
                  value={prayerSettings.country}
                  onChange={(e) =>
                    onUpdatePrayerSettings({...prayerSettings, country: e.target.value})
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleGpsSync()}
                disabled={isDetectingGps}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
              >
                <MapPin className="h-3.5 w-3.5" />
                {isDetectingGps ? 'GPS...' : 'Auto GPS Sync'}
              </button>
              <button
                type="button"
                onClick={onRefreshPrayerTimes}
                className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh City
              </button>
              <button
                type="button"
                onClick={() =>
                  onTestSpeak(
                    'ভাই, আসরের নামাজের সময় শেষ হয়ে মাগরিব শুরু হতে আর মাত্র ২০ মিনিট বাকি! আসরের নামাজ বাকি থাকলে এখনি আদায় করে নিন।'
                  )
                }
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Test 20m Alert
              </button>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs text-slate-700 dark:text-slate-200">
                <span>Announce 20 minutes before waqt ends / starts</span>
                <input
                  type="checkbox"
                  checked={prayerSettings.announce20MinBefore}
                  onChange={(e) =>
                    onUpdatePrayerSettings({
                      ...prayerSettings,
                      announce20MinBefore: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs text-slate-700 dark:text-slate-200">
                <span>Announce exact prayer start time automatically</span>
                <input
                  type="checkbox"
                  checked={prayerSettings.announceAtTime}
                  onChange={(e) =>
                    onUpdatePrayerSettings({
                      ...prayerSettings,
                      announceAtTime: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs text-slate-700 dark:text-slate-200">
                <span>Use Connected App / Manual Mosque Timetable</span>
                <input
                  type="checkbox"
                  checked={prayerSettings.useManualMosqueTimes}
                  onChange={(e) =>
                    onUpdatePrayerSettings({
                      ...prayerSettings,
                      useManualMosqueTimes: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
            </div>

            {/* Connect / Sync External Prayer App Timetable */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/70">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Link2 className="h-3.5 w-3.5 text-blue-600" />
                  Connect Prayer App Schedule
                </span>
                <label className="flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400">
                  <Upload className="h-3 w-3" />
                  Import .txt/.csv
                  <input
                    type="file"
                    accept=".txt,.csv,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => handleApplyAppSchedule(String(reader.result || ''));
                      reader.readAsText(file);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              <textarea
                rows={3}
                value={prayerAppPaste}
                onChange={(e) => setPrayerAppPaste(e.target.value)}
                placeholder={'Muslim Pro / Athan / Habibur অ্যাপ থেকে সময় কপি করে দিন:\nFajr 05:12 AM\nDhuhr 11:53 AM\nAsr 03:38 PM\nMaghrib 05:14 PM\nIsha 06:34 PM'}
                className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => handleApplyAppSchedule(prayerAppPaste)}
                disabled={!prayerAppPaste.trim()}
                className="min-h-[36px] w-full rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
              >
                Sync Pasted Prayer App Times
              </button>
              {prayerSyncMsg && (
                <p className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                  {prayerSyncMsg}
                </p>
              )}
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                ওয়েবে হানাফি Aladhan + GPS বা আপনার অ্যাপের টাইমটেবিল সরাসরি সিঙ্ক হয়; আর Android Native APK ভার্সনে Notification Access দিলে Muslim Pro/Athan অ্যাপের আযান নোটিফিকেশনও সরাসরি পড়ে শোনায়।
              </p>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Active source: {prayerSettings.useManualMosqueTimes ? 'Connected Prayer App / Manual Override' : prayerSource}.
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Compass className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Daily Waqt Schedule ({prayerSettings.city})
                </h2>
              </div>
              <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                Sunrise {activeTimings.Sunrise}
              </span>
            </div>

            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {PRAYER_LABELS.map((p) => {
                const enabled = prayerSettings.enabledPrayers[p.key];
                const timeVal = activeTimings[p.key];
                return (
                  <li
                    key={p.key}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {p.labelEn} · {p.labelBn}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {enabled ? '20m & start voice reminder active' : 'Muted'}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      {prayerSettings.useManualMosqueTimes ? (
                        <input
                          type="time"
                          value={prayerSettings.manualTimings[p.key]}
                          onChange={(e) =>
                            onUpdatePrayerSettings({
                              ...prayerSettings,
                              manualTimings: {
                                ...prayerSettings.manualTimings,
                                [p.key]: e.target.value,
                              },
                            })
                          }
                          className="font-mono-tabular min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      ) : (
                        <span className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-slate-100">
                          {timeVal}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePrayerSettings({
                            ...prayerSettings,
                            enabledPrayers: {
                              ...prayerSettings.enabledPrayers,
                              [p.key]: !enabled,
                            },
                          })
                        }
                        className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold ${
                          enabled
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      {/* --- TAB 3: SMART BATTERY VOICE ALERT SYSTEM --- */}
      {subTab === 'battery' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Smart Battery Monitor
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Speaks automatic Bengali alerts on charging events &amp; battery thresholds
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateBatterySettings({
                    ...batterySettings,
                    enabled: !batterySettings.enabled,
                  })
                }
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold ${
                  batterySettings.enabled
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {batterySettings.enabled ? 'Monitor: ON' : 'Monitor: OFF'}
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <BatteryCharging className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                  <div>
                    <p className="font-mono-tabular text-3xl font-bold text-slate-900 dark:text-slate-100">
                      {batteryLive.levelPct !== null ? `${batteryLive.levelPct}%` : 'Unavailable'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {batteryLive.supported
                        ? batteryLive.charging
                          ? 'Charger Connected · Charging'
                          : 'On Battery Power'
                        : 'Web Battery Status API blocked by this browser (supported on Chrome Android & Native Android APK)'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Low Battery Threshold (<span className="font-mono-tabular">{batterySettings.lowThresholdPercent}%</span>)
              </label>
              <input
                type="range"
                min={10}
                max={35}
                step={5}
                value={batterySettings.lowThresholdPercent}
                onChange={(e) =>
                  onUpdateBatterySettings({
                    ...batterySettings,
                    lowThresholdPercent: Number(e.target.value),
                  })
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {(
                [
                  {key: 'alertLow', label: 'Speak warning when battery reaches low threshold'},
                  {key: 'alertChargingStart', label: 'Speak confirmation when charger is plugged in'},
                  {key: 'alertChargingStop', label: 'Speak notice when charger is unplugged'},
                  {key: 'alertFull', label: 'Speak alert when battery reaches 100%'},
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex min-h-[38px] cursor-pointer items-center justify-between text-xs text-slate-700 dark:text-slate-200"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={batterySettings[item.key]}
                    onChange={(e) =>
                      onUpdateBatterySettings({
                        ...batterySettings,
                        [item.key]: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Custom Bengali Voice Lines
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Anti-repeat protected</span>
            </div>

            {(
              [
                {key: 'lowMessageBn', title: 'Low Battery Alert (20%)'},
                {key: 'chargingStartMessageBn', title: 'Charger Connected Alert'},
                {key: 'chargingStopMessageBn', title: 'Charger Disconnected Alert'},
                {key: 'fullMessageBn', title: 'Battery 100% Full Alert'},
              ] as const
            ).map((field) => (
              <div key={field.key} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {field.title}
                  </label>
                  <button
                    type="button"
                    onClick={() => onTestSpeak(batterySettings[field.key])}
                    className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Test Speak
                  </button>
                </div>
                <input
                  type="text"
                  value={batterySettings[field.key]}
                  onChange={(e) =>
                    onUpdateBatterySettings({
                      ...batterySettings,
                      [field.key]: e.target.value,
                    })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
};
