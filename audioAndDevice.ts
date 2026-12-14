import {
  PrayerTimingsMap,
  SupportedLanguage,
  VideoSubtitleEntry,
  VoicePersonaId,
} from '../types/agent';

export type AssistantVoiceName =
  | VoicePersonaId
  | 'Kore'
  | 'Zephyr'
  | 'Puck'
  | 'Charon'
  | 'Fenrir';

export interface VoicePersonaDefinition {
  id: VoicePersonaId;
  name: string;
  badge: string;
  description: string;
  languages: string;
  fallbackPitch: number;
  fallbackRate: number;
  sampleBn: string;
  sampleEn: string;
  referenceAudioUrl?: string;
}

export const VENOM_REFERENCE_AUDIO_URL = '/assets/aistudio/venom-sound_e206c63d.mp3';

export const VOICE_PERSONAS: VoicePersonaDefinition[] = [
  {
    id: 'neela',
    name: 'Neela',
    badge: 'Natural Young Woman',
    description: '100% natural, warm, expressive young Bengali female voice.',
    languages: 'Bengali · English · Hindi',
    fallbackPitch: 1.06,
    fallbackRate: 0.99,
    sampleBn: 'হ্যালো আজিম ভাই! আমি নীলা বলছি—একদম স্বাভাবিক কণ্ঠে আপনার সব কাজে সাহায্য করতে প্রস্তুত আছি।',
    sampleEn: 'Hello Azim Bhai! This is Neela, speaking naturally and ready to assist you.',
  },
  {
    id: 'zayan',
    name: 'Zayan',
    badge: 'Natural Male',
    description: 'Calm, confident & articulate companion voice for reminders and answers.',
    languages: 'Bengali · English · Hindi',
    fallbackPitch: 0.92,
    fallbackRate: 0.97,
    sampleBn: 'আসসালামু আলাইকুম! আমি জায়ান—নামাজ, অ্যালার্ম ও আপনার সব কাজের আপডেট নিয়ে রেডি আছি।',
    sampleEn: 'Hello! I am Zayan, your personal assistant ready for scheduling and tasks.',
  },
  {
    id: 'venom',
    name: 'Venom',
    badge: 'Symbiote Sub-Bass Locked',
    description: 'Exact dark sub-bass dual-symbiote Venom voice locked to your reference clip.',
    languages: 'Bengali · English · Hindi',
    fallbackPitch: 0.55,
    fallbackRate: 0.90,
    sampleBn: 'আমরা ভেনম! সিস্টেম এখন পুরোপুরি লক করা—হুকুম দিন, এখনই কাজ শেষ করছি!',
    sampleEn: 'We are Venom. Systems online and ready—give us the command.',
    referenceAudioUrl: VENOM_REFERENCE_AUDIO_URL,
  },
];

let activeAudioCtx: AudioContext | null = null;
let alarmIntervalId: number | null = null;
let activeCustomAlarmAudio: HTMLAudioElement | null = null;
let activeTtsAbort: AbortController | null = null;
let activeTtsSource: AudioBufferSourceNode | null = null;
let activeTtsAudioEl: HTMLAudioElement | null = null;
let activeTtsObjectUrl: string | null = null;
let activeTtsResolve: (() => void) | null = null;

// Background keep-alive audio & MediaSession state (allows Android Chrome/PWA audio + timers to survive Home button minimize)
let keepAliveAudioEl: HTMLAudioElement | null = null;
let keepAliveObjectUrl: string | null = null;
let keepAliveWanted = false;
let keepAliveActive = false;

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      window.speechSynthesis.getVoices();
    });
  } catch {
    // ignore pre-warm error
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!activeAudioCtx || activeAudioCtx.state === 'closed') {
    activeAudioCtx = new AudioCtx();
  }
  if (activeAudioCtx.state === 'suspended') {
    activeAudioCtx.resume().catch(() => {});
  }
  return activeAudioCtx;
}

export function unlockAudioContext() {
  getAudioContext();
  unlockBackgroundKeepAliveOnGesture();
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Uint8Array {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const byteLength = samples.length * 2;
  const wav = new ArrayBuffer(44 + byteLength);
  const view = new DataView(wav);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + byteLength, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, byteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(wav);
}

function createSilentLoopWavBlobUrl(): string {
  const sampleRate = 8000;
  const numSamples = 8000; // 1 second silent loop
  const byteLength = numSamples * 2;
  const buf = new ArrayBuffer(44 + byteLength);
  const view = new DataView(buf);
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + byteLength, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, byteLength, true);
  // Subtle amplitude 1 so mobile browsers keep the audio pipeline alive without audible sound
  for (let i = 0; i < numSamples; i++) {
    view.setInt16(44 + i * 2, i % 2 === 0 ? 1 : -1, true);
  }
  return URL.createObjectURL(new Blob([buf], {type: 'audio/wav'}));
}

function updateMediaSessionMetadata(statusText: string) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'My AI Agent',
        artist: statusText,
        album: 'MY AGENT · Background Guard',
      });
    }
    navigator.mediaSession.playbackState = 'playing';
  } catch {
    // MediaSession unsupported in this context
  }
}

export function setBackgroundKeepAlive(enabled: boolean): boolean {
  keepAliveWanted = enabled;
  if (typeof window === 'undefined') return false;

  if (!enabled) {
    keepAliveActive = false;
    if (keepAliveAudioEl) {
      try {
        keepAliveAudioEl.pause();
        keepAliveAudioEl.src = '';
      } catch {
        // ignore
      }
      keepAliveAudioEl = null;
    }
    if (keepAliveObjectUrl) {
      URL.revokeObjectURL(keepAliveObjectUrl);
      keepAliveObjectUrl = null;
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // ignore
      }
    }
    return false;
  }

  try {
    if (!keepAliveObjectUrl) {
      keepAliveObjectUrl = createSilentLoopWavBlobUrl();
    }
    if (!keepAliveAudioEl) {
      const audio = new Audio(keepAliveObjectUrl);
      audio.loop = true;
      audio.volume = 0.01;
      audio.setAttribute('playsinline', 'true');
      keepAliveAudioEl = audio;
    }
    const playPromise = keepAliveAudioEl.play();
    if (playPromise) {
      playPromise
        .then(() => {
          keepAliveActive = true;
          updateMediaSessionMetadata('Prayer, Battery & Background Voice Active');
        })
        .catch(() => {
          keepAliveActive = false;
        });
    } else {
      keepAliveActive = true;
      updateMediaSessionMetadata('Prayer, Battery & Background Voice Active');
    }
    return true;
  } catch {
    return false;
  }
}

export function unlockBackgroundKeepAliveOnGesture() {
  if (keepAliveWanted && !keepAliveActive) {
    setBackgroundKeepAlive(true);
  }
}

export function isBackgroundKeepAliveRunning(): boolean {
  return keepAliveActive && Boolean(keepAliveAudioEl && !keepAliveAudioEl.paused);
}

/**
 * Applies authentic dark, gravelly, dual-layered Symbiote DSP processing to Venom TTS WAV audio.
 */
async function processVenomSymbioteWav(wavBytes: Uint8Array): Promise<Uint8Array> {
  if (typeof window === 'undefined') return wavBytes;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as {webkitOfflineAudioContext?: typeof OfflineAudioContext})
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return wavBytes;

  try {
    const tempCtx = getAudioContext() || new OfflineCtx(1, 24000, 24000);
    const decoded = await tempCtx.decodeAudioData(new Uint8Array(wavBytes).buffer);
    const rate = 0.72; // Deep Venom sub-bass fallback when server DSP wasn't applied
    const outLength = Math.ceil(decoded.length / rate) + Math.ceil(decoded.sampleRate * 0.14);
    const offline = new OfflineCtx(1, outLength, decoded.sampleRate);

    // Primary gravelly deep vocal layer
    const primary = offline.createBufferSource();
    primary.buffer = decoded;
    primary.playbackRate.value = rate;

    // Symbiote twin undertone offset slightly
    const twin = offline.createBufferSource();
    twin.buffer = decoded;
    twin.playbackRate.value = rate * 0.88;

    const twinGain = offline.createGain();
    twinGain.gain.value = 0.5;

    const lowShelf = offline.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 145;
    lowShelf.gain.value = 10;

    const gritPeak = offline.createBiquadFilter();
    gritPeak.type = 'peaking';
    gritPeak.frequency.value = 2100;
    gritPeak.Q.value = 1.4;
    gritPeak.gain.value = 3.5;

    // Soft wave-shaper growl saturation
    const shaper = offline.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = ((3 + 10) * x * 20 * (Math.PI / 180)) / (Math.PI + 10 * Math.abs(x));
    }
    shaper.curve = curve;

    const masterGain = offline.createGain();
    masterGain.gain.value = 0.92;

    primary.connect(lowShelf);
    twin.connect(twinGain);
    twinGain.connect(lowShelf);
    lowShelf.connect(gritPeak);
    gritPeak.connect(shaper);
    shaper.connect(masterGain);
    masterGain.connect(offline.destination);

    primary.start(0);
    twin.start(0.015);

    const rendered = await offline.startRendering();
    return encodeAudioBufferToWav(rendered);
  } catch {
    return wavBytes;
  }
}

export function playWakeChime() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.08);
    gain.gain.setValueAtTime(0.001, now + i * 0.08);
    gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.08 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.08);
    osc.stop(now + i * 0.08 + 0.25);
  });
}

export function playAlarmTone(
  preset: 'chime' | 'bell' | 'gentle' | 'custom' = 'chime',
  volume = 0.85,
  customDataUrl?: string
) {
  stopAlarmTone();
  const vol = Math.min(Math.max(volume, 0.1), 1);

  if (preset === 'custom' && customDataUrl) {
    try {
      const audio = new Audio(customDataUrl);
      audio.loop = true;
      audio.volume = vol;
      activeCustomAlarmAudio = audio;
      void audio.play().catch(() => {
        playSynthPattern('chime', vol);
      });
      return;
    } catch {
      // fallback
    }
  }
  playSynthPattern(preset === 'custom' ? 'chime' : preset, vol);
}

function playSynthPattern(preset: 'chime' | 'bell' | 'gentle', vol: number) {
  const ringOnce = () => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs =
      preset === 'gentle'
        ? [523.25, 659.25, 783.99]
        : preset === 'bell'
          ? [1046.5, 1318.5, 1046.5, 1318.5]
          : [880, 1046.5, 880, 1046.5];
    const peak = 0.25 * vol;
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = preset === 'gentle' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(peak, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.15);
    });
  };
  ringOnce();
  alarmIntervalId = window.setInterval(ringOnce, preset === 'gentle' ? 1800 : 1400);
}

export function stopAlarmTone() {
  if (alarmIntervalId !== null) {
    window.clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
  if (activeCustomAlarmAudio) {
    try {
      activeCustomAlarmAudio.pause();
      activeCustomAlarmAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeCustomAlarmAudio = null;
  }
}

export function detectReplyLanguage(text: string, fallback: SupportedLanguage): string {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-BD';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (/[\u0600-\u06FF]/.test(text)) return 'ar-SA';
  return fallback || 'en-US';
}

function speakWithBrowserFallback(
  text: string,
  fallbackLang: SupportedLanguage = 'bn-BD',
  voiceName: AssistantVoiceName = 'neela'
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        if (activeTtsResolve === finish) activeTtsResolve = null;
        resolve();
      }
    };
    activeTtsResolve = finish;
    try {
      window.speechSynthesis.cancel();
      const cleaned = text.replace(/[*_`#]/g, '').trim();
      if (!cleaned) {
        finish();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(cleaned);
      const targetLang = detectReplyLanguage(cleaned, fallbackLang);
      utterance.lang = targetLang;
      const voices = window.speechSynthesis.getVoices();
      const prefix = targetLang.split('-')[0];
      const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
      const matched =
        langVoices.find((v) => /natural|google|neural|online/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        langVoices[0];
      if (matched) utterance.voice = matched;

      const personaMeta = VOICE_PERSONAS.find((p) => p.id === voiceName);
      utterance.rate = personaMeta?.fallbackRate ?? 0.98;
      utterance.pitch = personaMeta?.fallbackPitch ?? 1.0;
      utterance.onend = finish;
      utterance.onerror = finish;
      window.setTimeout(finish, Math.max(4000, cleaned.length * 140));
      window.speechSynthesis.speak(utterance);
    } catch {
      finish();
    }
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function stopSpeaking() {
  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeTtsSource) {
    try {
      activeTtsSource.stop();
      activeTtsSource.disconnect();
    } catch {
      // ignore
    }
    activeTtsSource = null;
  }
  if (activeTtsAudioEl) {
    try {
      activeTtsAudioEl.pause();
      activeTtsAudioEl.src = '';
    } catch {
      // ignore
    }
    activeTtsAudioEl = null;
  }
  if (activeTtsObjectUrl) {
    URL.revokeObjectURL(activeTtsObjectUrl);
    activeTtsObjectUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  if (activeTtsResolve) {
    const fn = activeTtsResolve;
    activeTtsResolve = null;
    fn();
  }
}

async function fetchTtsAudioSingleAttempt(
  textToSpeak: string,
  voiceName: AssistantVoiceName,
  parentSignal: AbortSignal
): Promise<{bytes: Uint8Array; mimeType: string; dspApplied: boolean}> {
  const chunkController = new AbortController();
  const onParentAbort = () => chunkController.abort();
  parentSignal.addEventListener('abort', onParentAbort, {once: true});
  const timeoutId = window.setTimeout(() => chunkController.abort(), 28000);

  try {
    const resp = await fetch('/api/tts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({text: textToSpeak, voiceName}),
      signal: chunkController.signal,
    });
    const data = await safeReadJsonResponse<{
      audioBase64?: string;
      mimeType?: string;
      dspApplied?: boolean;
      error?: string;
    }>(resp);
    if (!resp.ok || !data.audioBase64) {
      throw new Error(data.error || `TTS HTTP ${resp.status}`);
    }
    return {
      bytes: base64ToUint8Array(data.audioBase64),
      mimeType: data.mimeType || 'audio/wav',
      dspApplied: Boolean(data.dspApplied),
    };
  } finally {
    window.clearTimeout(timeoutId);
    parentSignal.removeEventListener('abort', onParentAbort);
  }
}

async function fetchTtsAudioResilient(
  textToSpeak: string,
  voiceName: AssistantVoiceName,
  parentSignal: AbortSignal
): Promise<{bytes: Uint8Array; mimeType: string; dspApplied: boolean}> {
  try {
    return await fetchTtsAudioSingleAttempt(textToSpeak, voiceName, parentSignal);
  } catch (err) {
    if (parentSignal.aborted) throw err;
    await new Promise((r) => window.setTimeout(r, 320));
    if (parentSignal.aborted) throw err;
    return await fetchTtsAudioSingleAttempt(textToSpeak, voiceName, parentSignal);
  }
}

export async function playAudioAssetUrl(url: string): Promise<void> {
  stopSpeaking();
  if (typeof window === 'undefined') return;
  const audio = new Audio(url);
  audio.setAttribute('playsinline', 'true');
  activeTtsAudioEl = audio;
  updateMediaSessionMetadata('Venom Reference Audio');

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        if (activeTtsAudioEl === audio) activeTtsAudioEl = null;
        if (activeTtsResolve === finish) activeTtsResolve = null;
        if (keepAliveWanted && keepAliveActive) {
          updateMediaSessionMetadata('Prayer, Battery & Background Voice Active');
        }
        resolve();
      }
    };
    activeTtsResolve = finish;
    audio.onended = finish;
    audio.onerror = finish;
    audio.play().catch(finish);
  });
}

async function playAudioPayload(
  rawBytes: Uint8Array,
  mimeType: string,
  voiceName: AssistantVoiceName,
  dspApplied: boolean,
  signal: AbortSignal
): Promise<void> {
  if (signal.aborted) return;

  const bytes =
    voiceName === 'venom' && !dspApplied ? await processVenomSymbioteWav(rawBytes) : rawBytes;
  if (signal.aborted) return;

  // Prefer HTMLAudioElement + MediaSession so audio continues smoothly when user hits Home button!
  const blob = new Blob([new Uint8Array(bytes)], {type: mimeType});
  const url = URL.createObjectURL(blob);
  activeTtsObjectUrl = url;
  const audio = new Audio(url);
  audio.setAttribute('playsinline', 'true');
  activeTtsAudioEl = audio;

  const personaLabel =
    VOICE_PERSONAS.find((p) => p.id === voiceName)?.name || String(voiceName);
  updateMediaSessionMetadata(`Speaking (${personaLabel})`);

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          if (activeTtsObjectUrl === url) {
            URL.revokeObjectURL(url);
            activeTtsObjectUrl = null;
          }
          if (activeTtsAudioEl === audio) activeTtsAudioEl = null;
          if (activeTtsResolve === finish) activeTtsResolve = null;
          if (keepAliveWanted && keepAliveActive) {
            updateMediaSessionMetadata('Prayer, Battery & Background Voice Active');
          }
          resolve();
        }
      };
      activeTtsResolve = finish;
      audio.onended = finish;
      audio.onerror = () => reject(new Error('Audio element error'));
      audio.play().catch((err) => {
        if (activeTtsResolve === finish) activeTtsResolve = null;
        reject(err);
      });
    });
    return;
  } catch {
    if (activeTtsObjectUrl === url) {
      URL.revokeObjectURL(url);
      activeTtsObjectUrl = null;
    }
    if (activeTtsAudioEl === audio) activeTtsAudioEl = null;
  }

  // Fallback to AudioContext if HTMLAudioElement blocked
  if (signal.aborted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    await ctx.resume();
  }
  const copyBuf = new Uint8Array(bytes).buffer;
  const audioBuffer = await ctx.decodeAudioData(copyBuf);
  if (signal.aborted) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        if (activeTtsResolve === finish) activeTtsResolve = null;
        resolve();
      }
    };
    activeTtsResolve = finish;
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);
    source.onended = () => {
      if (activeTtsSource === source) activeTtsSource = null;
      finish();
    };
    activeTtsSource = source;
    source.start(0);
  });
}

export async function speakText(
  text: string,
  fallbackLang: SupportedLanguage = 'bn-BD',
  voiceName: AssistantVoiceName = 'neela'
) {
  stopSpeaking();
  const cleaned = text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return;

  // If Venom is speaking its signature phrase, play the exact original reference clip
  if (voiceName === 'venom' && /^we are venom[.!]?$/i.test(cleaned)) {
    await playAudioAssetUrl(VENOM_REFERENCE_AUDIO_URL);
    return;
  }

  // Offline-only browser speech fallback
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await speakWithBrowserFallback(cleaned, fallbackLang, voiceName);
    return;
  }

  const controller = new AbortController();
  activeTtsAbort = controller;

  try {
    // Send complete reply in a single cohesive Gemini request so persona never shifts mid-sentence
    const payload = await fetchTtsAudioResilient(cleaned, voiceName, controller.signal);
    if (controller.signal.aborted) return;
    await playAudioPayload(
      payload.bytes,
      payload.mimeType,
      voiceName,
      payload.dspApplied,
      controller.signal
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    await speakWithBrowserFallback(cleaned, fallbackLang, voiceName);
  } finally {
    if (activeTtsAbort === controller) {
      activeTtsAbort = null;
    }
  }
}

export async function captureScreenFrame(): Promise<{
  base64: string;
  mimeType: string;
  dataUrl: string;
}> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    throw new Error('Screen capture is not supported on this browser.');
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {frameRate: 5},
    audio: false,
  });
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise((r) => setTimeout(r, 250));
    const width = Math.min(video.videoWidth || 1280, 1280);
    const height = Math.round(((video.videoHeight || 720) / (video.videoWidth || 1280)) * width);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to render captured screen frame.');
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] || '';
    return {base64, mimeType: 'image/jpeg', dataUrl};
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(val: string | number): string {
  return String(val).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function fromBengaliDigits(val: string): string {
  return val.replace(/[\u09E6-\u09EF]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6));
}

export function formatRemainingBn(diffMins: number): string {
  const safe = Math.max(0, Math.round(diffMins));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs > 0 && mins > 0) {
    return `${toBengaliDigits(hrs)} ঘণ্টা ${toBengaliDigits(mins)} মিনিট বাকি`;
  }
  if (hrs > 0) {
    return `${toBengaliDigits(hrs)} ঘণ্টা বাকি`;
  }
  return `${toBengaliDigits(mins)} মিনিট বাকি`;
}

/**
 * Parses timetable text pasted or imported from Muslim Pro, Athan, Habibur, or any prayer app.
 */
export function parsePrayerAppScheduleText(rawText: string): Partial<PrayerTimingsMap> | null {
  const normalized = fromBengaliDigits(rawText);
  const lines = normalized
    .split(/[\r\n,;]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const matchers: Array<{key: keyof PrayerTimingsMap; regex: RegExp; defaultPm?: boolean}> = [
    {key: 'Fajr', regex: /\b(?:fajr|fajar|fazr)\b|ফজর/i, defaultPm: false},
    {key: 'Sunrise', regex: /\b(?:sunrise|shuruq|ishraq)\b|সূর্যোদয়|সূর্যোদয়/i, defaultPm: false},
    {key: 'Dhuhr', regex: /\b(?:dhuhr|zuhr|juhr|zohr|duhr|johr)\b|যোহর|জোহর/i, defaultPm: true},
    {key: 'Asr', regex: /\b(?:asr|asar)\b|আসর/i, defaultPm: true},
    {key: 'Maghrib', regex: /\b(?:maghrib|magrib)\b|মাগরিব/i, defaultPm: true},
    {key: 'Isha', regex: /\b(?:isha|esha|isha'?a)\b|এশা/i, defaultPm: true},
  ];

  const extracted: Partial<PrayerTimingsMap> = {};
  const extractTime = (snippet: string, defaultPm = false): string | null => {
    const m = snippet.match(/(\d{1,2})[:.](\d{2})(?:\s*(am|pm|বিকাল|বিকেল|সন্ধ্যা|রাত|দুপুর|ভোর|সকাল))?/i);
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2]);
    if (min < 0 || min > 59 || h < 0 || h > 23) return null;
    const ampm = (m[3] || '').toLowerCase();
    if (ampm === 'pm' || /বিকাল|বিকেল|সন্ধ্যা|রাত|দুপুর/.test(ampm)) {
      if (h < 12) h += 12;
    } else if (ampm === 'am' || /ভোর|সকাল/.test(ampm)) {
      if (h === 12) h = 0;
    } else if (defaultPm && h >= 1 && h <= 11 && (h < 11)) {
      // Handle 12-hour prayer tables that omit PM for Dhuhr(12/1)/Asr/Maghrib/Isha
      h += 12;
    }
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  };

  for (const line of lines) {
    for (const m of matchers) {
      if (m.regex.test(line)) {
        const hhmm = extractTime(line, m.defaultPm);
        if (hhmm) extracted[m.key] = hhmm;
      }
    }
  }

  return Object.keys(extracted).length > 0 ? extracted : null;
}

export interface LocalIntentResult {
  handled: boolean;
  replyText: string;
  toolCalls: Array<{name: string; args: Record<string, unknown>}>;
}

export interface LocalContextSnapshot {
  batteryLevelPct?: number | null;
  batteryCharging?: boolean | null;
  nextPrayerText?: string;
}

export function tryLocalOnDeviceIntent(
  rawText: string,
  agentName: string,
  ctx?: LocalContextSnapshot,
  forceLocalOnly = false
): LocalIntentResult | null {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return null;
  const isBn = /[\u0980-\u09FF]/.test(rawText);

  // Voice Hands-Free On/Off explicit commands
  if (
    lower === 'voice on' ||
    lower === 'hands free on' ||
    lower === 'start listening' ||
    lower.includes('ভয়েস অন') ||
    lower.includes('ভয়েস অন') ||
    lower.includes('ভয়েস চালু') ||
    lower.includes('ভয়েস চালু') ||
    lower.includes('লিসেনিং অন')
  ) {
    return {
      handled: true,
      replyText: isBn
        ? 'জি ভাই, ভয়েস অন করেছি! এখন থেকে বলুন, আমি শুনছি।'
        : 'Voice mode is now ON. Go ahead, I am listening.',
      toolCalls: [{name: 'control_device', args: {action: 'voice_on'}}],
    };
  }

  if (
    lower === 'voice off' ||
    lower === 'hands free off' ||
    lower === 'stop listening' ||
    lower.includes('ভয়েস অফ') ||
    lower.includes('ভয়েস অফ') ||
    lower.includes('ভয়েস বন্ধ') ||
    lower.includes('ভয়েস বন্ধ') ||
    lower.includes('লিসেনিং অফ')
  ) {
    return {
      handled: true,
      replyText: isBn
        ? 'ঠিক আছে, ভয়েস লিসেনিং বন্ধ করলাম। আবার লাগলে "ভয়েস অন" বলুন বা মাইক বাটনে চাপ দিন।'
        : 'Voice listening is now OFF. Say "Voice On" or tap Voice Command anytime.',
      toolCalls: [{name: 'control_device', args: {action: 'voice_off'}}],
    };
  }

  // Wake-word quick greeting: "Hey Agent!" -> "জি, বলুন! কী অবস্থা?"
  if (
    lower === 'hey agent' ||
    lower === 'hey agent!' ||
    lower === 'hey my agent' ||
    lower === 'hi agent'
  ) {
    return {
      handled: true,
      replyText: 'জি, বলুন! কী অবস্থা?',
      toolCalls: [],
    };
  }

  // Screen standby & wake
  if (
    lower === 'sleep screen' ||
    lower === 'turn off screen' ||
    lower === 'screen off' ||
    lower.includes('স্ক্রিন অফ') ||
    lower.includes('স্ক্রিন বন্ধ')
  ) {
    return {
      handled: true,
      replyText: lower.includes('স্ক্রিন')
        ? `স্ক্রিন স্ট্যান্ডবাই মোডে নিচ্ছি। আবার "${agentName}" বা "Hey Agent" বললেই স্ক্রিন অন হয়ে যাবে।`
        : `Entering Screen-Off Standby. Say "${agentName}" or "Hey Agent" anytime to wake me up.`,
      toolCalls: [{name: 'control_device', args: {action: 'sleep_screen'}}],
    };
  }

  if (
    lower === 'wake screen' ||
    lower === 'turn on screen' ||
    lower === 'screen on' ||
    lower.includes('স্ক্রিন অন')
  ) {
    return {
      handled: true,
      replyText: lower.includes('স্ক্রিন')
        ? 'স্ক্রিন অন করেছি! বলুন আমি আপনাকে কীভাবে সাহায্য করতে পারি?'
        : 'Screen is awake and ready. How can I help you?',
      toolCalls: [{name: 'control_device', args: {action: 'wake_screen'}}],
    };
  }

  // Offline time & date check
  if (
    lower === 'time' ||
    lower === 'what time is it' ||
    lower === 'কয়টা বাজে' ||
    lower === 'কটা বাজে' ||
    lower === 'এখন কয়টা বাজে' ||
    lower === 'এখন কটা বাজে'
  ) {
    const now = new Date();
    const formatted = now.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
    return {
      handled: true,
      replyText: isBn ? `এখন সময় ${formatted}।` : `The current time is ${formatted}.`,
      toolCalls: [],
    };
  }

  // Offline battery check (only simple status queries)
  if (
    lower.length <= 36 &&
    (lower.includes('battery') || lower.includes('চার্জ') || lower.includes('ব্যাটারি')) &&
    ctx?.batteryLevelPct !== undefined &&
    ctx?.batteryLevelPct !== null
  ) {
    return {
      handled: true,
      replyText: isBn
        ? `ফোনের ব্যাটারি এখন ${toBengaliDigits(ctx.batteryLevelPct)}% এবং ${ctx.batteryCharging ? 'চার্জ হচ্ছে' : 'ডিসচার্জিং অবস্থায় আছে'}।`
        : `Battery is currently at ${ctx.batteryLevelPct}% (${ctx.batteryCharging ? 'Charging' : 'On Battery'}).`,
      toolCalls: [],
    };
  }

  // Offline prayer times quick check ONLY for simple general queries with NO explicit numbers/custom times
  const hasDigits = /[\d\u09E6-\u09EF]/.test(lower);
  if (
    !hasDigits &&
    lower.length <= 36 &&
    (lower.includes('next prayer') ||
      lower.includes('পরবর্তী নামাজ') ||
      lower.includes('নামাজের সময় কখন') ||
      lower.includes('নামাজের সময় কখন') ||
      lower.includes('কখন নামাজ')) &&
    ctx?.nextPrayerText
  ) {
    return {
      handled: true,
      replyText: ctx.nextPrayerText,
      toolCalls: [{name: 'control_device', args: {action: 'open_alarms'}}],
    };
  }

  // Offline simple arithmetic evaluation
  const mathMatch = lower.match(/^(?:calculate|calc|হিসাব কর|কত হয়)?\s*(\d+(?:\.\d+)?)\s*([+\-*/])\s*(\d+(?:\.\d+)?)\s*\??$/);
  if (mathMatch) {
    const a = Number(mathMatch[1]);
    const op = mathMatch[2];
    const b = Number(mathMatch[3]);
    let res = 0;
    if (op === '+') res = a + b;
    else if (op === '-') res = a - b;
    else if (op === '*') res = a * b;
    else if (op === '/') res = b !== 0 ? Number((a / b).toFixed(4)) : NaN;
    if (!Number.isNaN(res)) {
      return {
        handled: true,
        replyText: isBn ? `উত্তর হলো ${res}।` : `The result is ${res}.`,
        toolCalls: [],
      };
    }
  }

  // Quick UI navigation commands
  if (lower === 'open alerts' || lower === 'open prayer' || lower.includes('নামাজের রিমাইন্ডার খোল')) {
    return {
      handled: true,
      replyText: isBn ? 'অ্যালার্ম ও নামাজের সেকশন খুলছি।' : 'Opening Alarms, Prayer & Battery Alerts.',
      toolCalls: [{name: 'control_device', args: {action: 'open_alarms'}}],
    };
  }
  if (lower === 'open messages' || lower.includes('মেসেজ প্যানেল খোল')) {
    return {
      handled: true,
      replyText: isBn ? 'মেসেজ অ্যাসিস্ট্যান্ট ও হিস্ট্রি খুলছি।' : 'Opening Message Assistant & History.',
      toolCalls: [{name: 'control_device', args: {action: 'open_messages'}}],
    };
  }

  // If forced Local-Only offline mode, provide a polite offline response
  if (forceLocalOnly) {
    return {
      handled: true,
      replyText: isBn
        ? 'আমি এখন লোকাল অন-ডিভাইস মোডে আছি। সময়, ব্যাটারি, নামাজ, স্ক্রিন কন্ট্রোল ও অ্যালার্ম লোকালি কাজ করছে; জটিল প্রশ্নের জন্য হাইব্রিড বা Gemini ক্লাউড মোড চালু করুন।'
        : 'Running in Local On-Device mode. Switch Router to Auto or Gemini Cloud for complex web/AI reasoning.',
      toolCalls: [],
    };
  }

  return null;
}

export async function safeReadJsonResponse<T = Record<string, unknown>>(res: Response): Promise<T> {
  const rawText = await res.text();
  if (!rawText || !rawText.trim()) {
    return {} as T;
  }
  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error('সার্ভারের সাথে সংযোগে সাময়িক সমস্যা হয়েছে, অনুগ্রহ করে আবার চেষ্টা করুন।');
  }
}

export function formatLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toSrtTimestamp(sec: number): string {
  const s = Math.max(0, sec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.floor((s % 1) * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
}

export function generateSrtContent(subtitles: VideoSubtitleEntry[]): string {
  return subtitles
    .map(
      (sub, idx) =>
        `${idx + 1}\n${toSrtTimestamp(sub.startSec)} --> ${toSrtTimestamp(sub.endSec)}\n${sub.text.trim()}\n`
    )
    .join('\n');
}
