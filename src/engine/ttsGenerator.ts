import { AnimationDirection, AnimationMode, Slide } from '../types';
import { splitExactScriptLines } from './scriptAligner';

export type TtsLanguageCode = 'hi-IN' | 'en-IN' | 'en-US';

export interface TtsVoicePreset {
  id: string;
  label: string;
  subtitle: string;
  geminiVoice: 'Charon' | 'Kore' | 'Fenrir' | 'Puck' | 'Orus' | 'Aoede' | 'Leda' | 'Zephyr';
  gender: 'male' | 'female';
  stylePrompt: string;
  androidRate: number;
  androidPitch: number;
}

export const TTS_VOICE_PRESETS: TtsVoicePreset[] = [
  {
    id: 'anchor-male',
    label: 'Charon · Male Anchor',
    subtitle: 'Clear & authoritative TV voice',
    geminiVoice: 'Charon',
    gender: 'male',
    stylePrompt: 'Clear, authoritative, natural broadcast news anchor with balanced pacing',
    androidRate: 0.98,
    androidPitch: 0.94,
  },
  {
    id: 'anchor-female',
    label: 'Kore · Female Anchor',
    subtitle: 'Crisp studio Hindi/English reader',
    geminiVoice: 'Kore',
    gender: 'female',
    stylePrompt: 'Crisp, warm, professional female broadcast news anchor with steady rhythm',
    androidRate: 1.0,
    androidPitch: 1.02,
  },
  {
    id: 'breaking-deep',
    label: 'Fenrir · Breaking News',
    subtitle: 'Deep, punchy male delivery',
    geminiVoice: 'Fenrir',
    gender: 'male',
    stylePrompt: 'Bold, urgent, energetic breaking news presenter delivering headlines clearly',
    androidRate: 1.04,
    androidPitch: 0.88,
  },
  {
    id: 'cricket-host',
    label: 'Puck · Cricket Host',
    subtitle: 'Exciting sports commentary tone',
    geminiVoice: 'Puck',
    gender: 'male',
    stylePrompt: 'Enthusiastic, lively Indian cricket sports presenter with crisp articulation',
    androidRate: 1.08,
    androidPitch: 1.02,
  },
  {
    id: 'prime-hindi',
    label: 'Orus · Prime Time Male',
    subtitle: 'Firm, confident headline reader',
    geminiVoice: 'Orus',
    gender: 'male',
    stylePrompt: 'Steady, firm, confident prime-time Hindi television news anchor',
    androidRate: 0.97,
    androidPitch: 0.92,
  },
  {
    id: 'bright-host',
    label: 'Aoede · Expressive Female',
    subtitle: 'Bright, engaging broadcast voice',
    geminiVoice: 'Aoede',
    gender: 'female',
    stylePrompt: 'Bright, expressive, engaging female sports and news presenter',
    androidRate: 1.02,
    androidPitch: 1.03,
  },
  {
    id: 'upbeat-sports',
    label: 'Leda · Viral Sports Host',
    subtitle: 'Fresh, upbeat youth energy',
    geminiVoice: 'Leda',
    gender: 'female',
    stylePrompt: 'Fresh, upbeat, clear Indian sports & breaking updates host',
    androidRate: 1.05,
    androidPitch: 1.04,
  },
  {
    id: 'story-warm',
    label: 'Zephyr · Storyteller',
    subtitle: 'Calm narration for 10m videos',
    geminiVoice: 'Zephyr',
    gender: 'female',
    stylePrompt: 'Calm, smooth, expressive documentary storyteller ideal for long-form news',
    androidRate: 0.93,
    androidPitch: 1.0,
  },
];

export type TtsEngineMode = 'studio-hd' | 'studio-fast' | 'free-unlimited';

export interface TtsProgress {
  percent: number;
  statusText: string;
}

export interface GeneratedVoiceoverResult {
  file: File;
  durationSec: number;
  slides: Slide[];
  engine: 'android-native' | 'free-web' | 'gemini-studio' | 'gemini-fast';
  nativeCacheFilename?: string;
}

interface NativeTtsBridge {
  startTtsGeneration?: (
    jobId: string,
    linesJson: string,
    langCode: string,
    preferredGender: string,
    speechRate: number,
    speechPitch: number,
  ) => string;
  getTtsJobStatus?: (jobId: string) => string;
  cancelTtsJob?: (jobId: string) => void;
  readCacheAudioChunk?: (filename: string, offsetBytes: number, lengthBytes: number) => string;
  saveAudioToMusic?: (filename: string, displayTitle: string) => string;
}

function getNativeTtsBridge(): NativeTtsBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as unknown as { NewsCastNative?: NativeTtsBridge }).NewsCastNative;
  return b &&
    typeof b.startTtsGeneration === 'function' &&
    typeof b.getTtsJobStatus === 'function' &&
    typeof b.readCacheAudioChunk === 'function'
    ? b
    : null;
}

export function hasNativeTtsEngine(): boolean {
  return getNativeTtsBridge() !== null;
}

export function isOfflineOldApkForTts(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasNativeTtsEngine()) return false;
  const isCap = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );
  const hasOverride = Boolean((import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim());
  return isCap && !hasOverride;
}

function getApiBase(): string {
  const override = (import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim();
  return override ? override.replace(/\/$/, '') : '';
}

function getTtsEndpoint(): string {
  return `${getApiBase()}/api/audio/tts`;
}

function getFreeTtsEndpoint(): string {
  return `${getApiBase()}/api/audio/tts-free`;
}

async function measureMp3DurationSec(bytes: Uint8Array): Promise<number> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) throw new Error('no ctx');
    const ctx = new AudioCtx();
    try {
      const copy = bytes.slice().buffer;
      const decoded = await ctx.decodeAudioData(copy);
      return Math.max(0.2, decoded.duration);
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    // Google translate_tts MP3 averages ~64 kbps (~8000 bytes/sec)
    return Math.max(0.5, bytes.byteLength / 8000);
  }
}

export function detectScriptLanguage(text: string): TtsLanguageCode {
  return /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'hi-IN';
}

export function estimateSpeechDurationSec(text: string, rate = 1.0): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  // Average Hindi/Indian news narration pace ~122–130 words/min
  const wps = (126 / 60) * Math.max(0.7, Math.min(1.4, rate));
  return words / wps;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const ALL_DIRECTIONS: AnimationDirection[] = [
  'from-left',
  'from-right',
  'from-top',
  'from-bottom',
  'zoom-burst',
  'split-curtain',
  'angle-sweep',
  'typewriter',
];

const FOUR_WAY_DIRECTIONS: AnimationDirection[] = [
  'from-left',
  'from-right',
  'from-top',
  'from-bottom',
];

function pickAnimation(mode: AnimationMode, index: number): AnimationDirection {
  if (mode === 'auto-mix') return ALL_DIRECTIONS[index % ALL_DIRECTIONS.length];
  if (mode === 'four-way') return FOUR_WAY_DIRECTIONS[index % FOUR_WAY_DIRECTIONS.length];
  return mode;
}

function buildSyncedSlidesFromLines(
  lines: string[],
  timings: Array<{ index: number; startSec: number; endSec: number }>,
  totalDurationSec: number,
  animationMode: AnimationMode,
): Slide[] {
  const timingMap = new Map<number, { startSec: number; endSec: number }>();
  for (const t of timings) {
    timingMap.set(t.index, t);
  }
  const now = Date.now();
  const slides: Slide[] = [];
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    const t = timingMap.get(i);
    const nextT = i + 1 < lines.length ? timingMap.get(i + 1) : undefined;
    const startSec = t ? t.startSec : i === 0 ? 0 : (slides.reduce((s, sl) => s + sl.duration, 0));
    const endSec = nextT
      ? nextT.startSec
      : t
        ? (i === lines.length - 1 ? Math.max(t.endSec, totalDurationSec) : t.endSec)
        : Math.max(startSec + 1.5, totalDurationSec);
    const dur = Math.max(0.7, Number((endSec - startSec).toFixed(2)));
    const isBreaking = /ब्रेकिंग|बड़ी खबर|अलर्ट|ताज़ा|breaking|alert|100|century|शतक/i.test(text);
    slides.push({
      id: `tts-${now}-${i}`,
      headline: text,
      body: '',
      tag: isBreaking ? 'ब्रेकिंग न्यूज़' : i === 0 ? 'मुख्य खबर' : 'लाइव अपडेट',
      animation: pickAnimation(animationMode, i),
      layout: isBreaking ? 'breaking' : i % 4 === 2 ? 'lower-third' : 'headline',
      duration: dur,
      mediaMode: 'text',
    });
  }
  return slides;
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function parseWavInfo(bytes: Uint8Array): {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  pcm: Uint8Array;
} | null {
  if (bytes.length < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (off: number, len: number) =>
    String.fromCharCode(...bytes.subarray(off, off + len));
  if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') return null;

  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let pos = 12;

  while (pos + 8 <= bytes.length) {
    const id = ascii(pos, 4);
    const chunkSize = view.getUint32(pos + 4, true);
    if (id === 'fmt ' && pos + 8 + 16 <= bytes.length) {
      channels = Math.max(1, view.getUint16(pos + 10, true));
      sampleRate = Math.max(8000, view.getUint32(pos + 12, true));
      bitsPerSample = Math.max(8, view.getUint16(pos + 22, true));
    } else if (id === 'data') {
      const dataStart = pos + 8;
      const dataEnd = chunkSize > 0 ? Math.min(bytes.length, dataStart + chunkSize) : bytes.length;
      return {
        sampleRate,
        channels,
        bitsPerSample,
        pcm: bytes.subarray(dataStart, dataEnd),
      };
    }
    pos += 8 + chunkSize + (chunkSize & 1);
  }
  return null;
}

function buildWavFile(
  pcmChunks: Uint8Array[],
  sampleRate: number,
  channels: number,
  bitsPerSample: number,
  filename: string,
): File {
  const totalDataBytes = pcmChunks.reduce((sum, c) => sum + c.byteLength, 0);
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);

  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeAscii = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + totalDataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, totalDataBytes, true);

  const parts: BlobPart[] = [header, ...pcmChunks.map((c) => c as BlobPart)];
  return new File(parts, filename, { type: 'audio/wav' });
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Generation cancelled.'));
      return;
    }
    const id = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(id);
        reject(new Error('Generation cancelled.'));
      },
      { once: true },
    );
  });
}

/**
 * Generates an 8–10+ minute broadcast voiceover directly from the script.
 * - Inside updated Android APK: uses free, unlimited, offline-capable Google Text-to-Speech
 *   via `window.NewsCastNative`, stitching every line into one WAV with exact timestamps.
 * - On Live Web App / PWA: uses `/api/audio/tts` (Gemini Studio HD Voice), stitching
 *   multi-minute WAV chunks seamlessly into one downloadable audio file.
 */
export async function generateVoiceoverFromScript(params: {
  script: string;
  voicePreset: TtsVoicePreset;
  language: TtsLanguageCode;
  speedMultiplier: number;
  animationMode: AnimationMode;
  engineMode?: TtsEngineMode;
  customStyle?: string;
  onProgress?: (p: TtsProgress) => void;
  signal?: AbortSignal;
}): Promise<GeneratedVoiceoverResult> {
  const {
    script,
    voicePreset,
    language,
    speedMultiplier,
    animationMode,
    engineMode = 'studio-hd',
    customStyle,
    onProgress,
    signal,
  } = params;
  const lines = splitExactScriptLines(script);
  if (lines.length === 0) {
    throw new Error('Pehle apni script likhein ya paste karein.');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outFilename = `newscast-voice-${stamp}.wav`;

  // 1) Inside updated Android APK: Free unlimited native Google TTS
  const bridge = getNativeTtsBridge();
  if (bridge && bridge.startTtsGeneration && bridge.getTtsJobStatus && bridge.readCacheAudioChunk) {
    const jobId = `voice_${Date.now()}`;
    const effRate = Math.max(0.7, Math.min(1.4, voicePreset.androidRate * speedMultiplier));
    const startRaw = bridge.startTtsGeneration(
      jobId,
      JSON.stringify(lines),
      language,
      voicePreset.gender,
      effRate,
      voicePreset.androidPitch,
    );
    const startRes = JSON.parse(startRaw || '{}') as { ok?: boolean; error?: string };
    if (!startRes.ok) {
      throw new Error(startRes.error || 'Could not start phone voice engine.');
    }

    onProgress?.({ percent: 3, statusText: 'Free voice engine ready ho raha hoon…' });

    let finalStatus: {
      done?: boolean;
      ok?: boolean;
      percent?: number;
      statusText?: string;
      filename?: string;
      totalBytes?: number;
      totalDuration?: number;
      timings?: Array<{ index: number; startSec: number; endSec: number }>;
      error?: string;
    } = {};

    while (true) {
      if (signal?.aborted) {
        bridge.cancelTtsJob?.(jobId);
        throw new Error('Voice generation cancel ho gaya.');
      }
      await sleep(320, signal);
      const raw = bridge.getTtsJobStatus(jobId);
      try {
        finalStatus = JSON.parse(raw || '{}');
      } catch {
        continue;
      }
      if (!finalStatus.done) {
        onProgress?.({
          percent: Math.min(94, Number(finalStatus.percent) || 5),
          statusText: finalStatus.statusText || 'Voice bana raha hoon…',
        });
        continue;
      }
      break;
    }

    if (!finalStatus.ok || !finalStatus.filename || !finalStatus.totalBytes) {
      throw new Error(finalStatus.error || 'Voice audio nahi ban paya.');
    }

    onProgress?.({ percent: 96, statusText: 'Audio track load kar raha hoon…' });

    // Read generated WAV back in safe 768 KB base64 chunks
    const totalBytes = finalStatus.totalBytes;
    const CHUNK_BYTES = 768 * 1024;
    const parts: BlobPart[] = [];
    for (let offset = 0; offset < totalBytes; offset += CHUNK_BYTES) {
      const b64 = bridge.readCacheAudioChunk(finalStatus.filename, offset, CHUNK_BYTES);
      if (!b64) break;
      parts.push(base64ToUint8(b64) as BlobPart);
    }
    const file = new File(parts, outFilename, { type: 'audio/wav' });
    const durationSec = Number(finalStatus.totalDuration) || Math.max(1, lines.length * 3);
    const slides = buildSyncedSlidesFromLines(
      lines,
      Array.isArray(finalStatus.timings) ? finalStatus.timings : [],
      durationSec,
      animationMode,
    );

    onProgress?.({ percent: 100, statusText: 'Free voiceover ready!' });
    return {
      file,
      durationSec,
      slides,
      engine: 'android-native',
      nativeCacheFilename: finalStatus.filename,
    };
  }

  // 2) Older APK without native TTS
  if (isOfflineOldApkForTts()) {
    throw new Error(
      'Yeh purana APK version hai. Free unlimited 10-min Audio Generator ke liye updated NewsCast-Studio.apk install karein ya Chrome web link kholein.',
    );
  }

  // 3) Live Web App / PWA
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Internet connection required to generate voice audio.');
  }

  // 3A) Free Unlimited Hindi/English Voice (zero 429 limits, supports 8–15+ min smoothly!)
  if (engineMode === 'free-unlimited') {
    const groups: Array<{ lineIndices: number[]; text: string }> = [];
    let curIndices: number[] = [];
    let curChars = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (curIndices.length > 0 && curChars + line.length > 1500) {
        groups.push({
          lineIndices: curIndices,
          text: curIndices.map((idx) => lines[idx]).join(' '),
        });
        curIndices = [];
        curChars = 0;
      }
      curIndices.push(i);
      curChars += line.length + 1;
    }
    if (curIndices.length > 0) {
      groups.push({
        lineIndices: curIndices,
        text: curIndices.map((idx) => lines[idx]).join(' '),
      });
    }

    const endpoint = getFreeTtsEndpoint();
    const mp3Parts: BlobPart[] = [];
    let totalDurationSec = 0;
    const lineTimings: Array<{ index: number; startSec: number; endSec: number }> = [];

    for (let g = 0; g < groups.length; g++) {
      if (signal?.aborted) throw new Error('Voice generation cancel ho gaya.');
      const grp = groups[g];

      onProgress?.({
        percent: Math.round((g / groups.length) * 94) + 3,
        statusText:
          groups.length > 1
            ? `Free voice ban rahi hai (${g + 1}/${groups.length})…`
            : 'Free unlimited voice ban rahi hai…',
      });

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          text: grp.text,
          language,
        }),
      });

      if (!resp.ok) {
        let msg = `Free voice generation failed (${resp.status}).`;
        try {
          const err = (await resp.json()) as { error?: string };
          if (err?.error) msg = err.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const data = (await resp.json()) as { audioBase64?: string };
      if (!data.audioBase64) {
        throw new Error('Server did not return free audio data.');
      }

      const mp3Bytes = base64ToUint8(data.audioBase64);
      const chunkDur = await measureMp3DurationSec(mp3Bytes);
      mp3Parts.push(mp3Bytes as BlobPart);

      const grpTotalChars = Math.max(
        1,
        grp.lineIndices.reduce((s, idx) => s + lines[idx].length, 0),
      );
      let cursorSec = totalDurationSec;
      for (const idx of grp.lineIndices) {
        const share = (lines[idx].length / grpTotalChars) * chunkDur;
        lineTimings.push({
          index: idx,
          startSec: cursorSec,
          endSec: cursorSec + share,
        });
        cursorSec += share;
      }
      totalDurationSec += chunkDur;
    }

    const mp3Name = `newscast-voice-${stamp}.mp3`;
    const file = new File(mp3Parts, mp3Name, { type: 'audio/mpeg' });
    const slides = buildSyncedSlidesFromLines(lines, lineTimings, totalDurationSec, animationMode);

    onProgress?.({ percent: 100, statusText: 'Free voiceover ready!' });
    return {
      file,
      durationSec: totalDurationSec,
      slides,
      engine: 'free-web',
    };
  }

  // 3B) Studio AI Voice (`POST /api/audio/tts`) — HD flagship or Fast long-form tier
  const requestedQuality: 'hd' | 'fast' = engineMode === 'studio-fast' ? 'fast' : 'hd';
  const baseStyle = customStyle?.trim() ? customStyle.trim() : voicePreset.stylePrompt;
  const finalStyle =
    speedMultiplier > 1.07
      ? `${baseStyle}, slightly brisk energetic pace`
      : speedMultiplier < 0.93
        ? `${baseStyle}, slightly slower clear measured pace`
        : baseStyle;

  const groups: Array<{ lineIndices: number[]; text: string }> = [];
  let curIndices: number[] = [];
  let curWords = 0;
  let curChars = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const w = countWords(line);
    if (curIndices.length > 0 && (curWords + w > 220 || curChars + line.length > 2200)) {
      groups.push({
        lineIndices: curIndices,
        text: curIndices.map((idx) => lines[idx]).join(' '),
      });
      curIndices = [];
      curWords = 0;
      curChars = 0;
    }
    curIndices.push(i);
    curWords += w;
    curChars += line.length + 1;
  }
  if (curIndices.length > 0) {
    groups.push({
      lineIndices: curIndices,
      text: curIndices.map((idx) => lines[idx]).join(' '),
    });
  }

  const endpoint = getTtsEndpoint();
  const pcmChunks: Uint8Array[] = [];
  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let byteRate = sampleRate * 2;
  let totalPcmBytes = 0;
  let lastUsedTier: 'hd' | 'fast' = requestedQuality;
  const lineTimings: Array<{ index: number; startSec: number; endSec: number }> = [];

  for (let g = 0; g < groups.length; g++) {
    if (signal?.aborted) throw new Error('Voice generation cancel ho gaya.');
    const grp = groups[g];

    const modeLabel = requestedQuality === 'hd' ? 'HD Studio Voice' : 'Fast Studio Voice';
    onProgress?.({
      percent: Math.round((g / groups.length) * 94) + 3,
      statusText:
        groups.length > 1
          ? `${modeLabel} ban rahi hai (${g + 1}/${groups.length})…`
          : `${modeLabel} ban rahi hai…`,
    });

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        text: grp.text,
        voice: voicePreset.geminiVoice,
        language,
        quality: requestedQuality,
        style: finalStyle,
      }),
    });

    if (!resp.ok) {
      let msg = `Voice generation failed (${resp.status}).`;
      try {
        const err = (await resp.json()) as { error?: string };
        if (err?.error) msg = err.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }

    const data = (await resp.json()) as { audioBase64?: string; usedTier?: 'hd' | 'fast' };
    if (!data.audioBase64) {
      throw new Error('Server did not return audio data.');
    }
    if (data.usedTier) {
      lastUsedTier = data.usedTier;
    }

    const wavBytes = base64ToUint8(data.audioBase64);
    const parsed = parseWavInfo(wavBytes);
    if (!parsed || parsed.pcm.length === 0) {
      throw new Error('Invalid audio format returned by voice server.');
    }

    if (g === 0) {
      sampleRate = parsed.sampleRate;
      channels = parsed.channels;
      bitsPerSample = parsed.bitsPerSample;
      byteRate = Math.max(1, sampleRate * channels * (bitsPerSample / 8));
    }

    const chunkStartSec = totalPcmBytes / byteRate;
    pcmChunks.push(parsed.pcm);
    totalPcmBytes += parsed.pcm.length;
    const chunkSpeechDur = parsed.pcm.length / byteRate;

    const grpTotalChars = Math.max(
      1,
      grp.lineIndices.reduce((s, idx) => s + lines[idx].length, 0),
    );
    let cursorSec = chunkStartSec;
    for (const idx of grp.lineIndices) {
      const share = (lines[idx].length / grpTotalChars) * chunkSpeechDur;
      lineTimings.push({
        index: idx,
        startSec: cursorSec,
        endSec: cursorSec + share,
      });
      cursorSec += share;
    }

    // Add 260ms natural breath pause + gentle RPM cooldown between Studio chunks
    if (g < groups.length - 1) {
      const frameAlign = Math.max(1, channels * (bitsPerSample / 8));
      const silBytes = Math.floor((byteRate * 0.26) / frameAlign) * frameAlign;
      pcmChunks.push(new Uint8Array(silBytes));
      totalPcmBytes += silBytes;
      await sleep(3600, signal);
    }
  }

  const file = buildWavFile(pcmChunks, sampleRate, channels, bitsPerSample, outFilename);
  const durationSec = totalPcmBytes / byteRate;
  const slides = buildSyncedSlidesFromLines(lines, lineTimings, durationSec, animationMode);

  onProgress?.({
    percent: 100,
    statusText: lastUsedTier === 'hd' ? 'HD Studio Voice ready!' : 'Fast Studio Voice ready!',
  });
  return {
    file,
    durationSec,
    slides,
    engine: lastUsedTier === 'hd' ? 'gemini-studio' : 'gemini-fast',
  };
}

/**
 * Generates a short 1-sentence sample preview for testing a voice preset or engine
 * before generating a full 8–10 minute broadcast script.
 */
export async function previewVoiceSample(params: {
  voicePreset: TtsVoicePreset;
  language: TtsLanguageCode;
  engineMode: TtsEngineMode;
  customStyle?: string;
}): Promise<Blob> {
  const { voicePreset, language, engineMode, customStyle } = params;
  const sampleText =
    language === 'hi-IN'
      ? 'नमस्कार! ब्रेकिंग न्यूज़ में आपका स्वागत है। आज की सबसे बड़ी खबर सामने आई है।'
      : 'Welcome to Breaking News! Here is the biggest headline of the day.';

  if (engineMode === 'free-unlimited') {
    const resp = await fetch(getFreeTtsEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: sampleText, language }),
    });
    if (!resp.ok) {
      let msg = `Preview failed (${resp.status}).`;
      try {
        const err = (await resp.json()) as { error?: string };
        if (err?.error) msg = err.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const data = (await resp.json()) as { audioBase64?: string };
    if (!data.audioBase64) throw new Error('No sample audio returned.');
    return new Blob([base64ToUint8(data.audioBase64) as BlobPart], { type: 'audio/mpeg' });
  }

  const resp = await fetch(getTtsEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: sampleText,
      voice: voicePreset.geminiVoice,
      language,
      quality: engineMode === 'studio-fast' ? 'fast' : 'hd',
      style: customStyle?.trim() ? customStyle.trim() : voicePreset.stylePrompt,
    }),
  });
  if (!resp.ok) {
    let msg = `Preview failed (${resp.status}).`;
    try {
      const err = (await resp.json()) as { error?: string };
      if (err?.error) msg = err.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const data = (await resp.json()) as { audioBase64?: string };
  if (!data.audioBase64) throw new Error('No sample audio returned.');
  return new Blob([base64ToUint8(data.audioBase64) as BlobPart], { type: 'audio/wav' });
}

/**
 * Inside updated Android APK, saves the generated voiceover straight to
 * `Music/NewsCast-Studio/` via MediaStore so users can reuse it anywhere.
 */
export function saveGeneratedAudioToAndroidMusic(
  nativeCacheFilename: string,
  displayTitle: string,
): string | null {
  const bridge = getNativeTtsBridge();
  if (!bridge || typeof bridge.saveAudioToMusic !== 'function') return null;
  const raw = bridge.saveAudioToMusic(nativeCacheFilename, displayTitle);
  const parsed = JSON.parse(raw || '{}') as {
    ok?: boolean;
    displayPath?: string;
    error?: string;
  };
  if (!parsed.ok) {
    throw new Error(parsed.error || 'Could not save audio to Music folder.');
  }
  return parsed.displayPath || `Music/NewsCast-Studio/${displayTitle}`;
}
