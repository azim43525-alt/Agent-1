import React, {useRef, useState} from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  MessageSquareText,
  Mic,
  Paperclip,
  RotateCcw,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {AiReplyHistoryItem, IncomingMessageItem} from '../types/agent';

interface MessagesPanelProps {
  agentName: string;
  busyMode: boolean;
  onToggleBusyMode: () => void;
  busyReason: string;
  onChangeBusyReason: (val: string) => void;
  inbox: IncomingMessageItem[];
  aiHistory: AiReplyHistoryItem[];
  senderReplyCounts: Record<string, number>;
  isProcessing: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onProcessMessage: (input: {
    sender: string;
    phone?: string;
    sourceApp: IncomingMessageItem['sourceApp'];
    messageText: string;
    audioBase64?: string;
    audioMimeType?: string;
    audioDataUrl?: string;
    isVoiceMessage?: boolean;
  }) => Promise<void>;
  onSpeakText: (text: string) => void;
  onUpdateReplyText: (id: string, replyText: string) => void;
  onMarkReplied: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onResetSenderLimit: (sender?: string, sourceApp?: string) => Promise<void>;
  onClearAiHistory: () => void;
}

const SAMPLE_MESSAGES: Array<{
  label: string;
  sender: string;
  sourceApp: IncomingMessageItem['sourceApp'];
  text: string;
}> = [
  {
    label: 'English (WhatsApp)',
    sender: 'Alex',
    sourceApp: 'WhatsApp',
    text: 'Hey bro, are you free right now? Call me when you see this!',
  },
  {
    label: 'বাংলা (Messenger)',
    sender: 'রহিম',
    sourceApp: 'Messenger',
    text: 'ভাই কোথায় আছেন? একটা জরুরি কথা ছিল, কখন ফ্রি হবেন?',
  },
  {
    label: 'বাংলা (imo)',
    sender: 'করিম',
    sourceApp: 'imo',
    text: 'ভাই কেমন আছেন? একটু জরুরি কথা ছিল, ফ্রি হলে কল দিয়েন।',
  },
  {
    label: 'हिन्दी (WhatsApp)',
    sender: 'राहुल',
    sourceApp: 'WhatsApp',
    text: 'भाई आप अभी कहाँ हो? मुझे एक ज़रूरी काम था।',
  },
  {
    label: 'العربية (SMS)',
    sender: 'أحمد',
    sourceApp: 'SMS',
    text: 'مرحباً أخي، هل أنت متفرغ الآن؟ أحتاج التحدث معك.',
  },
];

export const MessagesPanel: React.FC<MessagesPanelProps> = ({
  agentName,
  busyMode,
  onToggleBusyMode,
  busyReason,
  onChangeBusyReason,
  inbox,
  aiHistory,
  senderReplyCounts,
  isProcessing,
  errorMessage,
  onClearError,
  onProcessMessage,
  onSpeakText,
  onUpdateReplyText,
  onMarkReplied,
  onDeleteItem,
  onResetSenderLimit,
  onClearAiHistory,
}) => {
  const [subTab, setSubTab] = useState<'assistant' | 'history'>('assistant');
  const [sender, setSender] = useState('Alex');
  const [phone, setPhone] = useState('');
  const [sourceApp, setSourceApp] = useState<IncomingMessageItem['sourceApp']>('WhatsApp');
  const [messageText, setMessageText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [showWebhookBridge, setShowWebhookBridge] = useState(false);
  const [resettingKey, setResettingKey] = useState<string | null>(null);
  const [attachedVoice, setAttachedVoice] = useState<{
    name: string;
    base64: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);
  const [isRecordingVoiceMsg, setIsRecordingVoiceMsg] = useState(false);

  const voiceFileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceRecRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<BlobPart[]>([]);

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/messages/incoming`
      : '/api/messages/incoming';

  const currentSenderKey = `${(sender.trim() || 'Unknown Contact').toLowerCase()}::${sourceApp.toLowerCase()}`;
  const currentSenderUsed = senderReplyCounts[currentSenderKey] ?? 0;

  const handleVoiceFilePicked = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      if (!base64) return;
      setAttachedVoice({
        name: file.name,
        base64,
        mimeType: file.type || 'audio/ogg',
        dataUrl,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleToggleRecordVoiceMsg = async () => {
    if (isRecordingVoiceMsg && voiceRecRef.current) {
      voiceRecRef.current.stop();
      setIsRecordingVoiceMsg(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const rec = new MediaRecorder(stream);
      voiceChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mimeType = rec.mimeType || 'audio/webm';
        const blob = new Blob(voiceChunksRef.current, {type: mimeType});
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.split(',')[1] || '';
          if (base64) {
            setAttachedVoice({
              name: `voice-note-${new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}.webm`,
              base64,
              mimeType,
              dataUrl,
            });
          }
        };
        reader.readAsDataURL(blob);
      };
      voiceRecRef.current = rec;
      rec.start();
      setIsRecordingVoiceMsg(true);
    } catch {
      // Mic permission denied
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!messageText.trim() && !attachedVoice) || isProcessing) return;
    await onProcessMessage({
      sender: sender.trim() || 'Unknown Contact',
      phone: phone.trim() || undefined,
      sourceApp,
      messageText: messageText.trim(),
      audioBase64: attachedVoice?.base64,
      audioMimeType: attachedVoice?.mimeType,
      audioDataUrl: attachedVoice?.dataUrl,
      isVoiceMessage: Boolean(attachedVoice),
    });
    setMessageText('');
    setAttachedVoice(null);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShareReply = async (item: IncomingMessageItem) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Reply to ${item.sender}`,
          text: item.replyToSender,
        });
        onMarkReplied(item.id);
        return;
      } catch {
        // Cancelled
      }
    }
    await handleCopy(item.id, item.replyToSender);
    onMarkReplied(item.id);
  };

  const cleanDigits = (raw?: string) => (raw || '').replace(/[^\d+]/g, '');

  const handleResetCounter = async (targetSender?: string, targetApp?: string, keyLabel = 'all') => {
    setResettingKey(keyLabel);
    try {
      await onResetSenderLimit(targetSender, targetApp);
    } finally {
      setResettingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setSubTab('assistant')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'assistant'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span>Assistant &amp; Auto-Reply ({inbox.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'history'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>AI Reply History ({aiHistory.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>No MacroDroid needed · Strict 5-reply cap &amp; AI-only history</span>
        </div>
      </div>

      {subTab === 'assistant' ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left: Busy Mode + Message Reader + Native Info */}
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Azim Bhai Busy Auto-Reply
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    WhatsApp, Messenger, imo &amp; SMS · Replies in sender’s exact language (max 5/session)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleBusyMode}
                  className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    busyMode
                      ? 'bg-blue-600 text-white hover:bg-blue-500'
                      : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {busyMode ? 'Busy Mode: ON' : 'Busy Mode: OFF'}
                </button>
              </div>

              <div className="mt-4">
                <label
                  htmlFor="busy-reason-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  ব্যস্ত থাকার নির্দেশনা (Auto-Reply-তে ব্যবহার হবে)
                </label>
                <input
                  id="busy-reason-input"
                  type="text"
                  value={busyReason}
                  onChange={(e) => onChangeBusyReason(e.target.value)}
                  placeholder="যেমন: আজিম ভাই এখন ব্যস্ত আছেন, একটু পরে মেসেজ দিন"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Native Android Zero-Third-Party Automation
                </p>
                <p className="mt-1 leading-relaxed">
                  ইনক্লুডেড Android Kotlin APK সরাসরি{' '}
                  <span className="font-mono-tabular">NotificationListenerService</span> দিয়ে
                  WhatsApp, Messenger ও imo মেসেজ পড়ে ও inline{' '}
                  <span className="font-mono-tabular">RemoteInput</span>-এ উত্তর দেয়—কোনো MacroDroid
                  বা থার্ড-পার্টি অ্যাপ ছাড়াই। ব্রাউজার প্রিভিউতে নিচ থেকে টেস্ট করুন।
                </p>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquareText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Read Message &amp; Auto-Reply
                  </h2>
                </div>
                <span className="font-mono-tabular text-xs font-medium text-slate-600 dark:text-slate-300">
                  {currentSenderUsed} / 5 replies used
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {agentName} incoming মেসেজ পড়ে শোনাবে ও ওই একই ভাষায় ৫টি পর্যন্ত ফলো-আপ উত্তর তৈরি করবে।
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {SAMPLE_MESSAGES.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setSender(sample.sender);
                      setSourceApp(sample.sourceApp);
                      setMessageText(sample.text);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Sender Name
                    </label>
                    <input
                      type="text"
                      value={sender}
                      onChange={(e) => setSender(e.target.value)}
                      placeholder="রহিম / Alex"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      App (WhatsApp / Messenger / imo)
                    </label>
                    <select
                      value={sourceApp}
                      onChange={(e) =>
                        setSourceApp(e.target.value as IncomingMessageItem['sourceApp'])
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="WhatsApp">WhatsApp</option>
                      <option value="Messenger">Messenger</option>
                      <option value="imo">imo</option>
                      <option value="SMS">SMS</option>
                      <option value="Instagram">Instagram</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Phone / WhatsApp Number (Optional)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+8801..."
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Incoming Message Text (Any Language — Optional if Voice Note attached)
                  </label>
                  <textarea
                    rows={3}
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="যেকোনো মেসেজ লিখুন বা নিচে ভয়েস মেসেজ ফাইল/রেকর্ড যোগ করুন..."
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                {/* Incoming Voice Note File or Recording */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      ভয়েস মেসেজ (Voice Note — .opus / .ogg / .mp3 / .m4a / Mic)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => voiceFileInputRef.current?.click()}
                        className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Paperclip className="h-3.5 w-3.5 text-blue-600" />
                        <span>Pick Voice File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleRecordVoiceMsg()}
                        className={`flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          isRecordingVoiceMsg
                            ? 'bg-rose-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {isRecordingVoiceMsg ? (
                          <Square className="h-3 w-3" />
                        ) : (
                          <Mic className="h-3.5 w-3.5 text-blue-600" />
                        )}
                        <span>{isRecordingVoiceMsg ? 'Stop' : 'Record Voice'}</span>
                      </button>
                    </div>
                  </div>
                  <input
                    ref={voiceFileInputRef}
                    type="file"
                    accept="audio/*,.opus,.ogg,.mp3,.wav,.m4a,.webm"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleVoiceFilePicked(f);
                      e.target.value = '';
                    }}
                  />
                  {attachedVoice && (
                    <div className="mt-2.5 space-y-2 rounded-lg border border-blue-200 bg-white p-2.5 dark:border-blue-900/50 dark:bg-slate-900">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-blue-700 dark:text-blue-300">
                          {attachedVoice.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAttachedVoice(null)}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label="Remove attached voice note"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <audio controls src={attachedVoice.dataUrl} className="h-9 w-full" />
                    </div>
                  )}
                </div>

                {errorMessage && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-200">
                    <span>{errorMessage}</span>
                    <button
                      type="button"
                      onClick={onClearError}
                      className="font-semibold underline"
                    >
                      Close
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={(!messageText.trim() && !attachedVoice) || isProcessing}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Volume2 className="h-4 w-4" />
                    <span>
                      {isProcessing
                        ? 'Processing...'
                        : attachedVoice
                          ? 'Analyze Voice & Read Aloud'
                          : 'Read Aloud & Draft Reply'}
                    </span>
                  </button>

                  {currentSenderUsed > 0 && (
                    <button
                      type="button"
                      disabled={resettingKey === currentSenderKey}
                      onClick={() =>
                        void handleResetCounter(
                          sender.trim() || 'Unknown Contact',
                          sourceApp,
                          currentSenderKey
                        )
                      }
                      className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset ({currentSenderUsed}/5)
                    </button>
                  )}
                </div>
              </form>
            </section>

            {/* Collapsible Optional Webhook Bridge */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setShowWebhookBridge((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Optional Webhook API Endpoint
                  </span>
                </div>
                {showWebhookBridge ? (
                  <ChevronUp className="h-4 w-4 text-slate-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-500" />
                )}
              </button>

              {showWebhookBridge && (
                <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    থার্ড-পার্টি অ্যাপ বাধ্যতামূলক নয়—Native Android APK সরাসরি কাজ করে। তবু অন্য
                    সার্ভিস বা কার্ল টেস্ট থেকে সরাসরি নোটিফিকেশন পাঠাতে এই HTTP endpoint ব্যবহার করা যায়:
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={webhookUrl}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    />
                    <button
                      type="button"
                      onClick={handleCopyWebhook}
                      className="flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      {copiedWebhook ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right: Live Ephemeral Queue */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Active Incoming Alerts &amp; Ready Replies ({inbox.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  সেশন-ভিত্তিক রিয়েল-টাইম প্রিভিউ · প্রতি প্রেরকের জন্য সর্বোচ্চ ৫টি ফলো-আপ রিপ্লাই সীমা
                </p>
              </div>
              {Object.keys(senderReplyCounts).length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleResetCounter(undefined, undefined, 'all')}
                  disabled={resettingKey === 'all'}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset All Limits
                </button>
              )}
            </div>

            {inbox.length === 0 ? (
              <div className="py-12 text-center">
                <MessageSquareText className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                  এখনো কোনো ইনকামিং মেসেজ নেই
                </p>
                <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                  বাম পাশ থেকে যেকোনো ভাষার মেসেজ দিয়ে "Read Aloud &amp; Draft Reply" টেস্ট করে দেখুন।
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {inbox.map((item) => {
                  const digits = cleanDigits(item.phone);
                  const waHref = digits
                    ? `https://wa.me/${digits.replace(/^\+/, '')}?text=${encodeURIComponent(item.replyToSender)}`
                    : `https://wa.me/?text=${encodeURIComponent(item.replyToSender)}`;
                  const smsHref = digits
                    ? `sms:${digits}?body=${encodeURIComponent(item.replyToSender)}`
                    : `sms:?body=${encodeURIComponent(item.replyToSender)}`;
                  const itemKey = `${item.sender.toLowerCase()}::${item.sourceApp.toLowerCase()}`;
                  const usedCount = senderReplyCounts[itemKey] ?? item.replyCount ?? 1;

                  return (
                    <article
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.sender}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-medium text-blue-600 dark:text-blue-400">
                            {item.sourceApp}
                          </span>
                          {item.isVoiceMessage && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                Voice Note
                              </span>
                            </>
                          )}
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {item.detectedLanguage}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span
                            className={`font-mono-tabular font-semibold ${
                              usedCount >= 5
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {usedCount}/5 replies
                          </span>
                          {item.replied && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                Replied
                              </span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleResetCounter(item.sender, item.sourceApp, itemKey)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            Reset Limit
                          </button>
                          <button
                            type="button"
                            onClick={() => onSpeakText(item.spokenSummaryBn)}
                            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Volume2 className="h-3.5 w-3.5 text-blue-600" />
                            <span>Read Aloud</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            aria-label="Delete message"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {item.audioDataUrl && (
                        <div className="mt-2.5 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                          <p className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            আসল ভয়েস মেসেজ শুনুন (Play Sender Voice):
                          </p>
                          <audio
                            controls
                            preload="metadata"
                            src={item.audioDataUrl}
                            className="h-9 w-full"
                          />
                        </div>
                      )}

                      <p className="mt-2 rounded-lg bg-white px-3 py-2 text-sm text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                        <span className="mr-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {item.isVoiceMessage ? 'ভয়েসে বলেছে:' : 'মেসেজে লিখেছে:'}
                        </span>
                        “{item.messageText}”
                      </p>

                      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          অ্যাসিস্ট্যান্ট রিডআউট:{' '}
                        </span>
                        {item.spokenSummaryBn}
                      </p>

                      {item.limitReached ? (
                        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                          এই প্রেরকের জন্য ৫টি ফলো-আপ রিপ্লাই সীমা পূর্ণ হয়েছে। আবার অটো-রিপ্লাই চালু করতে “Reset Limit” চাপুন।
                        </div>
                      ) : (
                        <>
                          <div className="mt-3">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Auto-Reply ({item.detectedLanguage})
                            </label>
                            <textarea
                              rows={3}
                              value={item.replyToSender}
                              onChange={(e) => onUpdateReplyText(item.id, e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onSpeakText(item.replyToSender)}
                              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                              <span>Speak Reply</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                void handleCopy(item.id, item.replyToSender);
                                onMarkReplied(item.id);
                              }}
                              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              {copiedId === item.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>{copiedId === item.id ? 'Copied' : 'Copy Reply'}</span>
                            </button>

                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => onMarkReplied(item.id)}
                              className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>Send WhatsApp</span>
                            </a>

                            <a
                              href={smsHref}
                              onClick={() => onMarkReplied(item.id)}
                              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <MessageSquareText className="h-3.5 w-3.5" />
                              <span>SMS</span>
                            </a>

                            <button
                              type="button"
                              onClick={() => void handleShareReply(item)}
                              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <Share2 className="h-3.5 w-3.5" />
                              <span>Share</span>
                            </button>
                          </div>
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* AI Reply History (Privacy-Safe: AI Replies Only) */
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Privacy-Safe AI Reply History
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                এখানে শুধুমাত্র আপনার AI-এর তৈরি উত্তর ও মেটাডাটা সংরক্ষিত থাকে। কোনো ব্যক্তিগত ইনকামিং মেসেজ বা চ্যাট ইতিহাস স্থায়ীভাবে সংরক্ষণ করা হয় না।
              </p>
            </div>
            {aiHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearAiHistory}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-300 dark:hover:bg-rose-950/30 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear AI Reply History
              </button>
            )}
          </div>

          {aiHistory.length === 0 ? (
            <div className="py-12 text-center">
              <History className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
              <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                No AI replies logged yet
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {aiHistory.map((row) => (
                <li key={row.id} className="flex flex-col gap-2 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        To: {row.sender}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-blue-600 dark:text-blue-400">
                        {row.sourceApp}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {row.detectedLanguage}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                        Reply #{row.replyCount}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`font-medium ${
                          row.status === 'limit-reached'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {row.status}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-slate-400">
                      {new Date(row.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
                    {row.aiReplyText}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};
