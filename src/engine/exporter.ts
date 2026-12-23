import { Muxer as Mp4Muxer, StreamTarget as Mp4StreamTarget } from 'mp4-muxer';
import { ArrayBufferTarget as WebmArrayBufferTarget, Muxer as WebmMuxer } from 'webm-muxer';
import {
  ASPECT_RESOLUTIONS,
  BroadcastTheme,
  LoadedSlideImage,
  ProjectState,
  Slide,
} from '../types';
import { resolveSlideTheme } from '../data/presets';
import {
  isNativeAndroidApp,
  normalizeVideoMime,
  saveVideoToAndroidPhone,
} from './androidSave';
import { BroadcastAudioEngine } from './audio';
import { AnalyzedAudioTrack, getAudioEnergyAtTime } from './audioAnalyzer';
import { buildTickerText, findSlideAtTime, getTotalDuration } from './parser';
import { renderBroadcastFrame } from './renderer';

export interface ExportProgress {
  elapsed: number;
  total: number;
  percent: number;
  sizeBytes: number;
  formatLabel: string;
  speedRatio?: number;
  etaSeconds?: number;
  engineLabel?: string;
  phase?: 'audio' | 'video' | 'saving';
}

export interface ExportOptions {
  project: ProjectState;
  slides: Slide[];
  theme: BroadcastTheme;
  durationToExport: number; // seconds
  includeAudio: boolean;
  audioTrack?: AnalyzedAudioTrack | null;
  slideImages?: Record<string, LoadedSlideImage>;
  onProgress: (progress: ExportProgress) => void;
  signal: AbortSignal;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  androidPath?: string;
  androidUri?: string;
  savedToGallery?: boolean;
  androidSaveError?: string;
}

export function estimateVideoBitrate(
  resolution: '720p' | '1080p',
  fps: 24 | 30 | 60,
): number {
  if (resolution === '1080p') {
    return fps === 60 ? 5_200_000 : 3_800_000;
  }
  if (fps <= 24) return 1_600_000; // crisp news text, ~60 MB for 5 min, ~96 MB for 8 min
  if (fps === 30) return 2_100_000;
  return 3_000_000;
}

export function estimateExportSizeBytes(
  durationSec: number,
  resolution: '720p' | '1080p',
  fps: 24 | 30 | 60,
  includeAudio: boolean,
): number {
  const videoBps = estimateVideoBitrate(resolution, fps);
  const audioBps = includeAudio ? (durationSec >= 180 ? 80_000 : 128_000) : 0;
  return Math.round(((videoBps + audioBps) / 8) * durationSec);
}

function buildOutputFilename(
  project: ProjectState,
  clampedDur: number,
  ext: string,
): string {
  const ratioSlug = project.aspectRatio.replace(':', 'x');
  const durSecs = Math.round(clampedDur);
  const slug = (project.branding.channelName || 'newscast')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'newscast'}-${ratioSlug}-${durSecs}s.${ext}`;
}

export function triggerBlobDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    try {
      document.body.removeChild(a);
    } catch {
      // ignore
    }
  }, 1500);
}

function supportsWebCodecs(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined'
  );
}

function chooseBestMediaRecorderMime(hasAudio: boolean): {
  mimeType: string;
  ext: string;
  label: string;
} {
  const candidates = hasAudio
    ? [
        { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264)' },
        { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4' },
        { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8)' },
        { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9)' },
        { mimeType: 'video/webm', ext: 'webm', label: 'WebM' },
      ]
    : [
        { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4', label: 'MP4 (H.264)' },
        { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4' },
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm', label: 'WebM (VP8)' },
        { mimeType: 'video/webm;codecs=vp9', ext: 'webm', label: 'WebM (VP9)' },
        { mimeType: 'video/webm', ext: 'webm', label: 'WebM' },
      ];

  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm', label: 'WebM' };
}

export function getSupportedExportLabel(): string {
  if (supportsWebCodecs()) {
    return 'Fast MP4 (H.264)';
  }
  return chooseBestMediaRecorderMime(true).label;
}

function createNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.6));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    data[i] = (b0 + b1 + b2 + white * 0.18) * 0.45;
  }
  return buffer;
}

/** Mix uploaded track or ambient news bed + slide transition SFX faster than real time */
async function renderAudioOffline(
  project: ProjectState,
  slides: Slide[],
  duration: number,
  audioTrack: AnalyzedAudioTrack | null | undefined,
  sampleRate: number,
  channels: number,
): Promise<AudioBuffer | null> {
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const totalFrames = Math.max(1, Math.ceil(duration * sampleRate));
  const offCtx = new OfflineCtx(channels, totalFrames, sampleRate);

  const master = offCtx.createGain();
  master.gain.value = project.audio.enabled
    ? Math.max(0, Math.min(1, project.audio.masterVolume))
    : audioTrack
      ? 1
      : 0;
  master.connect(offCtx.destination);

  let hasAnySource = false;

  // Uploaded audio track (voice/music)
  if (audioTrack?.audioBuffer) {
    const src = offCtx.createBufferSource();
    src.buffer = audioTrack.audioBuffer;
    const g = offCtx.createGain();
    g.gain.value = Math.max(0, Math.min(1, project.audio.trackVolume));
    src.connect(g).connect(offCtx.destination);
    src.start(0, 0, Math.min(duration, audioTrack.audioBuffer.duration));
    hasAnySource = true;
  } else if (project.audio.enabled && project.audio.ambientBed) {
    // Subtle procedural newsroom drone bed
    const bedGain = offCtx.createGain();
    bedGain.gain.value = Math.max(0, Math.min(0.4, project.audio.bedVolume * 0.35));

    const filter = offCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 2.5;

    const lfo = offCtx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 2.0;
    const lfoGain = offCtx.createGain();
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain).connect(filter.frequency);

    const freqs: { f: number; type: OscillatorType; vol: number }[] = [
      { f: 55, type: 'sawtooth', vol: 0.25 },
      { f: 110, type: 'triangle', vol: 0.22 },
      { f: 164.81, type: 'sine', vol: 0.12 },
    ];
    for (const item of freqs) {
      const osc = offCtx.createOscillator();
      osc.type = item.type;
      osc.frequency.value = item.f;
      const g = offCtx.createGain();
      g.gain.value = item.vol;
      osc.connect(g).connect(filter);
      osc.start(0);
      osc.stop(duration);
    }
    lfo.start(0);
    lfo.stop(duration);
    filter.connect(bedGain).connect(master);
    hasAnySource = true;
  }

  // Schedule slide transition SFX (whoosh / breaking impact)
  if (project.audio.enabled && (project.audio.whooshSfx || project.audio.impactSfx)) {
    const noiseBuf = createNoiseBuffer(offCtx);
    let cursor = 0;
    for (const slide of slides) {
      if (cursor >= duration) break;
      if (slide.layout === 'breaking' && project.audio.impactSfx) {
        const osc = offCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(135, cursor);
        osc.frequency.exponentialRampToValueAtTime(42, cursor + 0.32);
        const g = offCtx.createGain();
        g.gain.setValueAtTime(0.001, cursor);
        g.gain.linearRampToValueAtTime(0.4, cursor + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, cursor + 0.44);
        osc.connect(g).connect(master);
        osc.start(cursor);
        osc.stop(Math.min(duration, cursor + 0.48));
        hasAnySource = true;
      } else if (project.audio.whooshSfx) {
        const dur = Math.min(0.45, project.fx.transitionSpeed * 0.55);
        const src = offCtx.createBufferSource();
        src.buffer = noiseBuf;
        const filter = offCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 1.8;
        filter.frequency.setValueAtTime(220, cursor);
        filter.frequency.exponentialRampToValueAtTime(1500, cursor + dur * 0.45);
        filter.frequency.exponentialRampToValueAtTime(260, cursor + dur);
        const g = offCtx.createGain();
        g.gain.setValueAtTime(0.001, cursor);
        g.gain.linearRampToValueAtTime(0.28, cursor + dur * 0.25);
        g.gain.exponentialRampToValueAtTime(0.001, cursor + dur);
        src.connect(filter).connect(g).connect(master);
        src.start(cursor);
        src.stop(Math.min(duration, cursor + dur + 0.04));
        hasAnySource = true;
      }
      cursor += slide.duration;
    }
  }

  if (!hasAnySource) return null;
  return await offCtx.startRendering();
}

async function encodeAudioBuffer(
  audioBuffer: AudioBuffer,
  audioEncoder: AudioEncoder,
  signal: AbortSignal,
  getError: () => Error | null,
) {
  const sampleRate = audioBuffer.sampleRate;
  const channels = audioBuffer.numberOfChannels;
  const totalSamples = audioBuffer.length;
  const chunkSize = 1024;
  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) {
    channelData.push(audioBuffer.getChannelData(ch));
  }

  for (let offset = 0; offset < totalSamples; offset += chunkSize) {
    if (signal.aborted) {
      throw new DOMException('Export cancelled by user', 'AbortError');
    }
    const err = getError();
    if (err) throw err;
    if (audioEncoder.state !== 'configured') {
      throw new Error('Audio encoder closed unexpectedly.');
    }
    const frames = Math.min(chunkSize, totalSamples - offset);
    const interleaved = new Float32Array(frames * channels);
    for (let ch = 0; ch < channels; ch++) {
      const src = channelData[ch];
      for (let i = 0; i < frames; i++) {
        interleaved[ch * frames + i] = src[offset + i];
      }
    }
    const timestampUs = Math.round((offset / sampleRate) * 1_000_000);
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: channels,
      timestamp: timestampUs,
      data: interleaved,
    });
    audioEncoder.encode(audioData);
    audioData.close();

    // Yield frequently & guard against encoder errors so queue never deadlocks
    if (audioEncoder.encodeQueueSize > 24 || offset % (chunkSize * 16) === 0) {
      let waited = 0;
      while (audioEncoder.encodeQueueSize > 16 && waited < 4000) {
        if (signal.aborted) throw new DOMException('Export cancelled by user', 'AbortError');
        const loopErr = getError();
        if (loopErr) throw loopErr;
        if (audioEncoder.state !== 'configured') break;
        await new Promise((r) => setTimeout(r, 4));
        waited += 4;
      }
      await new Promise((r) => setTimeout(r, 0));
    }
  }
}

async function findSupportedVideoConfig(
  container: 'mp4' | 'webm',
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<{
  encoderConfig: VideoEncoderConfig;
  muxerCodec: 'avc' | 'vp9' | 'vp8';
  label: string;
} | null> {
  const candidates =
    container === 'mp4'
      ? [
          { codec: 'avc1.640028', muxerCodec: 'avc' as const, label: 'MP4 (H.264 High)' },
          { codec: 'avc1.4d002a', muxerCodec: 'avc' as const, label: 'MP4 (H.264 Main)' },
          { codec: 'avc1.42001f', muxerCodec: 'avc' as const, label: 'MP4 (H.264 Base)' },
        ]
      : [
          { codec: 'vp8', muxerCodec: 'vp8' as const, label: 'WebM (VP8)' },
          { codec: 'vp09.00.10.08', muxerCodec: 'vp9' as const, label: 'WebM (VP9)' },
        ];

  for (const c of candidates) {
    for (const hw of ['prefer-hardware', 'no-preference'] as const) {
      try {
        const cfg: VideoEncoderConfig = {
          codec: c.codec,
          width,
          height,
          bitrate,
          framerate: fps,
          hardwareAcceleration: hw,
        };
        const support = await VideoEncoder.isConfigSupported(cfg);
        if (support.supported) {
          return {
            encoderConfig: support.config ?? cfg,
            muxerCodec: c.muxerCodec,
            label: c.label,
          };
        }
      } catch {
        // try next
      }
    }
  }
  return null;
}

async function findSupportedAudioConfig(
  container: 'mp4' | 'webm',
  sampleRate: number,
  numberOfChannels: number,
): Promise<{ config: AudioEncoderConfig; codec: 'aac' | 'opus' } | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const codecStr = container === 'mp4' ? 'mp4a.40.2' : 'opus';
  const muxCodec = container === 'mp4' ? ('aac' as const) : ('opus' as const);
  try {
    const cfg: AudioEncoderConfig = {
      codec: codecStr,
      sampleRate,
      numberOfChannels,
      bitrate: numberOfChannels === 1 ? 96_000 : 128_000,
    };
    const res = await AudioEncoder.isConfigSupported(cfg);
    if (res.supported) {
      return { config: res.config ?? cfg, codec: muxCodec };
    }
  } catch {
    // ignore
  }
  return null;
}

/** Ultra-fast non-realtime export using WebCodecs + mp4-muxer/webm-muxer */
async function exportWithWebCodecs(
  options: ExportOptions,
  container: 'mp4' | 'webm',
): Promise<ExportResult | null> {
  const {
    project,
    slides,
    durationToExport,
    includeAudio,
    audioTrack,
    slideImages,
    onProgress,
    signal,
  } = options;

  const rawRes = ASPECT_RESOLUTIONS[project.aspectRatio][project.exportResolution];
  // Encoders require even width & height
  const width = rawRes.width & ~1;
  const height = rawRes.height & ~1;
  const fps = project.exportFps;
  const bitrate = estimateVideoBitrate(project.exportResolution, fps);

  const videoSupport = await findSupportedVideoConfig(container, width, height, fps, bitrate);
  if (!videoSupport) return null;

  const totalDuration = getTotalDuration(slides);
  const clampedExportDur = Math.max(2, Math.min(durationToExport, totalDuration));
  const totalFrames = Math.max(1, Math.round(clampedExportDur * fps));

  const wantsAudio = includeAudio && (project.audio.enabled || Boolean(audioTrack));
  const sampleRate = container === 'webm' ? 48000 : 44100;
  // Mono audio for 3+ min exports cuts Android RAM usage dramatically while keeping voice super clear
  const channels = clampedExportDur >= 180 ? 1 : 2;
  const audioSupport = wantsAudio
    ? await findSupportedAudioConfig(container, sampleRate, channels)
    : null;

  // Never silently drop user's audio — let caller try WebM (Opus) or MediaRecorder instead
  if (wantsAudio && !audioSupport) {
    return null;
  }

  let mixedAudio: AudioBuffer | null = null;
  if (audioSupport) {
    try {
      mixedAudio = await renderAudioOffline(
        project,
        slides,
        clampedExportDur,
        audioTrack,
        sampleRate,
        channels,
      );
    } catch {
      mixedAudio = null;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  const tickerText = buildTickerText(
    slides,
    project.branding.customTicker,
    project.branding.useScriptAsTicker,
    project.branding.tickerPrefix,
  );

  let approxBytes = 0;
  let encoderError: Error | null = null;

  // Low-memory streaming MP4 chunks (avoids 2x giant ArrayBuffer spike on 4-10 min videos!)
  const mp4Chunks: BlobPart[] = [];
  const mp4Target =
    container === 'mp4'
      ? new Mp4StreamTarget({
          chunked: true,
          chunkSize: 1024 * 1024,
          onData: (data) => {
            mp4Chunks.push(data.slice().buffer);
          },
        })
      : null;
  const webmTarget = container === 'webm' ? new WebmArrayBufferTarget() : null;

  const mp4Muxer =
    mp4Target
      ? new Mp4Muxer({
          target: mp4Target,
          video: {
            codec: videoSupport.muxerCodec === 'avc' ? 'avc' : 'vp9',
            width,
            height,
            frameRate: fps,
          },
          audio:
            mixedAudio && audioSupport
              ? { codec: 'aac', numberOfChannels: channels, sampleRate }
              : undefined,
          fastStart: 'fragmented',
          minFragmentDuration: 2,
        })
      : null;

  const webmMuxer =
    webmTarget
      ? new WebmMuxer({
          target: webmTarget,
          video: {
            codec: videoSupport.muxerCodec === 'vp9' ? 'V_VP9' : 'V_VP8',
            width,
            height,
            frameRate: fps,
          },
          audio:
            mixedAudio && audioSupport
              ? { codec: 'A_OPUS', numberOfChannels: channels, sampleRate }
              : undefined,
        })
      : null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      approxBytes += chunk.byteLength;
      if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
      else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  try {
    videoEncoder.configure(videoSupport.encoderConfig);
  } catch {
    videoEncoder.close();
    return null;
  }

  let audioEncoder: AudioEncoder | null = null;
  if (mixedAudio && audioSupport) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        approxBytes += chunk.byteLength;
        if (mp4Muxer) mp4Muxer.addAudioChunk(chunk, meta);
        else if (webmMuxer) webmMuxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    try {
      audioEncoder.configure(audioSupport.config);
    } catch {
      audioEncoder.close();
      audioEncoder = null;
    }
  }

  const startWall = performance.now();
  const keyFrameInterval = fps * 2;
  const frameDurationUs = Math.round(1_000_000 / fps);

  try {
    // Encode all audio offline upfront (takes < 0.5s!)
    if (audioEncoder && mixedAudio) {
      await encodeAudioBuffer(mixedAudio, audioEncoder, signal, () => encoderError);
    }

    // Encode every video frame at maximum CPU/GPU speed (NO real-time wait!)
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        throw new DOMException('Export cancelled by user', 'AbortError');
      }
      if (encoderError) {
        throw encoderError;
      }
      if (videoEncoder.state !== 'configured') {
        throw new Error('Video encoder stopped unexpectedly.');
      }

      const t = Math.min(clampedExportDur, i / fps);
      const hit = findSlideAtTime(slides, t);
      if (hit) {
        const activeImg = hit.slide.imageId
          ? slideImages?.[hit.slide.imageId]?.element ?? null
          : null;
        const activeTheme = resolveSlideTheme(project, hit.slide, hit.index);
        renderBroadcastFrame({
          ctx,
          width,
          height,
          globalTime: t,
          totalDuration,
          slide: hit.slide,
          slideIndex: hit.index,
          totalSlides: slides.length,
          localTime: hit.localTime,
          theme: activeTheme,
          fx: project.fx,
          branding: project.branding,
          tickerText,
          audioLevel: getAudioEnergyAtTime(audioTrack ?? null, t),
          slideImage: activeImg,
        });
      }

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(frame, { keyFrame: i % keyFrameInterval === 0 });
      frame.close();

      // Keep encoder queue healthy without deadlocking if an async error occurs
      let waited = 0;
      while (videoEncoder.encodeQueueSize > 8 && waited < 4000) {
        if (signal.aborted) throw new DOMException('Export cancelled by user', 'AbortError');
        if (encoderError) throw encoderError;
        if (videoEncoder.state !== 'configured') break;
        await new Promise((r) => setTimeout(r, 3));
        waited += 3;
      }

      // Update UI smoothly & yield to event loop
      if (i % 4 === 0 || i === totalFrames - 1) {
        const wallSec = Math.max(0.05, (performance.now() - startWall) / 1000);
        const speedRatio = t / wallSec;
        const remaining = speedRatio > 0.05 ? Math.max(0, (clampedExportDur - t) / speedRatio) : undefined;
        onProgress({
          elapsed: t,
          total: clampedExportDur,
          percent: Math.min(99, ((i + 1) / totalFrames) * 99),
          sizeBytes: approxBytes,
          formatLabel: videoSupport.label,
          speedRatio,
          etaSeconds: remaining,
          engineLabel: 'Turbo Fast Export',
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    if (audioEncoder) {
      await audioEncoder.flush();
    }
    if (encoderError) {
      throw encoderError;
    }

    if (mp4Muxer) mp4Muxer.finalize();
    if (webmMuxer) webmMuxer.finalize();

    const mimeType = container === 'mp4' ? 'video/mp4' : 'video/webm';
    const blob =
      container === 'mp4'
        ? new Blob(mp4Chunks, { type: mimeType })
        : new Blob([webmTarget!.buffer], { type: mimeType });
    if (blob.size === 0) {
      throw new Error('Encoded video buffer was empty.');
    }
    const filename = buildOutputFilename(project, clampedExportDur, container);

    onProgress({
      elapsed: clampedExportDur,
      total: clampedExportDur,
      percent: 100,
      sizeBytes: blob.size,
      formatLabel: videoSupport.label,
      engineLabel: 'Turbo Fast Export',
      phase: 'video',
    });

    return { blob, filename, mimeType };
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    if (audioEncoder) {
      try {
        if (audioEncoder.state !== 'closed') audioEncoder.close();
      } catch {
        // ignore
      }
    }
  }
}

/** Hardened MediaRecorder fallback for older browsers / Android WebViews without WebCodecs */
async function exportWithMediaRecorder(options: ExportOptions): Promise<ExportResult> {
  const {
    project,
    slides,
    durationToExport,
    includeAudio,
    audioTrack,
    slideImages,
    onProgress,
    signal,
  } = options;

  const rawRes = ASPECT_RESOLUTIONS[project.aspectRatio][project.exportResolution];
  const width = rawRes.width & ~1;
  const height = rawRes.height & ~1;

  // Attach canvas offscreen inside DOM (non-zero opacity avoids paint culling on Android WebView)
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.cssText =
    'position:fixed;left:-10000px;top:0;width:64px;height:64px;opacity:0.01;pointer-events:none;';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    document.body.removeChild(canvas);
    throw new Error('Could not initialize video rendering canvas.');
  }

  const fps = Math.min(30, project.exportFps);
  const canvasStream = canvas.captureStream(fps);

  let audioEngine: BroadcastAudioEngine | null = null;
  let keepaliveOsc: OscillatorNode | null = null;
  let hasAudioTrack = false;
  const shouldIncludeAnyAudio = includeAudio && (project.audio.enabled || Boolean(audioTrack));
  if (shouldIncludeAnyAudio) {
    try {
      audioEngine = new BroadcastAudioEngine();
      await audioEngine.ensureResumed();
      const audioStream = audioEngine.getExportAudioStream(project.audio);
      if (audioStream) {
        keepaliveOsc = audioEngine.startSilentKeepalive();
        for (const track of audioStream.getAudioTracks()) {
          canvasStream.addTrack(track);
          hasAudioTrack = true;
        }
      }
    } catch {
      audioEngine = null;
    }
  }

  const format = chooseBestMediaRecorderMime(hasAudioTrack);
  const bitrate = estimateVideoBitrate(project.exportResolution, fps === 24 ? 24 : 30);

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(
      canvasStream,
      format.mimeType
        ? { mimeType: format.mimeType, videoBitsPerSecond: bitrate }
        : { videoBitsPerSecond: bitrate },
    );
  } catch {
    recorder = new MediaRecorder(canvasStream);
  }

  const chunks: Blob[] = [];
  let totalBytes = 0;

  const totalDuration = getTotalDuration(slides);
  const clampedExportDur = Math.max(2, Math.min(durationToExport, totalDuration));
  const tickerText = buildTickerText(
    slides,
    project.branding.customTicker,
    project.branding.useScriptAsTicker,
    project.branding.tickerPrefix,
  );

  return new Promise<ExportResult>((resolve, reject) => {
    let timerId = 0;
    let lastSlideIdx = -1;
    let finished = false;
    let externalAudioNode: AudioBufferSourceNode | null = null;
    const startWall = performance.now();

    const cleanup = () => {
      if (timerId) window.clearInterval(timerId);
      if (externalAudioNode) {
        try {
          externalAudioNode.stop();
          externalAudioNode.disconnect();
        } catch {
          // ignore
        }
        externalAudioNode = null;
      }
      if (keepaliveOsc) {
        try {
          keepaliveOsc.stop();
          keepaliveOsc.disconnect();
        } catch {
          // ignore
        }
        keepaliveOsc = null;
      }
      if (audioEngine) {
        audioEngine.stopAmbientBed();
        audioEngine.dispose();
        audioEngine = null;
      }
      for (const track of canvasStream.getTracks()) {
        track.stop();
      }
      try {
        document.body.removeChild(canvas);
      } catch {
        // ignore
      }
    };

    const handleAbort = () => {
      if (finished) return;
      finished = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      cleanup();
      reject(new DOMException('Export cancelled by user', 'AbortError'));
    };

    signal.addEventListener('abort', handleAbort, { once: true });

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
        totalBytes += event.data.size;
      }
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      signal.removeEventListener('abort', handleAbort);
      cleanup();
      reject(new Error('Browser video recorder stopped unexpectedly. Please try 720p or shorter clip.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      signal.removeEventListener('abort', handleAbort);
      cleanup();
      if (chunks.length === 0 || totalBytes === 0) {
        reject(new Error('No video data was recorded. Please keep the tab visible or try Chrome / Edge.'));
        return;
      }
      const rawMime = recorder.mimeType || format.mimeType || 'video/webm';
      const ext = rawMime.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
      const filename = buildOutputFilename(project, clampedExportDur, ext);
      const mimeType = normalizeVideoMime(rawMime, filename);
      const blob = new Blob(chunks, { type: mimeType });
      resolve({ blob, filename, mimeType });
    };

    const drawAt = (t: number) => {
      const hit = findSlideAtTime(slides, t);
      if (!hit) return;
      if (hit.index !== lastSlideIdx) {
        lastSlideIdx = hit.index;
        if (audioEngine && project.audio.enabled) {
          if (hit.slide.layout === 'breaking') {
            audioEngine.playImpact(project.audio);
          } else {
            audioEngine.playWhoosh(project.audio, Math.min(0.45, project.fx.transitionSpeed * 0.55));
          }
        }
      }
      const activeImg = hit.slide.imageId
        ? slideImages?.[hit.slide.imageId]?.element ?? null
        : null;
      const activeTheme = resolveSlideTheme(project, hit.slide, hit.index);
      renderBroadcastFrame({
        ctx,
        width,
        height,
        globalTime: t,
        totalDuration,
        slide: hit.slide,
        slideIndex: hit.index,
        totalSlides: slides.length,
        localTime: hit.localTime,
        theme: activeTheme,
        fx: project.fx,
        branding: project.branding,
        tickerText,
        audioLevel: getAudioEnergyAtTime(audioTrack ?? null, t),
        slideImage: activeImg,
      });
    };

    drawAt(0);
    recorder.start(500);

    if (audioEngine) {
      if (audioTrack && includeAudio) {
        externalAudioNode = audioEngine.startExternalBufferForExport(
          audioTrack.audioBuffer,
          project.audio.trackVolume,
        );
      }
      if (project.audio.enabled && project.audio.ambientBed && !audioTrack) {
        audioEngine.startAmbientBed(project.audio);
      }
    }

    const intervalMs = Math.max(16, Math.round(1000 / fps));
    timerId = window.setInterval(() => {
      if (finished || signal.aborted) return;
      const elapsed = (performance.now() - startWall) / 1000;
      const clampedT = Math.min(elapsed, clampedExportDur);
      drawAt(clampedT);

      const videoTrack = canvasStream.getVideoTracks()[0] as MediaStreamTrack & {
        requestFrame?: () => void;
      };
      if (videoTrack && typeof videoTrack.requestFrame === 'function') {
        videoTrack.requestFrame();
      }

      onProgress({
        elapsed: clampedT,
        total: clampedExportDur,
        percent: Math.min(100, (clampedT / clampedExportDur) * 100),
        sizeBytes: totalBytes,
        formatLabel: format.label,
        speedRatio: 1,
        etaSeconds: Math.max(0, clampedExportDur - clampedT),
        engineLabel: 'Real-Time Fallback',
      });

      if (elapsed >= clampedExportDur) {
        window.clearInterval(timerId);
        timerId = 0;
        try {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        } catch {
          handleAbort();
        }
      }
    }, intervalMs);
  });
}

async function acquireWakeLock(): Promise<{ release: () => Promise<void> } | null> {
  try {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
      return await nav.wakeLock.request('screen');
    }
  } catch {
    // ignore if unsupported or refused
  }
  return null;
}

export async function exportBroadcastVideo(options: ExportOptions): Promise<ExportResult> {
  if (options.slides.length === 0) {
    throw new Error('No slides available to export. Add text in the script editor first.');
  }

  // Wait for fonts so Hindi / Display text renders sharply
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  // Keep Android phone screen awake during long 4–10 minute video exports
  const wakeLock = await acquireWakeLock();
  let result: ExportResult | null = null;

  try {
    // 1) Try low-memory streaming WebCodecs MP4 (H.264 + AAC) — fastest for 4–10 min videos!
    if (supportsWebCodecs()) {
      try {
        result = await exportWithWebCodecs(options, 'mp4');
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') throw err;
      }

      // 2) Try fast WebCodecs WebM (VP8/VP9 + Opus)
      if (!result) {
        try {
          result = await exportWithWebCodecs(options, 'webm');
        } catch (err) {
          if ((err as DOMException)?.name === 'AbortError') throw err;
        }
      }
    }

    // 3) Hardened MediaRecorder fallback for older browsers / WebViews
    if (!result) {
      result = await exportWithMediaRecorder(options);
    }

    // 4) Inside Android APK, save directly into Gallery (Movies/NewsCast-Studio/) in safe 768KB chunks!
    if (isNativeAndroidApp()) {
      options.onProgress({
        elapsed: options.durationToExport,
        total: options.durationToExport,
        percent: 99,
        sizeBytes: result.blob.size,
        formatLabel: result.mimeType.includes('mp4') ? 'MP4' : 'WebM',
        engineLabel: 'Saving to Phone Gallery',
        phase: 'saving',
      });
      const outcome = await saveVideoToAndroidPhone(
        result.blob,
        result.filename,
        result.mimeType,
        (pct) => {
          options.onProgress({
            elapsed: options.durationToExport,
            total: options.durationToExport,
            percent: Math.round(99 + pct * 0.01),
            sizeBytes: result!.blob.size,
            formatLabel: result!.mimeType.includes('mp4') ? 'MP4' : 'WebM',
            engineLabel: `Saving to Gallery (${Math.round(pct)}%)`,
            phase: 'saving',
          });
        },
      );
      if (outcome.saved) {
        result = {
          ...result,
          androidPath: outcome.saved.displayPath,
          androidUri: outcome.saved.uri,
          savedToGallery: outcome.saved.savedToGallery,
        };
      } else if (outcome.error) {
        result = {
          ...result,
          androidSaveError: outcome.error,
        };
      }
    }

    return result;
  } finally {
    try {
      await wakeLock?.release();
    } catch {
      // ignore
    }
  }
}

export function captureCurrentFramePng(
  project: ProjectState,
  slides: Slide[],
  _theme: BroadcastTheme,
  time: number,
  slideImages?: Record<string, LoadedSlideImage>,
) {
  if (slides.length === 0) return;
  const res = ASPECT_RESOLUTIONS[project.aspectRatio][project.exportResolution];
  const offscreen = document.createElement('canvas');
  offscreen.width = res.width;
  offscreen.height = res.height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return;

  const hit = findSlideAtTime(slides, time);
  if (!hit) return;
  const activeImg = hit.slide.imageId ? slideImages?.[hit.slide.imageId]?.element ?? null : null;
  const activeTheme = resolveSlideTheme(project, hit.slide, hit.index);

  renderBroadcastFrame({
    ctx,
    width: res.width,
    height: res.height,
    globalTime: time,
    totalDuration: getTotalDuration(slides),
    slide: hit.slide,
    slideIndex: hit.index,
    totalSlides: slides.length,
    localTime: hit.localTime,
    theme: activeTheme,
    fx: project.fx,
    branding: project.branding,
    tickerText: buildTickerText(
      slides,
      project.branding.customTicker,
      project.branding.useScriptAsTicker,
      project.branding.tickerPrefix,
    ),
    slideImage: activeImg,
  });

  offscreen.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    triggerBlobDownload(url, `newscast-frame-${Math.floor(time)}s.png`);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }, 'image/png');
}
