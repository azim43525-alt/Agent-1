import React, {useEffect, useState} from 'react';
import {Bell, Mic, MicOff, Sun, Volume2} from 'lucide-react';
import {AlarmItem} from '../types/agent';

interface ScreenOffStandbyProps {
  agentName: string;
  isListening: boolean;
  lastTranscript: string;
  voiceError?: string | null;
  nextAlarm: AlarmItem | null;
  onWakeScreen: (spokenCommand?: string) => void;
  onToggleListening: () => void;
}

export const ScreenOffStandby: React.FC<ScreenOffStandbyProps> = ({
  agentName,
  isListening,
  lastTranscript,
  voiceError,
  nextAlarm,
  onWakeScreen,
  onToggleListening,
}) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const timeString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dateString = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#05070b] px-6 py-10 text-slate-100 select-none"
      role="dialog"
      aria-label="Screen-Off Standby Mode"
    >
      <div className="flex w-full max-w-md items-center justify-between text-xs text-slate-500">
        <span>Screen-Off Standby</span>
        <span>Wake word: {agentName}</span>
      </div>

      <div className="flex flex-col items-center text-center">
        <div className="font-mono-tabular text-7xl font-semibold tracking-tight text-slate-100 sm:text-8xl">
          {timeString}
        </div>
        <p className="mt-2 text-sm text-slate-400">{dateString}</p>

        {nextAlarm ? (
          <div className="mt-6 flex items-center gap-2 text-xs text-slate-400">
            <Bell className="h-3.5 w-3.5 text-blue-400" />
            <span className="font-mono-tabular text-slate-200">{nextAlarm.time24h}</span>
            <span aria-hidden="true">·</span>
            <span>{nextAlarm.label}</span>
          </div>
        ) : (
          <p className="mt-6 text-xs text-slate-500">No upcoming alarms scheduled</p>
        )}

        <div className="mt-10 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onToggleListening}
            className={`flex h-20 w-20 items-center justify-center rounded-full border transition-transform active:scale-95 ${
              isListening
                ? 'border-blue-500/70 bg-blue-600/20 text-blue-300 shadow-[0_0_40px_rgba(37,99,235,0.28)]'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
            aria-label={isListening ? 'Pause standby listening' : 'Enable standby listening'}
          >
            {isListening ? <Mic className="h-7 w-7" /> : <MicOff className="h-7 w-7" />}
          </button>

          <p className="max-w-xs text-xs text-slate-400">
            {isListening
              ? `Listening passively. Say "${agentName}" to wake the screen.`
              : 'Standby microphone paused. Tap the mic icon or wake manually.'}
          </p>

          {lastTranscript && (
            <p className="max-w-sm truncate text-xs text-blue-300/90">
              Heard: “{lastTranscript}”
            </p>
          )}
          {voiceError && (
            <p className="max-w-xs text-xs text-amber-300/90">
              {voiceError}
            </p>
          )}
        </div>
      </div>

      <div className="flex w-full max-w-md flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => onWakeScreen()}
          className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
        >
          <Sun className="h-4 w-4" />
          Wake Screen
        </button>
        <button
          type="button"
          onClick={() => onWakeScreen(`Hey ${agentName}, wake screen`)}
          className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-5 py-3 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
        >
          <Volume2 className="h-4 w-4 text-blue-400" />
          Test Wake Word
        </button>
      </div>
    </div>
  );
};
