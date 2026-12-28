import { AnimationDirection, AnimationMode, Slide } from '../types';

export interface TranscribedSegment {
  startSec: number;
  endSec: number;
  text: string;
}

export interface TranscribeProgress {
  chunkIndex: number;
  totalChunks: number;
  percent: number;
  statusText: string;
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

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/**
 * Downsamples a slice of a decoded AudioBuffer to lightweight 16kHz mono 16-bit PCM WAV
 * so even 5–10 minute audio tracks upload cleanly in small chunks (~2.4 MB per 75s chunk).
 */
export function encodeChunkToWavBase64(
  audioBuffer: AudioBuffer,
  startSec: number,
  endSec: number,
  targetRate = 16000,
): string {
  const srcRate = audioBuffer.sampleRate;
  const numChannels = audioBuffer.numberOfChannels;
  const srcStart = Math.max(0, Math.floor(startSec * srcRate));
  const srcEnd = Math.min(audioBuffer.length, Math.ceil(endSec * srcRate));
  const srcLen = Math.max(1, srcEnd - srcStart);
  const outLen = Math.max(1, Math.round((srcLen / srcRate) * targetRate));

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  const dataByteLen = outLen * 2;
  const wavBuffer = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(wavBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLen, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLen, true);

  const ratio = srcLen / outLen;
  let offset = 44;
  for (let i = 0; i < outLen; i++) {
    const srcPos = srcStart + i * ratio;
    const idx0 = Math.min(audioBuffer.length - 1, Math.floor(srcPos));
    const idx1 = Math.min(audioBuffer.length - 1, idx0 + 1);
    const frac = srcPos - idx0;

    let sample = 0;
    for (let c = 0; c < numChannels; c++) {
      const ch = channels[c];
      sample += ch[idx0] + (ch[idx1] - ch[idx0]) * frac;
    }
    sample /= numChannels;
    if (sample > 1) sample = 1;
    else if (sample < -1) sample = -1;
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  return uint8ToBase64(new Uint8Array(wavBuffer));
}

function getTranscribeEndpoint(): string {
  const override = (import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim();
  if (override) {
    return `${override.replace(/\/$/, '')}/api/audio/transcribe-hindi`;
  }
  return '/api/audio/transcribe-hindi';
}

export function isOfflineStandaloneApk(): boolean {
  if (typeof window === 'undefined') return false;
  const isCap = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );
  const hasOverride = Boolean((import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim());
  return isCap && !hasOverride;
}

/**
 * Splits uploaded audio into 75-second mono WAV chunks, transcribes each chunk
 * into exact timestamped Hindi Devanagari text via `/api/audio/transcribe-hindi`,
 * and returns broadcast Slides locked directly to the spoken timeline.
 */
export async function transcribeAudioToHindiSlides(
  audioBuffer: AudioBuffer,
  animationMode: AnimationMode,
  onProgress?: (p: TranscribeProgress) => void,
): Promise<{ script: string; slides: Slide[] }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Internet connection required to transcribe audio into Hindi text.');
  }

  if (isOfflineStandaloneApk()) {
    throw new Error(
      'Audio-to-Hindi transcription needs the online web app. Open the live NewsCast Studio web link in Chrome to transcribe Hindi audio.',
    );
  }

  const totalDuration = Math.max(0.5, audioBuffer.duration);
  const chunkSec = 75;
  const totalChunks = Math.max(1, Math.ceil(totalDuration / chunkSec));
  const endpoint = getTranscribeEndpoint();

  const rawSegments: Array<{ startSec: number; text: string }> = [];

  for (let i = 0; i < totalChunks; i++) {
    const startSec = i * chunkSec;
    const endSec = Math.min(totalDuration, (i + 1) * chunkSec);
    const dur = Math.max(0.5, endSec - startSec);

    onProgress?.({
      chunkIndex: i + 1,
      totalChunks,
      percent: Math.round((i / totalChunks) * 100),
      statusText:
        totalChunks > 1
          ? `Audio sun raha hoon (${i + 1}/${totalChunks})…`
          : 'Audio se Hindi text likh raha hoon…',
    });

    const audioBase64 = encodeChunkToWavBase64(audioBuffer, startSec, endSec, 16000);
    let resp: Response;
    try {
      resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: 'audio/wav',
          chunkDurationSec: dur,
        }),
      });
    } catch {
      throw new Error(
        'Could not reach transcription server. Please make sure you are online and try again.',
      );
    }

    if (!resp.ok) {
      let message = `Transcription failed (${resp.status}).`;
      try {
        const errJson = (await resp.json()) as { error?: string };
        if (errJson?.error) message = errJson.error;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(message);
    }

    const data = (await resp.json()) as {
      segments?: Array<{ offsetSec: number; text: string }>;
    };
    const chunkSegs = Array.isArray(data.segments) ? data.segments : [];
    for (const seg of chunkSegs) {
      const cleaned = (seg.text || '').trim();
      if (!cleaned) continue;
      rawSegments.push({
        startSec: Math.max(0, Math.min(totalDuration - 0.3, startSec + (Number(seg.offsetSec) || 0))),
        text: cleaned,
      });
    }
  }

  if (rawSegments.length === 0) {
    throw new Error('Could not detect clear speech in this audio. Please try another recording.');
  }

  // Sort chronologically and ensure strictly positive durations
  rawSegments.sort((a, b) => a.startSec - b.startSec);
  const timed: TranscribedSegment[] = [];
  for (let i = 0; i < rawSegments.length; i++) {
    const start = i === 0 ? 0 : Math.max(timed[timed.length - 1].startSec + 0.8, rawSegments[i].startSec);
    if (start >= totalDuration - 0.25) break;
    const nextStart =
      i + 1 < rawSegments.length
        ? Math.max(start + 0.8, rawSegments[i + 1].startSec)
        : totalDuration;
    timed.push({
      startSec: start,
      endSec: Math.min(totalDuration, nextStart),
      text: rawSegments[i].text,
    });
  }
  if (timed.length > 0) {
    timed[timed.length - 1].endSec = totalDuration;
  }

  const now = Date.now();
  const slides: Slide[] = timed.map((seg, idx) => {
    const dur = Math.max(0.8, Number((seg.endSec - seg.startSec).toFixed(2)));
    const isBreaking = /ब्रेकिंग|बड़ी खबर|अलर्ट|ताज़ा|अहम|चौंकाने/.test(seg.text);
    const words = seg.text.split(/\s+/);
    // Keep concise headline & optional body split so text stays big & crisp on mobile
    const headline = words.length > 10 ? words.slice(0, 9).join(' ') : seg.text;
    const body = words.length > 10 ? words.slice(9).join(' ') : '';
    return {
      id: `hi-tr-${now}-${idx}`,
      headline,
      body,
      tag: isBreaking ? 'ब्रेकिंग न्यूज़' : idx === 0 ? 'मुख्य खबर' : 'ताज़ा अपडेट',
      animation: pickAnimation(animationMode, idx),
      layout: isBreaking ? 'breaking' : idx % 4 === 2 ? 'lower-third' : 'headline',
      duration: dur,
      mediaMode: 'text',
    };
  });

  const script = timed
    .map((s) => s.text)
    .join('\n\n');

  onProgress?.({
    chunkIndex: totalChunks,
    totalChunks,
    percent: 100,
    statusText: `${slides.length} Hindi slides synced!`,
  });

  return { script, slides };
}
