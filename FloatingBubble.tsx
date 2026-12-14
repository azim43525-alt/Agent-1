import React, {useState} from 'react';
import {MessageSquare, Mic, MicOff, Sparkles, X} from 'lucide-react';

interface FloatingBubbleProps {
  visible: boolean;
  agentName: string;
  isListening: boolean;
  onToggleListening: () => void;
  onQuickWakeGreeting: () => void;
  onOpenChatTab: () => void;
  onCloseBubble: () => void;
}

export const FloatingBubble: React.FC<FloatingBubbleProps> = ({
  visible,
  agentName,
  isListening,
  onToggleListening,
  onQuickWakeGreeting,
  onOpenChatTab,
  onCloseBubble,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!visible) return null;

  return (
    <div className="fixed bottom-20 right-4 z-40 flex flex-col items-end gap-2 md:bottom-6">
      {expanded && (
        <div className="w-64 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {agentName} Quick Bubble
            </span>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Minimize bubble"
              className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2.5 flex flex-col gap-2">
            <button
              type="button"
              onClick={onQuickWakeGreeting}
              className="flex min-h-[38px] items-center gap-2 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>“Hey Agent!”</span>
            </button>

            <button
              type="button"
              onClick={onToggleListening}
              className={`flex min-h-[38px] items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                isListening
                  ? 'bg-rose-600 text-white'
                  : 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
              }`}
            >
              {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{isListening ? 'Stop Listening' : 'Voice Command'}</span>
            </button>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onOpenChatTab();
                  setExpanded(false);
                }}
                className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Open Chat
              </button>
              <button
                type="button"
                onClick={onCloseBubble}
                className="min-h-[36px] rounded-xl border border-slate-200 px-2.5 text-xs text-slate-500 dark:border-slate-700"
              >
                Hide
              </button>
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        aria-label="Toggle My AI Agent floating assistant"
        className={`flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 ${
          isListening
            ? 'bg-rose-600 text-white ring-4 ring-rose-300/60'
            : 'bg-blue-600 text-white hover:bg-blue-500'
        }`}
      >
        <Mic className="h-6 w-6" />
      </button>
    </div>
  );
};
