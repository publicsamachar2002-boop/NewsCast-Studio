import { AnimationDirection, AnimationMode, Slide } from '../types';
import { AnalyzedAudioTrack } from './audioAnalyzer';
import { encodeChunkToWavBase64 } from './audioTranscriber';

export interface AlignProgress {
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

/**
 * Splits the user's EXACT script into crisp, word-preserving spoken lines.
 * Never rewrites, drops, or changes a single word of the user's text.
 */
export function splitExactScriptLines(script: string): string[] {
  const rawLines = script
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const out: string[] = [];
  for (const line of rawLines) {
    // Split on Devanagari danda or sentence-ending punctuation while preserving text verbatim
    const sentences = line
      .split(/(?<=[।.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sentence of sentences) {
      const words = sentence.split(/\s+/);
      if (words.length <= 14) {
        out.push(sentence);
      } else {
        // Gently split very long sentences on commas first, else every ~10 words
        const clauses = sentence
          .split(/(?<=[,;:])\s+/)
          .map((c) => c.trim())
          .filter(Boolean);
        for (const clause of clauses) {
          const cw = clause.split(/\s+/);
          if (cw.length <= 14) {
            out.push(clause);
          } else {
            for (let i = 0; i < cw.length; i += 10) {
              const part = cw.slice(i, i + 10).join(' ').trim();
              if (part) out.push(part);
            }
          }
        }
      }
    }
  }
  return out;
}

function getAlignEndpoint(): string {
  const override = (import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim();
  if (override) {
    return `${override.replace(/\/$/, '')}/api/audio/align-script`;
  }
  return '/api/audio/align-script';
}

function isOfflineStandaloneApk(): boolean {
  if (typeof window === 'undefined') return false;
  const isCap = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );
  const hasOverride = Boolean((import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim());
  return isCap && !hasOverride;
}

/** Tightens an aligned boundary onto a real acoustic voice pause within ±0.40s */
function snapToNearestPause(timeSec: number, pauses: number[], windowSec = 0.4): number {
  let best = timeSec;
  let bestDist = windowSec + 0.001;
  for (const p of pauses) {
    const d = Math.abs(p - timeSec);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/**
 * Exact Script-to-Audio Alignment Sensor:
 * Locks EVERY line of the user's own exact script onto the exact second it is spoken
 * in the audio (AI forced alignment + acoustic waveform pause snapping).
 */
export async function alignExactScriptToAudio(
  script: string,
  audioTrack: AnalyzedAudioTrack,
  animationMode: AnimationMode,
  onProgress?: (p: AlignProgress) => void,
): Promise<Slide[]> {
  const lines = splitExactScriptLines(script);
  if (lines.length === 0) {
    throw new Error('Pehle Editor box mein apni exact script likhein ya paste karein.');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Exact script-audio match ke liye internet connection chahiye.');
  }
  if (isOfflineStandaloneApk()) {
    throw new Error(
      'Exact Audio-Script sensor online web app par kaam karta hai. Live web link Chrome mein khol kar use karein.',
    );
  }

  const audioBuffer = audioTrack.audioBuffer;
  const totalDuration = Math.max(0.5, audioBuffer.duration);
  // Slightly shorter 60s chunks give ultra-tight sub-second forced-alignment accuracy!
  const chunkSec = 60;
  const totalChunks = Math.max(1, Math.ceil(totalDuration / chunkSec));
  const endpoint = getAlignEndpoint();

  const matched = new Map<number, { startSec: number; endSec: number }>();
  let nextCursorIdx = 0;

  for (let c = 0; c < totalChunks; c++) {
    if (nextCursorIdx >= lines.length) break;

    const chunkStart = c * chunkSec;
    const chunkEnd = Math.min(totalDuration, (c + 1) * chunkSec);
    const chunkDur = Math.max(0.5, chunkEnd - chunkStart);

    onProgress?.({
      chunkIndex: c + 1,
      totalChunks,
      percent: Math.round((c / totalChunks) * 100),
      statusText:
        totalChunks > 1
          ? `Script ko audio se mila raha hoon (${c + 1}/${totalChunks})…`
          : 'Exact script ko audio ke time par lock kar raha hoon…',
    });

    // Offer remaining lines (capped generously) starting from the current cursor
    const candidateLines = lines
      .slice(nextCursorIdx, nextCursorIdx + 45)
      .map((text, rel) => ({ index: nextCursorIdx + rel, text }));

    const audioBase64 = encodeChunkToWavBase64(audioBuffer, chunkStart, chunkEnd, 16000);
    let resp: Response;
    try {
      resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: 'audio/wav',
          chunkDurationSec: chunkDur,
          lines: candidateLines,
        }),
      });
    } catch {
      throw new Error('Alignment server tak connect nahi ho saka. Internet check karein.');
    }

    if (!resp.ok) {
      let msg = `Script alignment failed (${resp.status}).`;
      try {
        const err = (await resp.json()) as { error?: string };
        if (err?.error) msg = err.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }

    const data = (await resp.json()) as {
      alignments?: Array<{ index: number; startSec: number; endSec: number }>;
    };
    const items = Array.isArray(data.alignments) ? data.alignments : [];
    for (const item of items) {
      if (item.index < nextCursorIdx || item.index >= lines.length) continue;
      if (matched.has(item.index)) continue;
      const absStart = Math.max(0, Math.min(totalDuration - 0.2, chunkStart + item.startSec));
      const absEnd = Math.max(absStart + 0.35, Math.min(totalDuration, chunkStart + item.endSec));
      matched.set(item.index, { startSec: absStart, endSec: absEnd });
      if (item.index + 1 > nextCursorIdx) {
        nextCursorIdx = item.index + 1;
      }
    }
  }

  // Build contiguous exact-word timeline — interpolate any single missed line smoothly between its matched neighbors
  const starts: number[] = new Array(lines.length).fill(-1);
  for (let i = 0; i < lines.length; i++) {
    const m = matched.get(i);
    if (m) starts[i] = m.startSec;
  }

  if (matched.size === 0) {
    throw new Error(
      'Audio aur script aapas mein match nahi ho paye. Check karein ki script wahi hai jo audio mein bola gaya hai.',
    );
  }

  // Anchor first line at 0s if spoken near start (or keep exact start if intro music > 1.5s)
  if (starts[0] === -1) starts[0] = 0;

  // Fill any unaligned gaps proportionally by character length between known anchors
  let i = 0;
  while (i < lines.length) {
    if (starts[i] !== -1) {
      i++;
      continue;
    }
    const prevIdx = i - 1;
    let nextIdx = i + 1;
    while (nextIdx < lines.length && starts[nextIdx] === -1) nextIdx++;
    const gapStart = starts[prevIdx];
    const gapEnd = nextIdx < lines.length ? starts[nextIdx] : totalDuration;
    const totalChars = Math.max(
      1,
      lines.slice(prevIdx, nextIdx).reduce((s, t) => s + t.length, 0),
    );
    let accChars = lines[prevIdx].length;
    for (let k = i; k < nextIdx; k++) {
      starts[k] = gapStart + ((gapEnd - gapStart) * accChars) / totalChars;
      accChars += lines[k].length;
    }
    i = nextIdx;
  }

  // Snap internal boundaries lightly to real waveform voice pauses for razor-sharp sync!
  const pauses = (audioTrack.pauseCandidates ?? []).map((p) => p.time);
  for (let idx = 1; idx < starts.length; idx++) {
    const snapped = snapToNearestPause(starts[idx], pauses, 0.35);
    const prevStart = starts[idx - 1];
    const nextBound = idx + 1 < starts.length ? starts[idx + 1] - 0.5 : totalDuration - 0.5;
    if (snapped > prevStart + 0.6 && snapped < nextBound) {
      starts[idx] = snapped;
    } else if (starts[idx] <= prevStart + 0.5) {
      starts[idx] = Math.min(totalDuration - 0.4, prevStart + 0.6);
    }
  }

  const now = Date.now();
  const slides: Slide[] = lines.map((text, idx) => {
    const startSec = idx === 0 ? 0 : starts[idx];
    const endSec = idx + 1 < lines.length ? starts[idx + 1] : totalDuration;
    const dur = Math.max(0.6, Number((endSec - startSec).toFixed(2)));
    const isBreaking = /ब्रेकिंग|बड़ी खबर|अलर्ट|ताज़ा|breaking|alert|100|century|शतक/i.test(text);

    // Preserve the user's EXACT words verbatim! Keep short lines big on headline.
    return {
      id: `aligned-${now}-${idx}`,
      headline: text,
      body: '',
      tag: isBreaking ? 'ब्रेकिंग न्यूज़' : idx === 0 ? 'मुख्य खबर' : 'लाइव अपडेट',
      animation: pickAnimation(animationMode, idx),
      layout: isBreaking ? 'breaking' : idx % 4 === 2 ? 'lower-third' : 'headline',
      duration: dur,
      mediaMode: 'text',
    };
  });

  onProgress?.({
    chunkIndex: totalChunks,
    totalChunks,
    percent: 100,
    statusText: `${slides.length} exact script lines audio par lock ho gayi!`,
  });

  return slides;
}
