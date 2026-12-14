import React, {useRef} from 'react';
import {
  Cpu,
  Download,
  Eye,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ChatMessage,
  HybridRouterMode,
  SupportedLanguage,
  VoicePersonaId,
} from '../types/agent';
import {VOICE_PERSONAS} from '../utils/audioAndDevice';

interface AgentWorkspaceProps {
  agentName: string;
  messages: ChatMessage[];
  inputValue: string;
  onInputChange: (val: string) => void;
  onSendMessage: (overrideText?: string) => void;
  isSending: boolean;
  isListening: boolean;
  continuousVoice: boolean;
  onToggleContinuousVoice: () => void;
  onToggleListening: () => void;
  onCancelListening: () => void;
  voiceReplyEnabled: boolean;
  onToggleVoiceReply: () => void;
  voicePersona: VoicePersonaId;
  onChangeVoicePersona: (persona: VoicePersonaId) => void;
  routerMode: HybridRouterMode;
  onChangeRouterMode: (mode: HybridRouterMode) => void;
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  voiceAvailable: boolean;
  voiceEngine: 'speech' | 'recorder';
  isTranscribing: boolean;
  voiceError: string | null;
  onClearVoiceError: () => void;
  liveTranscript: string;
  screenPreviewDataUrl: string | null;
  onCaptureScreen: () => void;
  onUploadVisionImage: (file: File) => void;
  onClearScreenPreview: () => void;
  onOpenVideoInStudio: (videoDataUrl: string, title?: string, format?: 'shorts' | 'video') => void;
  onOpenStudioTab: () => void;
}

const LANGUAGE_OPTIONS: Array<{value: SupportedLanguage; label: string}> = [
  {value: 'bn-BD', label: 'বাংলা (Bengali)'},
  {value: 'en-US', label: 'English'},
  {value: 'hi-IN', label: 'हिन्दी (Hindi)'},
  {value: 'ar-SA', label: 'العربية (Arabic)'},
  {value: 'es-ES', label: 'Español'},
];

const QUICK_PROMPTS = [
  {label: 'Hey Agent!', prompt: 'Hey Agent!'},
  {
    label: 'Shorts বানাও (9:16)',
    prompt: 'একটা ৫ সেকেন্ডের ৯:১৬ শর্টস ভিডিও বানাও: ভোরের কুয়াশায় ঢাকার রাস্তায় চায়ের দোকানে গরম চা',
  },
  {
    label: 'Video বানাও (16:9)',
    prompt: 'একটা ৫ সেকেন্ডের ১৬:৯ সিনেমাটিক ভিডিও বানাও: সিলেটের সবুজ চা বাগানের ওপর দিয়ে ড্রোন উড়ে যাচ্ছে',
  },
  {
    label: 'সকাল ৬:৩০ অ্যালার্ম',
    prompt: 'আমাকে কাল সকালে ৬:৩০টায় ঘুম থেকে উঠিয়ে দিও',
  },
  {
    label: 'পরবর্তী নামাজ',
    prompt: 'পরবর্তী নামাজের সময় কখন?',
  },
  {
    label: 'WhatsApp Busy Rule',
    prompt: 'WhatsApp থেকে কেউ মেসেজ দিলে বলবা আমি এখন একটু ব্যস্ত আছি, পরে কথা বলব।',
  },
];

export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  agentName,
  messages,
  inputValue,
  onInputChange,
  onSendMessage,
  isSending,
  isListening,
  continuousVoice,
  onToggleContinuousVoice,
  onToggleListening,
  onCancelListening,
  voiceReplyEnabled,
  onToggleVoiceReply,
  voicePersona,
  onChangeVoicePersona,
  routerMode,
  onChangeRouterMode,
  language,
  onChangeLanguage,
  voiceAvailable,
  voiceEngine,
  isTranscribing,
  voiceError,
  onClearVoiceError,
  liveTranscript,
  screenPreviewDataUrl,
  onCaptureScreen,
  onUploadVisionImage,
  onClearScreenPreview,
  onOpenVideoInStudio,
  onOpenStudioTab,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="mx-auto w-full max-w-5xl">
      {/* Pure Conversation, Voice & Prompt Workspace */}
      <section className="flex flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {/* Workspace Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleListening}
              disabled={!voiceAvailable || isTranscribing}
              className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isListening
                  ? 'bg-blue-600 text-white hover:bg-blue-500'
                  : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {isListening ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              <span>
                {isTranscribing
                  ? 'Processing Voice...'
                  : isListening
                    ? liveTranscript || voiceEngine === 'recorder'
                      ? 'Send Now'
                      : 'Listening Live'
                    : 'Voice Command'}
              </span>
            </button>

            {isListening && (
              <button
                type="button"
                onClick={onCancelListening}
                aria-label="Stop listening"
                className="flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300 whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                <span>Stop</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleContinuousVoice}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                continuousVoice
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500/60 dark:bg-blue-950/40 dark:text-blue-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {continuousVoice ? 'Hands-Free: On' : 'Hands-Free: Off'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Voice Persona"
              value={voicePersona}
              onChange={(e) => onChangeVoicePersona(e.target.value as VoicePersonaId)}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {VOICE_PERSONAS.map((p) => (
                <option key={p.id} value={p.id}>
                  Voice: {p.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Voice recognition language"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onToggleVoiceReply}
              title={voiceReplyEnabled ? 'Mute spoken replies' : 'Enable spoken replies'}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {voiceReplyEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Hybrid Router, Wake Word & Screen/Image Prompt Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <Cpu className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>Router:</span>
            <select
              aria-label="Hybrid AI router mode"
              value={routerMode}
              onChange={(e) => onChangeRouterMode(e.target.value as HybridRouterMode)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="auto">Auto Hybrid (Local + Gemini)</option>
              <option value="local">Local On-Device Only</option>
              <option value="cloud">Gemini Cloud Priority</option>
            </select>
            <span aria-hidden="true">·</span>
            <span>Wake: “Hey Agent!” / {agentName}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCaptureScreen}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              See Screen
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Image
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadVisionImage(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Voice Error / Permission Alert */}
        {voiceError && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="leading-relaxed">{voiceError}</p>
            <button
              type="button"
              onClick={onClearVoiceError}
              aria-label="Dismiss voice notice"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-amber-200/50 dark:hover:bg-amber-900/40"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Live Voice Transcript Bar */}
        {(isListening || isTranscribing || liveTranscript) && (
          <div className="border-b border-blue-100 bg-blue-50/70 px-5 py-3 dark:border-blue-900/40 dark:bg-blue-950/20">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
                {isTranscribing
                  ? 'ভয়েস প্রসেস হচ্ছে...'
                  : liveTranscript
                    ? `“${liveTranscript}”`
                    : 'বলুন — কথা শেষ হলেই অটোমেটিক পাঠানো হবে (অথবা "Send Now" চাপুন)...'}
              </p>
              <span className="font-mono-tabular text-xs text-blue-600 dark:text-blue-400">
                {isTranscribing ? 'TRANSCRIBING' : 'MIC LIVE'}
              </span>
            </div>
          </div>
        )}

        {/* Attached Screen / Image Preview */}
        {screenPreviewDataUrl && (
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-3">
              <img
                src={screenPreviewDataUrl}
                alt="Captured screen preview for agent vision"
                referrerPolicy="no-referrer"
                className="h-14 w-24 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
              />
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Screen frame attached
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ask anything about what is on your screen.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearScreenPreview}
              aria-label="Remove attached screen frame"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Conversation Feed */}
        <div className="flex max-h-[540px] min-h-[380px] flex-col gap-4 overflow-y-auto px-5 py-5">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100'
                }`}
              >
                {msg.attachedImage && (
                  <img
                    src={msg.attachedImage}
                    alt={msg.mediaTitle || 'Shared or generated image'}
                    referrerPolicy="no-referrer"
                    className="mb-2.5 max-h-60 w-full rounded-lg object-cover"
                  />
                )}
                {msg.isGeneratingMedia && (
                  <div className="mb-2.5 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-medium text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>
                      {msg.mediaFormat === 'shorts'
                        ? 'AI Shorts (9:16) রেন্ডার হচ্ছে—অনুগ্রহ করে একটু অপেক্ষা করুন...'
                        : 'AI Video (16:9) রেন্ডার হচ্ছে—অনুগ্রহ করে একটু অপেক্ষা করুন...'}
                    </span>
                  </div>
                )}
                {msg.attachedVideo && (
                  <div className="mb-2.5 overflow-hidden rounded-xl border border-slate-200 bg-black dark:border-slate-700">
                    <video
                      src={msg.attachedVideo}
                      controls
                      playsInline
                      className={`w-full bg-black object-contain ${
                        msg.mediaFormat === 'shorts' ? 'max-h-[360px]' : 'max-h-[260px]'
                      }`}
                    />
                  </div>
                )}
                <p className="whitespace-pre-wrap">{msg.text}</p>
                {msg.attachedVideo && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a
                      href={msg.attachedVideo}
                      download={`${(msg.mediaTitle || 'my-ai-agent-video').replace(/\s+/g, '-').toLowerCase()}.mp4`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download MP4</span>
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenVideoInStudio(msg.attachedVideo!, msg.mediaTitle, msg.mediaFormat)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>Edit in Studio &amp; Schedule</span>
                    </button>
                  </div>
                )}
                {msg.requiresPaidKey && !msg.attachedVideo && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onOpenStudioTab}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>Open Local Video Studio (Free Canvas Export)</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{msg.role === 'user' ? 'Azim Bhai' : agentName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{msg.timestamp}</span>
                {msg.source && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {msg.source === 'on-device'
                        ? 'Local On-Device'
                        : msg.engineNote || 'Gemini AI'}
                    </span>
                  </>
                )}
                {msg.actionBadges && msg.actionBadges.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-blue-600 dark:text-blue-400">
                      {msg.actionBadges.join(', ')}
                    </span>
                  </>
                )}
              </div>
            </div>
          ))}
          {isSending && (
            <div className="flex items-start">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                Thinking &amp; routing...
              </div>
            </div>
          )}
        </div>

        {/* Starter Commands */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800/80">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              onClick={() => onSendMessage(qp.prompt)}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-500/50 dark:hover:text-blue-300 whitespace-nowrap"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSendMessage();
          }}
          className="flex items-center gap-3 border-t border-slate-200 px-5 py-4 dark:border-slate-800"
        >
          <input
            type="text"
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder={`Ask ${agentName} or type a video/chat prompt in বাংলা or English...`}
            className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={isSending || (!inputValue.trim() && !screenPreviewDataUrl)}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>Send</span>
          </button>
        </form>
      </section>
    </div>
  );
};
