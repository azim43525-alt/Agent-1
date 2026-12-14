import React, {useEffect, useRef, useState} from 'react';
import {
  CalendarPlus,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  GeneratedMediaItem,
  ShortsDraft,
  VideoSubtitleEntry,
} from '../types/agent';
import {generateSrtContent, safeReadJsonResponse} from '../utils/audioAndDevice';

interface ClipEntry {
  id: string;
  name: string;
  url: string;
  file: File;
}

interface ShortsStudioProps {
  draft: ShortsDraft;
  onUpdateDraft: (next: ShortsDraft) => void;
  onSendToScheduler: (
    draft: ShortsDraft,
    videoSourceNote: string,
    videoBlob?: Blob
  ) => void;
  mediaHistory: GeneratedMediaItem[];
  onMediaCreated: (item: GeneratedMediaItem) => void;
  onDeleteMedia: (id: string) => void;
  incomingVideoToLoad?: {
    dataUrl: string;
    title?: string;
    format?: 'shorts' | 'video';
  } | null;
  onClearIncomingVideo?: () => void;
}

export const ShortsStudio: React.FC<ShortsStudioProps> = ({
  draft,
  onUpdateDraft,
  onSendToScheduler,
  mediaHistory,
  onMediaCreated,
  onDeleteMedia,
  incomingVideoToLoad,
  onClearIncomingVideo,
}) => {
  const [studioTab, setStudioTab] = useState<'editor' | 'ai-media'>('editor');

  // Multi-clip video timeline state
  const [clips, setClips] = useState<ClipEntry[]>([]);
  const [activeClipIndex, setActiveClipIndex] = useState<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(30);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isGeneratingAI, setIsGeneratingAI] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  // Audio tracks (music + mic voiceover)
  const [musicName, setMusicName] = useState<string | null>(null);
  const [musicUrl, setMusicUrl] = useState<string | null>(null);
  const [voiceoverUrl, setVoiceoverUrl] = useState<string | null>(null);
  const [isRecordingVo, setIsRecordingVo] = useState<boolean>(false);

  // Subtitle add form
  const [subStart, setSubStart] = useState<number>(0);
  const [subEnd, setSubEnd] = useState<number>(3);
  const [subText, setSubText] = useState<string>('');

  // AI Image & Video Gen state
  const [genMode, setGenMode] = useState<'image' | 'video'>('video');
  const [genPrompt, setGenPrompt] = useState<string>('');
  const [genAspect, setGenAspect] = useState<'1:1' | '9:16' | '16:9'>('9:16');
  const [genDuration, setGenDuration] = useState<'5s' | '8s' | '10s'>('5s');
  const [isGeneratingMedia, setIsGeneratingMedia] = useState<boolean>(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const voAudioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const voRecorderRef = useRef<MediaRecorder | null>(null);
  const voChunksRef = useRef<Blob[]>([]);
  const exportedBlobRef = useRef<Blob | null>(null);

  const activeClip = clips[activeClipIndex] ?? null;
  const activeClipUrl = activeClip?.url ?? null;

  useEffect(() => {
    return () => {
      clips.forEach((c) => URL.revokeObjectURL(c.url));
      if (musicUrl) URL.revokeObjectURL(musicUrl);
      if (voiceoverUrl) URL.revokeObjectURL(voiceoverUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!incomingVideoToLoad?.dataUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const blob = await (await fetch(incomingVideoToLoad.dataUrl)).blob();
        if (cancelled) return;
        const file = new File([blob], `ai-${Date.now()}.mp4`, {
          type: blob.type || 'video/mp4',
        });
        const clip: ClipEntry = {
          id: `clip-${Date.now()}`,
          name: incomingVideoToLoad.title || 'AI Generated Video',
          url: URL.createObjectURL(file),
          file,
        };
        setClips((prev) => {
          const next = [...prev.slice(0, 4), clip];
          setActiveClipIndex(next.length - 1);
          return next;
        });
        onUpdateDraft({
          ...draft,
          aspectRatio: incomingVideoToLoad.format === 'video' ? '16:9' : '9:16',
          targetPlatform:
            incomingVideoToLoad.format === 'video' ? 'YouTube Shorts' : draft.targetPlatform,
          videoTitle: incomingVideoToLoad.title || draft.videoTitle,
        });
        setStudioTab('editor');
      } catch {
        // Ignore invalid incoming clip
      } finally {
        onClearIncomingVideo?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [incomingVideoToLoad, onClearIncomingVideo, draft, onUpdateDraft]);

  const canvasDimensions = (() => {
    if (draft.aspectRatio === '16:9') {
      return draft.resolution === '1080p'
        ? {w: 960, h: 540, previewClass: 'aspect-video w-full max-w-[440px]'}
        : {w: 640, h: 360, previewClass: 'aspect-video w-full max-w-[440px]'};
    }
    if (draft.aspectRatio === '1:1') {
      return draft.resolution === '1080p'
        ? {w: 720, h: 720, previewClass: 'aspect-square w-[280px] sm:w-[340px]'}
        : {w: 540, h: 540, previewClass: 'aspect-square w-[280px] sm:w-[340px]'};
    }
    return draft.resolution === '1080p'
      ? {w: 540, h: 960, previewClass: 'h-[430px] w-[242px] sm:h-[490px] sm:w-[276px]'}
      : {w: 360, h: 640, previewClass: 'h-[430px] w-[242px] sm:h-[490px] sm:w-[276px]'};
  })();

  const handleVideoFilesUpload = (files: FileList) => {
    const remaining = Math.max(0, 5 - clips.length);
    const chosen = Array.from(files).slice(0, remaining);
    if (chosen.length === 0) return;

    const added: ClipEntry[] = chosen.map((file) => ({
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      url: URL.createObjectURL(file),
      file,
    }));

    exportedBlobRef.current = null;
    setClips((prev) => [...prev, ...added]);
    if (!draft.videoTitle && added[0]) {
      onUpdateDraft({
        ...draft,
        videoTitle: added[0].name.replace(/\.[^/.]+$/, ''),
      });
    }
  };

  const handleRemoveClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      const next = prev.filter((c) => c.id !== id);
      if (activeClipIndex >= next.length) {
        setActiveClipIndex(Math.max(0, next.length - 1));
      }
      return next;
    });
  };

  const handleMusicUpload = (file: File) => {
    if (musicUrl) URL.revokeObjectURL(musicUrl);
    const nextUrl = URL.createObjectURL(file);
    setMusicUrl(nextUrl);
    setMusicName(file.name);
  };

  const toggleVoiceoverRecording = async () => {
    if (isRecordingVo && voRecorderRef.current) {
      voRecorderRef.current.stop();
      setIsRecordingVo(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const rec = new MediaRecorder(stream);
      voChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) voChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(voChunksRef.current, {type: rec.mimeType || 'audio/webm'});
        if (voiceoverUrl) URL.revokeObjectURL(voiceoverUrl);
        setVoiceoverUrl(URL.createObjectURL(blob));
      };
      voRecorderRef.current = rec;
      rec.start();
      setIsRecordingVo(true);
    } catch {
      setExportMessage('Microphone access is needed to record a voiceover.');
    }
  };

  // Real-time multi-aspect Canvas compositor
  useEffect(() => {
    let rafId = 0;
    let demoPhase = 0;

    const drawFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      if (draft.colorPreset === 'contrast') {
        ctx.filter = 'contrast(1.16) saturate(1.14)';
      } else if (draft.colorPreset === 'warm') {
        ctx.filter = 'sepia(0.14) saturate(1.18) brightness(1.03)';
      } else {
        ctx.filter = 'none';
      }

      const vid = videoRef.current;
      let currentTimeSec = 0;
      if (activeClipUrl && vid && vid.readyState >= 2) {
        if (vid.currentTime < draft.trimStartSec || vid.currentTime >= draft.trimEndSec) {
          if (clips.length > 1 && vid.currentTime >= draft.trimEndSec) {
            setActiveClipIndex((idx) => (idx + 1) % clips.length);
          } else {
            vid.currentTime = draft.trimStartSec;
          }
        }
        currentTimeSec = vid.currentTime;

        const vw = vid.videoWidth || 16;
        const vh = vid.videoHeight || 9;
        const videoRatio = vw / vh;
        const targetRatio = W / H;

        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, 0, W, H);

        let drawW = W;
        let drawH = H;
        let offsetX = 0;
        let offsetY = 0;

        if (draft.zoomFill) {
          if (videoRatio > targetRatio) {
            drawH = H;
            drawW = H * videoRatio;
            offsetX = (W - drawW) / 2;
          } else {
            drawW = W;
            drawH = W / videoRatio;
            offsetY = (H - drawH) / 2;
          }
        } else {
          if (videoRatio > targetRatio) {
            drawW = W;
            drawH = W / videoRatio;
            offsetY = (H - drawH) / 2;
          } else {
            drawH = H;
            drawW = H * videoRatio;
            offsetX = (W - drawW) / 2;
          }
        }
        ctx.drawImage(vid, offsetX, offsetY, drawW, drawH);
      } else {
        if (isPlaying) demoPhase += 0.02;
        currentTimeSec = (demoPhase * 3) % 15;
        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.55, '#1e293b');
        grad.addColorStop(1, '#172554');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        ctx.strokeStyle = 'rgba(96, 165, 250, 0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(W / 2, H / 2 - 16, Math.min(W, H) * 0.18 + Math.sin(demoPhase) * 6, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${draft.aspectRatio} STUDIO CANVAS`, W / 2, H / 2 - 10);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '400 11px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Import up to 5 video clips', W / 2, H / 2 + 12);
      }

      ctx.filter = 'none';

      // Top & bottom contrast scrims
      const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.24);
      topGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
      topGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, W, H * 0.24);

      const botGrad = ctx.createLinearGradient(0, H * 0.72, 0, H);
      botGrad.addColorStop(0, 'rgba(0,0,0,0)');
      botGrad.addColorStop(1, 'rgba(0,0,0,0.84)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, H * 0.72, W, H * 0.28);

      const fontName = draft.subtitleFont || 'Noto Sans Bengali';
      const scale = W / 360;

      // Watermark overlay
      if (draft.watermarkText.trim()) {
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.font = `600 ${Math.round(11 * scale)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'right';
        ctx.fillText(draft.watermarkText.trim(), W - 14 * scale, 22 * scale);
      }

      // Opening Hook Overlay
      if (draft.hookText.trim()) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(16 * scale)}px "${fontName}", "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        wrapCanvasText(
          ctx,
          draft.hookText.trim(),
          W / 2,
          52 * scale,
          W - 44 * scale,
          22 * scale
        );
      }

      // Active Timed Subtitle or Static Bottom Caption
      const activeTimedSub = (draft.subtitles || []).find(
        (s) => currentTimeSec >= s.startSec && currentTimeSec <= s.endSec
      );
      const bottomText = activeTimedSub?.text || draft.captionOverlay;
      if (bottomText.trim()) {
        ctx.fillStyle = '#facc15';
        ctx.font = `700 ${Math.round(14 * scale)}px "${fontName}", "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        wrapCanvasText(
          ctx,
          bottomText.trim(),
          W / 2,
          H - 68 * scale,
          W - 44 * scale,
          19 * scale
        );
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [activeClipUrl, clips.length, draft, isPlaying]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (activeClipUrl && vid) {
      if (vid.paused) {
        vid.play().catch(() => {});
        musicAudioRef.current?.play().catch(() => {});
        setIsPlaying(true);
      } else {
        vid.pause();
        musicAudioRef.current?.pause();
        setIsPlaying(false);
      }
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const handleGenerateAIPackage = async () => {
    setIsGeneratingAI(true);
    setExportMessage(null);
    try {
      const res = await fetch('/api/shorts/ai-hook', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          topic: draft.videoTitle || activeClip?.name || 'Daily Tech Tip',
          platform: draft.targetPlatform,
          language: 'Bengali and English',
        }),
      });
      const data = await safeReadJsonResponse<{
        title?: string;
        hookText?: string;
        captionOverlay?: string;
        description?: string;
        hashtags?: string[];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to generate AI hook');
      onUpdateDraft({
        ...draft,
        videoTitle: data.title || draft.videoTitle,
        hookText: data.hookText || draft.hookText,
        captionOverlay: data.captionOverlay || draft.captionOverlay,
        description: data.description || draft.description,
        hashtags: Array.isArray(data.hashtags) ? data.hashtags : draft.hashtags,
      });
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'AI generation failed.');
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleExportWebM = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setExportMessage('MediaRecorder export is not supported on this browser.');
      return;
    }
    setIsExporting(true);
    setExportProgress(5);
    setExportMessage(`Rendering ${draft.aspectRatio} (${draft.resolution}) video...`);
    try {
      const vid = videoRef.current;
      if (activeClipUrl && vid) {
        vid.currentTime = draft.trimStartSec;
        await vid.play().catch(() => {});
        setIsPlaying(true);
      }

      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Mix background music or voiceover audio if attached
      let mixCtx: AudioContext | null = null;
      if (musicUrl || voiceoverUrl) {
        try {
          mixCtx = new AudioContext();
          const dest = mixCtx.createMediaStreamDestination();
          if (musicUrl && musicAudioRef.current) {
            musicAudioRef.current.currentTime = 0;
            musicAudioRef.current.volume = draft.musicVolume ?? 0.4;
            const src = mixCtx.createMediaElementSource(musicAudioRef.current);
            const g = mixCtx.createGain();
            g.gain.value = draft.musicVolume ?? 0.4;
            src.connect(g);
            g.connect(dest);
            void musicAudioRef.current.play().catch(() => {});
          }
          if (voiceoverUrl && voAudioRef.current) {
            voAudioRef.current.currentTime = 0;
            const srcVo = mixCtx.createMediaElementSource(voAudioRef.current);
            srcVo.connect(dest);
            void voAudioRef.current.play().catch(() => {});
          }
          dest.stream.getAudioTracks().forEach((t) => tracks.push(t));
        } catch {
          // Optional audio mix
        }
      }

      const combinedStream = new MediaStream(tracks);
      const chunks: BlobPart[] = [];
      const preferredTypes = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ];
      const supportedType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = supportedType
        ? new MediaRecorder(combinedStream, {mimeType: supportedType})
        : new MediaRecorder(combinedStream);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const renderMs = Math.min(
        Math.max((draft.trimEndSec - draft.trimStartSec) * 1000, 3000),
        12000
      );

      const progTimer = window.setInterval(() => {
        setExportProgress((p) => Math.min(95, p + 8));
      }, Math.max(250, renderMs / 12));

      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.start();
        window.setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        }, renderMs);
      });

      window.clearInterval(progTimer);
      setExportProgress(100);
      musicAudioRef.current?.pause();
      voAudioRef.current?.pause();
      await mixCtx?.close().catch(() => {});

      const blob = new Blob(chunks, {type: supportedType || 'video/webm'});
      exportedBlobRef.current = blob;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(draft.videoTitle || 'video-edit').replace(/\s+/g, '-').toLowerCase()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      setExportMessage(
        `${draft.aspectRatio} ${draft.resolution} clip downloaded and ready for upload!`
      );
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSrt = () => {
    const subs =
      draft.subtitles && draft.subtitles.length > 0
        ? draft.subtitles
        : [
            {
              id: 'default',
              startSec: 0,
              endSec: 4,
              text: draft.captionOverlay || draft.hookText || 'বাংলা সাবটাইটেল',
            },
          ];
    const srt = generateSrtContent(subs);
    const blob = new Blob([srt], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draft.videoTitle || 'subtitles').replace(/\s+/g, '-').toLowerCase()}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddSubtitle = () => {
    if (!subText.trim()) return;
    const entry: VideoSubtitleEntry = {
      id: `sub-${Date.now()}`,
      startSec: Math.max(0, subStart),
      endSec: Math.max(subStart + 0.5, subEnd),
      text: subText.trim(),
    };
    onUpdateDraft({
      ...draft,
      subtitles: [...(draft.subtitles || []), entry],
    });
    setSubStart(subEnd);
    setSubEnd(subEnd + 3);
    setSubText('');
  };

  const handleGenerateMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genPrompt.trim() || isGeneratingMedia) return;
    setIsGeneratingMedia(true);
    setMediaError(null);
    try {
      const endpoint =
        genMode === 'image' ? '/api/media/generate-image' : '/api/media/generate-video';
      const payload =
        genMode === 'image'
          ? {prompt: genPrompt.trim(), aspectRatio: genAspect}
          : {
              prompt: genPrompt.trim(),
              aspectRatio: genAspect === '9:16' ? '9:16' : '16:9',
              duration: genDuration,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
      });
      const data = await safeReadJsonResponse<{
        record?: GeneratedMediaItem;
        error?: string;
      }>(res);
      if (!res.ok || !data.record) {
        throw new Error(data.error || 'Media generation failed.');
      }
      onMediaCreated(data.record);
      setGenPrompt('');
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to generate media.');
    } finally {
      setIsGeneratingMedia(false);
    }
  };

  const handleUseGeneratedVideoInEditor = async (item: GeneratedMediaItem) => {
    try {
      const blob = await (await fetch(item.dataUrl)).blob();
      const file = new File([blob], `${item.id}.mp4`, {type: item.mimeType || 'video/mp4'});
      const clip: ClipEntry = {
        id: `clip-${Date.now()}`,
        name: `AI Clip (${item.aspectRatio})`,
        url: URL.createObjectURL(file),
        file,
      };
      setClips((prev) => [...prev.slice(0, 4), clip]);
      setActiveClipIndex(Math.min(clips.length, 4));
      setStudioTab('editor');
    } catch {
      setMediaError('Failed to load generated video into editor.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setStudioTab('editor')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              studioTab === 'editor'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            <span>Multi-Clip Video Editor</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('ai-media')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              studioTab === 'ai-media'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>AI Image &amp; Video Gen ({mediaHistory.length})</span>
          </button>
        </div>
      </div>

      {studioTab === 'editor' ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Canvas Preview + Multi-Clip & Audio */}
          <section className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div className="flex w-full items-center justify-between pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {draft.aspectRatio} Preview ({draft.resolution})
                </h2>
                <p className="max-w-[210px] truncate text-xs text-slate-500 dark:text-slate-400">
                  {activeClip ? activeClip.name : 'Built-in Canvas Preview'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                Add Clips ({clips.length}/5)
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleVideoFilesUpload(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 dark:border-slate-700">
              <canvas
                ref={canvasRef}
                width={canvasDimensions.w}
                height={canvasDimensions.h}
                className={canvasDimensions.previewClass}
              />
              {activeClipUrl && (
                <video
                  ref={videoRef}
                  src={activeClipUrl}
                  playsInline
                  loop={clips.length <= 1}
                  muted
                  autoPlay
                  onEnded={() => {
                    if (clips.length > 1) {
                      setActiveClipIndex((i) => (i + 1) % clips.length);
                    }
                  }}
                  onLoadedMetadata={(e) => {
                    const dur = Math.round(e.currentTarget.duration || 30);
                    setVideoDuration(dur);
                    onUpdateDraft({
                      ...draft,
                      trimStartSec: 0,
                      trimEndSec: Math.min(dur, 59),
                    });
                  }}
                  className="hidden"
                />
              )}
              {musicUrl && <audio ref={musicAudioRef} src={musicUrl} loop className="hidden" />}
              {voiceoverUrl && <audio ref={voAudioRef} src={voiceoverUrl} className="hidden" />}
            </div>

            <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              <button
                type="button"
                onClick={() => onUpdateDraft({...draft, zoomFill: !draft.zoomFill})}
                className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Crop: {draft.zoomFill ? 'Fill Frame' : 'Fit Frame'}
              </button>
            </div>

            {/* Multi-Clip List */}
            {clips.length > 0 && (
              <div className="mt-4 w-full space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Clip Timeline Sequence ({clips.length}/5)
                </p>
                {clips.map((c, idx) => (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      idx === activeClipIndex
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveClipIndex(idx)}
                      className="flex-1 truncate text-left font-medium text-slate-800 dark:text-slate-200"
                    >
                      #{idx + 1} · {c.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveClip(c.id)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Right: Controls */}
          <section className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Creative Video Studio
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Multi-clip merge, music/voiceover mix, Bengali subtitles (.srt), watermark &amp; 1080p export.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateAIPackage}
                disabled={isGeneratingAI}
                className="flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4" />
                {isGeneratingAI ? 'Generating...' : 'AI Hook & Metadata'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Video Title / Topic
                </label>
                <input
                  type="text"
                  value={draft.videoTitle}
                  onChange={(e) => onUpdateDraft({...draft, videoTitle: e.target.value})}
                  placeholder="e.g. আমার নতুন ভ্লগ শর্টস"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Aspect Ratio
                </label>
                <select
                  value={draft.aspectRatio}
                  onChange={(e) =>
                    onUpdateDraft({
                      ...draft,
                      aspectRatio: e.target.value as ShortsDraft['aspectRatio'],
                    })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="9:16">9:16 Shorts/Reels</option>
                  <option value="16:9">16:9 YouTube Wide</option>
                  <option value="1:1">1:1 Square Feed</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Resolution
                </label>
                <select
                  value={draft.resolution}
                  onChange={(e) =>
                    onUpdateDraft({
                      ...draft,
                      resolution: e.target.value as ShortsDraft['resolution'],
                    })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Top Opening Hook
                </label>
                <input
                  type="text"
                  value={draft.hookText}
                  onChange={(e) => onUpdateDraft({...draft, hookText: e.target.value})}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Watermark Text Overlay
                </label>
                <input
                  type="text"
                  value={draft.watermarkText}
                  onChange={(e) => onUpdateDraft({...draft, watermarkText: e.target.value})}
                  placeholder="@AzimBhai"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Default Bottom Caption
                </label>
                <input
                  type="text"
                  value={draft.captionOverlay}
                  onChange={(e) => onUpdateDraft({...draft, captionOverlay: e.target.value})}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Bengali Subtitle Font
                </label>
                <select
                  value={draft.subtitleFont}
                  onChange={(e) =>
                    onUpdateDraft({
                      ...draft,
                      subtitleFont: e.target.value as ShortsDraft['subtitleFont'],
                    })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Noto Sans Bengali">Noto Sans Bengali</option>
                  <option value="Hind Siliguri">Hind Siliguri</option>
                </select>
              </div>
            </div>

            {/* Music + Voiceover Row */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/50">
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Background Music (MP3/WAV)
                </p>
                <button
                  type="button"
                  onClick={() => musicInputRef.current?.click()}
                  className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Music className="h-3.5 w-3.5 text-blue-600" />
                  <span className="truncate">{musicName || 'Attach Music'}</span>
                </button>
                <input
                  ref={musicInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleMusicUpload(f);
                    e.target.value = '';
                  }}
                />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Music Volume (
                  <span className="font-mono-tabular">
                    {Math.round((draft.musicVolume ?? 0.4) * 100)}%
                  </span>
                  )
                </p>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={draft.musicVolume ?? 0.4}
                  onChange={(e) =>
                    onUpdateDraft({...draft, musicVolume: Number(e.target.value)})
                  }
                  className="mt-2 w-full accent-blue-600"
                />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mic Voiceover
                </p>
                <button
                  type="button"
                  onClick={() => void toggleVoiceoverRecording()}
                  className={`flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    isRecordingVo
                      ? 'bg-rose-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  {isRecordingVo ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  {isRecordingVo
                    ? 'Stop VO Recording'
                    : voiceoverUrl
                      ? 'Re-record Voiceover'
                      : 'Record Voiceover'}
                </button>
              </div>
            </div>

            {/* Timed Bengali Subtitles */}
            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Timed Bengali Subtitles ({draft.subtitles?.length || 0})
                </p>
                <button
                  type="button"
                  onClick={handleDownloadSrt}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Export .SRT
                </button>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-2">
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={subStart}
                  onChange={(e) => setSubStart(Number(e.target.value))}
                  aria-label="Subtitle start seconds"
                  className="font-mono-tabular w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={subEnd}
                  onChange={(e) => setSubEnd(Number(e.target.value))}
                  aria-label="Subtitle end seconds"
                  className="font-mono-tabular w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={subText}
                  onChange={(e) => setSubText(e.target.value)}
                  placeholder="সাবটাইটেল লিখুন..."
                  className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={handleAddSubtitle}
                  className="flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              {(draft.subtitles || []).length > 0 && (
                <div className="mt-2.5 max-h-28 space-y-1 overflow-y-auto">
                  {draft.subtitles.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1 text-xs dark:bg-slate-950"
                    >
                      <span className="font-mono-tabular text-slate-500">
                        {sub.startSec}s–{sub.endSec}s
                      </span>
                      <span className="flex-1 truncate text-slate-800 dark:text-slate-200">
                        {sub.text}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDraft({
                            ...draft,
                            subtitles: draft.subtitles.filter((x) => x.id !== sub.id),
                          })
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Trim & Color Look */}
            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-3 sm:grid-cols-3 dark:border-slate-800">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Start (<span className="font-mono-tabular">{draft.trimStartSec}s</span>)
                </label>
                <input
                  type="range"
                  min={0}
                  max={Math.max(videoDuration - 2, 1)}
                  value={draft.trimStartSec}
                  onChange={(e) => {
                    const start = Number(e.target.value);
                    onUpdateDraft({
                      ...draft,
                      trimStartSec: start,
                      trimEndSec: Math.max(start + 2, draft.trimEndSec),
                    });
                  }}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  End (<span className="font-mono-tabular">{draft.trimEndSec}s</span>)
                </label>
                <input
                  type="range"
                  min={2}
                  max={Math.min(videoDuration, 59)}
                  value={draft.trimEndSec}
                  onChange={(e) => {
                    const end = Number(e.target.value);
                    onUpdateDraft({
                      ...draft,
                      trimEndSec: Math.max(end, draft.trimStartSec + 2),
                    });
                  }}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Color Look
                </label>
                <select
                  value={draft.colorPreset}
                  onChange={(e) =>
                    onUpdateDraft({
                      ...draft,
                      colorPreset: e.target.value as ShortsDraft['colorPreset'],
                    })
                  }
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="natural">Natural</option>
                  <option value="contrast">Crisp Contrast</option>
                  <option value="warm">Warm Cinema</option>
                </select>
              </div>
            </div>

            {isExporting && (
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{width: `${exportProgress}%`}}
                  />
                </div>
                <p className="font-mono-tabular text-xs text-slate-500">
                  Exporting {exportProgress}%
                </p>
              </div>
            )}

            {exportMessage && (
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">{exportMessage}</p>
            )}

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={handleExportWebM}
                disabled={isExporting}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                {isExporting ? 'Exporting...' : `Export ${draft.aspectRatio} WebM`}
              </button>

              <button
                type="button"
                onClick={() =>
                  onSendToScheduler(
                    draft,
                    activeClip?.name || 'Studio Canvas',
                    exportedBlobRef.current || activeClip?.file || undefined
                  )
                }
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
              >
                <CalendarPlus className="h-4 w-4" />
                Send to Upload Scheduler
              </button>
            </div>
          </section>
        </div>
      ) : (
        /* AI Image & Video Generation Tab */
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              AI Image &amp; Video Generator
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create images or video clips via Gemini media models. Billing-enabled Gemini API quota is required by Google for image/video generation.
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setGenMode('video');
                  setGenAspect('9:16');
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold ${
                  genMode === 'video' && genAspect === '9:16'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                <Film className="h-3.5 w-3.5 shrink-0" />
                <span>Shorts 9:16</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGenMode('video');
                  setGenAspect('16:9');
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold ${
                  genMode === 'video' && genAspect === '16:9'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                <Film className="h-3.5 w-3.5 shrink-0" />
                <span>Video 16:9</span>
              </button>
              <button
                type="button"
                onClick={() => setGenMode('image')}
                className={`flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold ${
                  genMode === 'image'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                <span>AI Image</span>
              </button>
            </div>

            <form onSubmit={handleGenerateMedia} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Prompt
                </label>
                <textarea
                  rows={4}
                  value={genPrompt}
                  onChange={(e) => setGenPrompt(e.target.value)}
                  placeholder={
                    genMode === 'image'
                      ? 'A futuristic Dhaka skyline at dusk with glowing neon reflections...'
                      : genAspect === '9:16'
                        ? 'Vertical Shorts: Rainy evening Dhaka street tea stall, steam rising, cinematic 9:16...'
                        : 'Cinematic drone flyover of green tea gardens in Sylhet at sunrise...'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Aspect Ratio
                  </label>
                  <select
                    value={genAspect}
                    onChange={(e) => setGenAspect(e.target.value as '1:1' | '9:16' | '16:9')}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {genMode === 'image' && <option value="1:1">1:1 Square</option>}
                    <option value="9:16">9:16 Shorts / Reels</option>
                    <option value="16:9">16:9 Landscape Video</option>
                  </select>
                </div>

                {genMode === 'video' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Duration
                    </label>
                    <select
                      value={genDuration}
                      onChange={(e) => setGenDuration(e.target.value as '5s' | '8s' | '10s')}
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="5s">5 Seconds</option>
                      <option value="8s">8 Seconds</option>
                      <option value="10s">10 Seconds</option>
                    </select>
                  </div>
                )}
              </div>

              {mediaError && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  {mediaError}
                </div>
              )}

              <button
                type="submit"
                disabled={!genPrompt.trim() || isGeneratingMedia}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <Wand2 className="h-4 w-4" />
                {isGeneratingMedia
                  ? `Generating ${genMode}...`
                  : genMode === 'image'
                    ? 'Generate Image'
                    : 'Generate Video'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Generated Media Library ({mediaHistory.length})
            </h3>
            {mediaHistory.length === 0 ? (
              <div className="py-12 text-center">
                <Wand2 className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                  No AI images or videos generated yet
                </p>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {mediaHistory.map((item) => (
                  <article
                    key={item.id}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    {item.type === 'image' ? (
                      <img
                        src={item.dataUrl}
                        alt={item.prompt}
                        className="h-48 w-full object-cover"
                      />
                    ) : (
                      <video
                        src={item.dataUrl}
                        controls
                        className="h-48 w-full bg-black object-contain"
                      />
                    )}
                    <div className="p-3">
                      <p className="line-clamp-2 text-xs text-slate-700 dark:text-slate-200">
                        {item.prompt}
                      </p>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="flex gap-1.5">
                          <a
                            href={item.dataUrl}
                            download={`${item.id}.${item.type === 'image' ? 'png' : 'mp4'}`}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            Download
                          </a>
                          {item.type === 'video' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleUseGeneratedVideoInEditor(item)}
                                className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white"
                              >
                                Use in Editor
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const blob = await (await fetch(item.dataUrl)).blob();
                                  onSendToScheduler(
                                    {
                                      ...draft,
                                      videoTitle: item.prompt.slice(0, 60),
                                      aspectRatio: item.aspectRatio === '9:16' ? '9:16' : '16:9',
                                    },
                                    `AI ${item.aspectRatio}`,
                                    blob
                                  );
                                }}
                                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200"
                              >
                                Queue
                              </button>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteMedia(item.id)}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(' ');
  let line = '';
  let currentY = y;
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + ' ';
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      ctx.fillText(line.trim(), x, currentY);
      line = words[n] + ' ';
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line.trim(), x, currentY);
}
