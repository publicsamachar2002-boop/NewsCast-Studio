export type AudioSyncMode = 'pauses' | 'beats' | 'even';
export type AudioSensitivity = 'low' | 'medium' | 'high';

export interface AnalyzedAudioTrack {
  fileName: string;
  objectUrl: string;
  duration: number;
  sampleRate: number;
  channels: number;
  waveformPeaks: number[]; // ~220 bars normalized 0..1
  energyEnvelope: number[]; // 10 samples/sec normalized 0..1
  envelopeRate: number; // samples per second (10)
  audioBuffer: AudioBuffer;
  pauseCandidates: { time: number; strength: number }[];
  beatCandidates: { time: number; strength: number }[];
}

const ENVELOPE_RATE = 10; // 100ms resolution
const WAVEFORM_BARS = 220;

export async function analyzeAudioFile(file: File): Promise<AnalyzedAudioTrack> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    throw new Error('Your browser does not support Web Audio decoding.');
  }

  const ctx = new AudioCtx();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    void ctx.close();
  }

  const duration = Math.max(0.5, audioBuffer.duration);
  const sampleRate = audioBuffer.sampleRate;
  const channels = audioBuffer.numberOfChannels;
  const totalSamples = audioBuffer.length;

  // Mix down to mono array efficiently using first 2 channels max
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = channels > 1 ? audioBuffer.getChannelData(1) : null;

  // 1) Downsample waveform peaks for timeline visualization
  const waveformPeaks: number[] = new Array(WAVEFORM_BARS);
  const blockSize = Math.max(1, Math.floor(totalSamples / WAVEFORM_BARS));
  let maxPeak = 0.0001;
  for (let b = 0; b < WAVEFORM_BARS; b++) {
    const start = b * blockSize;
    const end = Math.min(totalSamples, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 256));
    let peak = 0;
    for (let i = start; i < end; i += step) {
      const s = ch1 ? (Math.abs(ch0[i]) + Math.abs(ch1[i])) * 0.5 : Math.abs(ch0[i]);
      if (s > peak) peak = s;
    }
    waveformPeaks[b] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }
  for (let b = 0; b < WAVEFORM_BARS; b++) {
    waveformPeaks[b] = Math.min(1, waveformPeaks[b] / maxPeak);
  }

  // 2) Compute 10Hz RMS energy envelope for pause & beat tracking + reactive FX
  const frameCount = Math.max(1, Math.ceil(duration * ENVELOPE_RATE));
  const frameLen = Math.max(1, Math.floor(sampleRate / ENVELOPE_RATE));
  const energyEnvelope: number[] = new Array(frameCount);
  let maxRms = 0.0001;

  for (let f = 0; f < frameCount; f++) {
    const start = f * frameLen;
    const end = Math.min(totalSamples, start + frameLen);
    const step = Math.max(1, Math.floor((end - start) / 220));
    let sumSq = 0;
    let count = 0;
    for (let i = start; i < end; i += step) {
      const v = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      sumSq += v * v;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    energyEnvelope[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  for (let f = 0; f < frameCount; f++) {
    energyEnvelope[f] = Math.min(1, energyEnvelope[f] / maxRms);
  }

  // Adaptive average/median noise floor
  const sorted = [...energyEnvelope].sort((a, b) => a - b);
  const medianEnergy = sorted[Math.floor(sorted.length * 0.5)] ?? 0.2;
  const silenceFloor = Math.max(0.06, Math.min(0.28, medianEnergy * 0.58));

  // 3) Detect speech pauses -> phrase onset candidates
  const pauseCandidates: { time: number; strength: number }[] = [];
  let inSilence = false;
  let silenceStart = 0;
  let minDip = 1;

  for (let f = 2; f < frameCount - 2; f++) {
    const e = energyEnvelope[f];
    if (e < silenceFloor) {
      if (!inSilence) {
        inSilence = true;
        silenceStart = f;
        minDip = e;
      } else if (e < minDip) {
        minDip = e;
      }
    } else if (inSilence) {
      const silenceLenFrames = f - silenceStart;
      // Only consider pauses >= 200ms (2 frames)
      if (silenceLenFrames >= 2) {
        const cueTime = f / ENVELOPE_RATE; // Right when voice resumes!
        const strength = silenceLenFrames * (1 - minDip);
        pauseCandidates.push({ time: cueTime, strength });
      }
      inSilence = false;
    }
  }

  // 4) Detect energetic beat/onset spikes for music & fast reels
  const beatCandidates: { time: number; strength: number }[] = [];
  for (let f = 2; f < frameCount - 2; f++) {
    const prevAvg = (energyEnvelope[f - 1] + energyEnvelope[f - 2]) * 0.5;
    const rise = energyEnvelope[f] - prevAvg;
    const isPeak = energyEnvelope[f] >= energyEnvelope[f - 1] && energyEnvelope[f] >= energyEnvelope[f + 1];
    if (isPeak && rise > 0.14 && energyEnvelope[f] > 0.28) {
      beatCandidates.push({
        time: f / ENVELOPE_RATE,
        strength: rise * 1.6 + energyEnvelope[f] * 0.4,
      });
    }
  }

  const objectUrl = URL.createObjectURL(file);

  return {
    fileName: file.name,
    objectUrl,
    duration,
    sampleRate,
    channels,
    waveformPeaks,
    energyEnvelope,
    envelopeRate: ENVELOPE_RATE,
    audioBuffer,
    pauseCandidates,
    beatCandidates,
  };
}

/**
 * Selects exact cue timestamps to split `slideCount` slides seamlessly across `audio.duration`.
 * Zero AI — purely deterministic waveform energy/pause/beat tracking.
 */
export function computeSyncedCuePoints(
  slideCount: number,
  track: AnalyzedAudioTrack,
  mode: AudioSyncMode,
  sensitivity: AudioSensitivity,
): number[] {
  const count = Math.max(1, slideCount);
  if (count === 1) return [0];

  const dur = track.duration;
  const neededSplits = count - 1;

  if (mode === 'even') {
    return Array.from({ length: neededSplits }, (_, i) => ((i + 1) * dur) / count);
  }

  const candidates = mode === 'pauses' ? track.pauseCandidates : track.beatCandidates;
  const minGap =
    sensitivity === 'high'
      ? Math.max(0.8, (dur / count) * 0.3)
      : sensitivity === 'medium'
        ? Math.max(1.2, (dur / count) * 0.48)
        : Math.max(1.8, (dur / count) * 0.62);

  // Snap target ideal positions to the strongest nearby detected cue!
  const chosen: number[] = [];
  const usedIndices = new Set<number>();

  for (let i = 1; i <= neededSplits; i++) {
    const idealTime = (i * dur) / count;
    const prevBound = i === 1 ? 0.5 : chosen[chosen.length - 1] + minGap * 0.65;
    const remainingSplits = neededSplits - i;
    const maxBound = dur - 0.6 - remainingSplits * minGap * 0.5;
    const searchWindow = Math.max(1.5, (dur / count) * (sensitivity === 'high' ? 0.62 : 0.48));

    let bestIdx = -1;
    let bestScore = -1;

    for (let c = 0; c < candidates.length; c++) {
      if (usedIndices.has(c)) continue;
      const cand = candidates[c];
      if (cand.time < prevBound || cand.time > maxBound) continue;
      const dist = Math.abs(cand.time - idealTime);
      if (dist > searchWindow) continue;
      const proximityBonus = 1 - dist / searchWindow;
      const score = cand.strength * 0.6 + proximityBonus * 1.4;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = c;
      }
    }

    if (bestIdx >= 0) {
      usedIndices.add(bestIdx);
      chosen.push(candidates[bestIdx].time);
    } else {
      const clampedIdeal = Math.max(prevBound, Math.min(maxBound, idealTime));
      chosen.push(clampedIdeal);
    }
  }

  return chosen.sort((a, b) => a - b);
}

export function getAudioDurationsFromCues(duration: number, cuePoints: number[]): number[] {
  const durations: number[] = [];
  let prev = 0;
  for (const cue of cuePoints) {
    const clamped = Math.max(prev + 0.5, Math.min(duration - 0.25, cue));
    durations.push(clamped - prev);
    prev = clamped;
  }
  durations.push(Math.max(0.5, duration - prev));
  return durations;
}

export function getAudioEnergyAtTime(track: AnalyzedAudioTrack | null, time: number): number {
  if (!track || track.energyEnvelope.length === 0) return 0;
  const idx = Math.floor(Math.max(0, time) * track.envelopeRate);
  if (idx >= track.energyEnvelope.length) return 0;
  // Smooth interpolation between consecutive samples
  const frac = Math.max(0, time) * track.envelopeRate - idx;
  const a = track.energyEnvelope[idx] ?? 0;
  const b = track.energyEnvelope[Math.min(track.energyEnvelope.length - 1, idx + 1)] ?? a;
  return a + (b - a) * frac;
}
