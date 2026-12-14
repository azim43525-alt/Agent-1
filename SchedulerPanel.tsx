import React, {useEffect, useRef, useState} from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Link2,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
  Video,
  Wifi,
} from 'lucide-react';
import {
  FacebookPageSlotInfo,
  ScheduledPost,
  YouTubeChannelSlotInfo,
} from '../types/agent';
import {formatLocalDateTimeInput, safeReadJsonResponse} from '../utils/audioAndDevice';

interface YouTubeConnectionView {
  configured: boolean;
  connected: boolean;
  channels: YouTubeChannelSlotInfo[];
  connectingSlot: 1 | 2 | null;
  error: string | null;
  onConnect: (slot: 1 | 2) => void;
  onDisconnect: (slot?: 1 | 2) => void;
  onClearError: () => void;
}

interface SchedulerPanelProps {
  posts: ScheduledPost[];
  onAddPost: (
    post: Omit<ScheduledPost, 'id' | 'createdAt' | 'status'>,
    attachedFile?: Blob
  ) => void;
  onUpdateStatus: (id: string, status: ScheduledPost['status']) => void;
  onDeletePost: (id: string) => void;
  youtubeAuth: YouTubeConnectionView;
  facebookPages: FacebookPageSlotInfo[];
  onConnectFacebookPage: (slot: 1 | 2, pageId: string, accessToken: string) => Promise<void>;
  onDisconnectFacebookPage: (slot: 1 | 2) => Promise<void>;
  wifiAfterUpload: boolean;
  onToggleWifiAfterUpload: () => void;
  hasAttachedBlob: (postId: string) => boolean;
  onUploadQueuedPostToYouTube: (
    post: ScheduledPost,
    overrideFile?: Blob,
    privacyStatus?: 'private' | 'unlisted' | 'public'
  ) => Promise<void>;
  onUploadQueuedPostToFacebook: (
    post: ScheduledPost,
    overrideFile?: Blob
  ) => Promise<void>;
  onCreateAndUploadDirect: (
    post: Omit<ScheduledPost, 'id' | 'createdAt' | 'status'>,
    file: Blob,
    privacyStatus: 'private' | 'unlisted' | 'public'
  ) => Promise<void>;
}

export const SchedulerPanel: React.FC<SchedulerPanelProps> = ({
  posts,
  onAddPost,
  onUpdateStatus,
  onDeletePost,
  youtubeAuth,
  facebookPages,
  onConnectFacebookPage,
  onDisconnectFacebookPage,
  wifiAfterUpload,
  onToggleWifiAfterUpload,
  hasAttachedBlob,
  onUploadQueuedPostToYouTube,
  onUploadQueuedPostToFacebook,
  onCreateAndUploadDirect,
}) => {
  const defaultSchedule = () => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return formatLocalDateTimeInput(d);
  };

  const [platform, setPlatform] = useState<'YouTube' | 'Facebook'>('YouTube');
  const [format, setFormat] = useState<'Shorts' | 'Reels' | 'Standard'>('Shorts');
  const [targetSlot, setTargetSlot] = useState<1 | 2 | 'both'>(1);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [videoSource, setVideoSource] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [privacyStatus, setPrivacyStatus] = useState<'private' | 'unlisted' | 'public'>('private');
  const [scheduledTimeLocal, setScheduledTimeLocal] = useState(defaultSchedule);
  const [filter, setFilter] = useState<'all' | 'scheduled' | 'due' | 'published'>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [generatingMeta, setGeneratingMeta] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  // Facebook Page link modal/inline inputs per slot
  const [fbDraftSlot, setFbDraftSlot] = useState<1 | 2 | null>(null);
  const [fbPageIdInput, setFbPageIdInput] = useState('');
  const [fbTokenInput, setFbTokenInput] = useState('');
  const [fbConnecting, setFbConnecting] = useState(false);

  const formFileInputRef = useRef<HTMLInputElement | null>(null);
  const rowFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingRowPostRef = useRef<ScheduledPost | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleGenerateAiMetadata = async () => {
    setGeneratingMeta(true);
    setUploadNotice(null);
    try {
      const res = await fetch('/api/shorts/ai-hook', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          topic: title.trim() || selectedFile?.name || 'Daily AI Video',
          platform: `${platform} ${format}`,
          language: 'Bengali and English',
        }),
      });
      const data = await safeReadJsonResponse<{
        title?: string;
        description?: string;
        hashtags?: string[];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'AI metadata failed');
      if (data.title) setTitle(data.title);
      const tags = Array.isArray(data.hashtags) ? data.hashtags.join(' ') : '';
      setCaption(`${data.description || ''} ${tags}`.trim());
    } catch (err) {
      setUploadNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to generate metadata.',
      });
    } finally {
      setGeneratingMeta(false);
    }
  };

  const handleConnectFacebookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbDraftSlot || !fbPageIdInput.trim() || !fbTokenInput.trim()) return;
    setFbConnecting(true);
    setUploadNotice(null);
    try {
      await onConnectFacebookPage(fbDraftSlot, fbPageIdInput.trim(), fbTokenInput.trim());
      setFbDraftSlot(null);
      setFbPageIdInput('');
      setFbTokenInput('');
      setUploadNotice({
        type: 'ok',
        text: `Facebook Page ${fbDraftSlot} verified and connected via Meta Graph API.`,
      });
    } catch (err) {
      setUploadNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Meta Graph verification failed.',
      });
    } finally {
      setFbConnecting(false);
    }
  };

  const handleSubmitQueueOnly = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !scheduledTimeLocal) return;
    onAddPost(
      {
        platform,
        format,
        targetSlot,
        title: title.trim(),
        caption: caption.trim(),
        videoSource: selectedFile?.name || videoSource.trim() || 'Attached local video',
        scheduledTimeLocal,
      },
      selectedFile ?? undefined
    );
    setTitle('');
    setCaption('');
    setVideoSource('');
    setSelectedFile(null);
  };

  const handleDirectUploadFromForm = async () => {
    if (!title.trim() || !selectedFile) return;
    setUploadNotice(null);
    setUploadingId('new-form');
    try {
      await onCreateAndUploadDirect(
        {
          platform,
          format,
          targetSlot,
          title: title.trim(),
          caption: caption.trim(),
          videoSource: selectedFile.name,
          scheduledTimeLocal,
        },
        selectedFile,
        privacyStatus
      );
      setTitle('');
      setCaption('');
      setVideoSource('');
      setSelectedFile(null);
      setUploadNotice({
        type: 'ok',
        text:
          `Video uploaded to ${platform} (${targetSlot === 'both' ? 'Account 1 & 2' : `Account ${targetSlot}`}).` +
          (wifiAfterUpload
            ? ' Auto Wi-Fi prompt ready (browser/Android 10+ requires manual tap to disable Wi-Fi).'
            : ''),
      });
    } catch (err) {
      setUploadNotice({
        type: 'err',
        text: err instanceof Error ? err.message : `${platform} upload failed.`,
      });
    } finally {
      setUploadingId(null);
    }
  };

  const triggerRowUpload = async (post: ScheduledPost, file?: Blob) => {
    setUploadNotice(null);
    setUploadingId(post.id);
    try {
      if (post.platform === 'Facebook') {
        await onUploadQueuedPostToFacebook(post, file);
      } else {
        await onUploadQueuedPostToYouTube(post, file, privacyStatus);
      }
      setUploadNotice({
        type: 'ok',
        text: `Uploaded "${post.title}" to ${post.platform}.`,
      });
    } catch (err) {
      setUploadNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Upload failed.',
      });
    } finally {
      setUploadingId(null);
    }
  };

  const filteredPosts = posts.filter((p) => (filter === 'all' ? true : p.status === filter));

  const formatCountdown = (isoLocal: string) => {
    const target = new Date(isoLocal).getTime();
    if (Number.isNaN(target)) return 'Invalid time';
    const diff = target - nowMs;
    if (diff <= 0) return 'Due now';
    const mins = Math.floor(diff / 60000);
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    const secs = Math.floor((diff % 60000) / 1000);
    return `${String(hrs).padStart(2, '0')}h ${String(remMins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  };

  const callbackUrlDisplay =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';

  const canUploadSelectedPlatform =
    platform === 'YouTube'
      ? targetSlot === 'both'
        ? youtubeAuth.channels.some((c) => c.connected)
        : youtubeAuth.channels.find((c) => c.slot === targetSlot)?.connected
      : targetSlot === 'both'
        ? facebookPages.some((p) => p.connected)
        : facebookPages.find((p) => p.slot === targetSlot)?.connected;

  return (
    <div className="flex flex-col gap-6">
      {/* 2 YouTube Channels + 2 Facebook Pages Connection Hub */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Multi-Account Social Channels (2 YouTube · 2 Facebook Pages)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Connect up to 2 YouTube channels via Google OAuth &amp; 2 Facebook Pages via Meta Graph Page Tokens.
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleWifiAfterUpload}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              wifiAfterUpload
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <Wifi className="h-3.5 w-3.5" />
            <span>Wi-Fi Off After Upload: {wifiAfterUpload ? 'Enabled' : 'Off'}</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* YouTube Channel 1 & 2 */}
          {youtubeAuth.channels.map((ch) => (
            <div
              key={`yt-${ch.slot}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  YouTube Channel {ch.slot}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {ch.connected ? ch.channelTitle || 'Connected Channel' : 'Not connected'}
                </p>
              </div>
              {ch.connected ? (
                <button
                  type="button"
                  onClick={() => youtubeAuth.onDisconnect(ch.slot)}
                  className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  disabled={youtubeAuth.connectingSlot === ch.slot}
                  onClick={() => youtubeAuth.onConnect(ch.slot)}
                  className="flex min-h-[36px] items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {youtubeAuth.connectingSlot === ch.slot ? 'Connecting...' : 'Connect OAuth'}
                </button>
              )}
            </div>
          ))}

          {/* Facebook Page 1 & 2 */}
          {facebookPages.map((pg) => (
            <div
              key={`fb-${pg.slot}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Facebook Page {pg.slot}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {pg.connected ? `${pg.pageName} (${pg.pageId})` : 'Meta Graph Page Token required'}
                </p>
              </div>
              {pg.connected ? (
                <button
                  type="button"
                  onClick={() => void onDisconnectFacebookPage(pg.slot)}
                  className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setFbDraftSlot(fbDraftSlot === pg.slot ? null : pg.slot)}
                  className="flex min-h-[36px] items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Connect Page {pg.slot}
                </button>
              )}
            </div>
          ))}
        </div>

        {fbDraftSlot && (
          <form
            onSubmit={handleConnectFacebookSubmit}
            className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4 sm:grid-cols-3 dark:border-blue-900/50 dark:bg-blue-950/20"
          >
            <input
              type="text"
              value={fbPageIdInput}
              onChange={(e) => setFbPageIdInput(e.target.value)}
              placeholder={`Facebook Page ${fbDraftSlot} ID`}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="password"
              value={fbTokenInput}
              onChange={(e) => setFbTokenInput(e.target.value)}
              placeholder="Meta Page Access Token (verified live)"
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={fbConnecting}
                className="min-h-[40px] flex-1 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white"
              >
                {fbConnecting ? 'Verifying...' : 'Verify & Save'}
              </button>
              <button
                type="button"
                onClick={() => setFbDraftSlot(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {!youtubeAuth.configured && !youtubeAuth.connected && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            Save <span className="font-mono-tabular font-semibold">YOUTUBE_CLIENT_ID</span> and{' '}
            <span className="font-mono-tabular font-semibold">YOUTUBE_CLIENT_SECRET</span> in{' '}
            <span className="font-semibold">Settings &gt; Secrets</span> and register{' '}
            <span className="font-mono-tabular underline">{callbackUrlDisplay}</span> as an
            Authorized Redirect URI. Android 10+ and Web browsers block silent Wi-Fi power-off; after upload finishes, Android APK prompts the Quick Wi-Fi panel cleanly.
          </div>
        )}

        {youtubeAuth.error && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            <span>{youtubeAuth.error}</span>
            <button
              type="button"
              onClick={youtubeAuth.onClearError}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {uploadNotice && (
          <div
            className={`mt-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
              uploadNotice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
            }`}
          >
            {uploadNotice.text}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Schedule New Upload Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Schedule or Upload Video
            </h2>
            <button
              type="button"
              onClick={() => void handleGenerateAiMetadata()}
              disabled={generatingMeta}
              className="flex min-h-[36px] items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {generatingMeta ? 'Writing...' : 'AI Title & Tags'}
            </button>
          </div>

          <form onSubmit={handleSubmitQueueOnly} className="mt-4 flex flex-col gap-3.5">
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Platform
                </label>
                <select
                  value={platform}
                  onChange={(e) => {
                    const val = e.target.value as 'YouTube' | 'Facebook';
                    setPlatform(val);
                    if (val === 'Facebook' && format === 'Shorts') setFormat('Reels');
                    if (val === 'YouTube' && format === 'Reels') setFormat('Shorts');
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="YouTube">YouTube</option>
                  <option value="Facebook">Facebook</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Target Slot
                </label>
                <select
                  value={String(targetSlot)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTargetSlot(v === 'both' ? 'both' : v === '2' ? 2 : 1);
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="1">{platform === 'YouTube' ? 'Channel 1' : 'Page 1'}</option>
                  <option value="2">{platform === 'YouTube' ? 'Channel 2' : 'Page 2'}</option>
                  <option value="both">Both (1 &amp; 2)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Format
                </label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as ScheduledPost['format'])}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Shorts">Shorts</option>
                  <option value="Reels">Reels</option>
                  <option value="Standard">Standard</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Video Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. আমার নতুন ভিডিও / Daily AI Tip"
                required
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Attach Video File
              </label>
              <button
                type="button"
                onClick={() => formFileInputRef.current?.click()}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Video className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span className="truncate">
                  {selectedFile ? selectedFile.name : 'Choose Video File (MP4 / WebM / MOV)'}
                </span>
              </button>
              <input
                ref={formFileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setSelectedFile(f);
                  if (f && !title.trim()) {
                    setTitle(f.name.replace(/\.[^/.]+$/, ''));
                  }
                  e.target.value = '';
                }}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Description &amp; Hashtags
              </label>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Description and #hashtags..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Publish Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={scheduledTimeLocal}
                  onChange={(e) => setScheduledTimeLocal(e.target.value)}
                  required
                  className="font-mono-tabular min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {platform === 'YouTube' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    YouTube Visibility
                  </label>
                  <select
                    value={privacyStatus}
                    onChange={(e) =>
                      setPrivacyStatus(e.target.value as 'private' | 'unlisted' | 'public')
                    }
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="private">Private / Auto-Schedule</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="public">Public Immediately</option>
                  </select>
                </div>
              )}
            </div>

            {selectedFile && canUploadSelectedPlatform && (
              <button
                type="button"
                onClick={() => void handleDirectUploadFromForm()}
                disabled={uploadingId === 'new-form' || !title.trim()}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
              >
                <UploadCloud className="h-4 w-4" />
                {uploadingId === 'new-form'
                  ? `Uploading to ${platform}...`
                  : `Upload Direct to ${platform}`}
              </button>
            )}

            <button
              type="submit"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Save to Schedule Queue
            </button>
          </form>
        </section>

        {/* Queue List */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Persistent Upload Queue ({posts.length})
            </h2>

            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(['all', 'scheduled', 'due', 'published'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    filter === tab
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <input
            ref={rowFileInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              const targetPost = pendingRowPostRef.current;
              pendingRowPostRef.current = null;
              e.target.value = '';
              if (file && targetPost) {
                void triggerRowUpload(targetPost, file);
              }
            }}
          />

          {filteredPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <CalendarClock className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                No uploads in this view
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Say “ইউটিউবে রাত ৮টায় ভিডিওটা আপলোড করে দিও” or add one on the left.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPosts.map((post) => {
                const studioHref = post.youtubeUrl
                  ? post.youtubeUrl
                  : post.platform === 'YouTube'
                    ? 'https://studio.youtube.com'
                    : 'https://business.facebook.com/latest/composer';

                const isUploadingThis = uploadingId === post.id;
                const attachedReady = hasAttachedBlob(post.id);
                const slotConnected =
                  post.platform === 'YouTube'
                    ? post.targetSlot === 'both'
                      ? youtubeAuth.channels.some((c) => c.connected)
                      : youtubeAuth.channels.find((c) => c.slot === (post.targetSlot || 1))?.connected
                    : post.targetSlot === 'both'
                      ? facebookPages.some((p) => p.connected)
                      : facebookPages.find((p) => p.slot === (post.targetSlot || 1))?.connected;

                return (
                  <li
                    key={post.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {post.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {post.platform} (Slot {post.targetSlot || 1}) · {post.format} ·{' '}
                        <span className="font-mono-tabular">
                          {post.scheduledTimeLocal.replace('T', ' ')}
                        </span>
                        {post.status !== 'published' && (
                          <>
                            {' · '}
                            <span className="font-mono-tabular font-medium text-blue-600 dark:text-blue-400">
                              {formatCountdown(post.scheduledTimeLocal)}
                            </span>
                          </>
                        )}
                      </p>
                      {post.youtubeVideoId ? (
                        <p className="mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          Published ID: {post.youtubeVideoId}
                        </p>
                      ) : (
                        post.videoSource && (
                          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                            Source: {post.videoSource}
                          </p>
                        )
                      )}
                    </div>

                    <div className="flex flex-wrap shrink-0 items-center gap-2">
                      {!post.youtubeVideoId && slotConnected && (
                        <button
                          type="button"
                          disabled={isUploadingThis}
                          onClick={() => {
                            if (attachedReady) {
                              void triggerRowUpload(post);
                            } else {
                              pendingRowPostRef.current = post;
                              rowFileInputRef.current?.click();
                            }
                          }}
                          className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          <UploadCloud className="h-3.5 w-3.5" />
                          {isUploadingThis
                            ? 'Uploading...'
                            : attachedReady
                              ? `Upload to ${post.platform}`
                              : 'Attach & Upload'}
                        </button>
                      )}

                      <a
                        href={studioHref}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {post.youtubeUrl ? 'View Video' : `Open ${post.platform}`}
                      </a>

                      {post.status !== 'published' && (
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(post.id, 'published')}
                          className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Done
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onDeletePost(post.id)}
                        aria-label={`Remove scheduled upload ${post.title}`}
                        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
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
    </div>
  );
};
