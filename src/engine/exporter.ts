import {
  ASPECT_RESOLUTIONS,
  BroadcastTheme,
  LoadedSlideImage,
  ProjectState,
  Slide,
} from '../types';
import { BroadcastAudioEngine } from './audio';
import { AnalyzedAudioTrack, getAudioEnergyAtTime } from './audioAnalyzer';
import { buildTickerText, findSlideAtTime, getTotalDuration } from './parser';
import { renderBroadcastFrame } from './renderer';

export interface ExportOptions {
  project: ProjectState;
  slides: Slide[];
  theme: BroadcastTheme;
  durationToExport: number; // seconds
  includeAudio: boolean;
  audioTrack?: AnalyzedAudioTrack | null;
  slideImages?: Record<string, LoadedSlideImage>;
  onProgress: (progress: {
    elapsed: number;
    total: number;
    percent: number;
    sizeBytes: number;
    formatLabel: string;
  }) => void;
  signal: AbortSignal;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function chooseBestMimeType(): { mimeType: string; ext: string; label: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264)' },
    { mimeType: 'video/mp4', ext: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9)' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8)' },
    { mimeType: 'video/webm', ext: 'webm', label: 'WebM' },
  ];

  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', ext: 'webm', label: 'WebM' };
}

export function getSupportedExportLabel(): string {
  return chooseBestMimeType().label;
}

export async function exportBroadcastVideo(options: ExportOptions): Promise<ExportResult> {
  const { project, slides, theme, durationToExport, includeAudio, audioTrack, slideImages, onProgress, signal } = options;

  if (slides.length === 0) {
    throw new Error('No slides available to export. Add text in the script editor first.');
  }

  const res = ASPECT_RESOLUTIONS[project.aspectRatio][project.exportResolution];
  const offscreen = document.createElement('canvas');
  offscreen.width = res.width;
  offscreen.height = res.height;

  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize video rendering canvas.');
  }

  // Wait for fonts so Devanagari / Display text renders sharply in exported frames
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const fps = project.exportFps;
  const format = chooseBestMimeType();
  const canvasStream = offscreen.captureStream(fps);

  let audioEngine: BroadcastAudioEngine | null = null;
  const shouldIncludeAnyAudio = includeAudio && (project.audio.enabled || Boolean(audioTrack));
  if (shouldIncludeAnyAudio) {
    audioEngine = new BroadcastAudioEngine();
    const audioStream = audioEngine.getExportAudioStream(project.audio);
    if (audioStream) {
      for (const track of audioStream.getAudioTracks()) {
        canvasStream.addTrack(track);
      }
    }
  }

  const bitrate = project.exportResolution === '1080p' ? 6_500_000 : 3_500_000;
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(canvasStream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: bitrate,
    });
  } catch {
    recorder = new MediaRecorder(canvasStream, { videoBitsPerSecond: bitrate });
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
    let rafId = 0;
    let lastSlideIdx = -1;
    let finished = false;
    let externalAudioNode: AudioBufferSourceNode | null = null;
    const startWall = performance.now();

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      if (externalAudioNode) {
        try {
          externalAudioNode.stop();
          externalAudioNode.disconnect();
        } catch {
          // ignore
        }
        externalAudioNode = null;
      }
      if (audioEngine) {
        audioEngine.stopAmbientBed();
        audioEngine.dispose();
        audioEngine = null;
      }
      for (const track of canvasStream.getTracks()) {
        track.stop();
      }
    };

    const handleAbort = () => {
      if (finished) return;
      finished = true;
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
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
      reject(new Error('Video recording encountered an unexpected browser error.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      signal.removeEventListener('abort', handleAbort);
      cleanup();
      const blob = new Blob(chunks, { type: format.mimeType || 'video/webm' });
      const ratioSlug = project.aspectRatio.replace(':', 'x');
      const durMins = Math.round(clampedExportDur);
      const slug = (project.branding.channelName || 'newscast')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const filename = `${slug || 'newscast'}-${ratioSlug}-${durMins}s.${format.ext}`;
      resolve({ blob, filename, mimeType: blob.type });
    };

    // Draw initial frame before starting recorder so frame 0 is crisp
    const initialHit = findSlideAtTime(slides, 0);
    if (initialHit) {
      const initialImg = initialHit.slide.imageId ? slideImages?.[initialHit.slide.imageId]?.element ?? null : null;
      renderBroadcastFrame({
        ctx,
        width: res.width,
        height: res.height,
        globalTime: 0,
        totalDuration,
        slide: initialHit.slide,
        slideIndex: initialHit.index,
        totalSlides: slides.length,
        localTime: 0,
        theme,
        fx: project.fx,
        branding: project.branding,
        tickerText,
        slideImage: initialImg,
      });
    }

    recorder.start(1000); // Emit chunks every second to keep memory smooth even for 10 min videos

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

    const tick = () => {
      if (finished || signal.aborted) return;
      const elapsed = (performance.now() - startWall) / 1000;
      const clampedT = Math.min(elapsed, clampedExportDur);

      const hit = findSlideAtTime(slides, clampedT);
      if (hit) {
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

        const activeImg = hit.slide.imageId ? slideImages?.[hit.slide.imageId]?.element ?? null : null;
        renderBroadcastFrame({
          ctx,
          width: res.width,
          height: res.height,
          globalTime: clampedT,
          totalDuration,
          slide: hit.slide,
          slideIndex: hit.index,
          totalSlides: slides.length,
          localTime: hit.localTime,
          theme,
          fx: project.fx,
          branding: project.branding,
          tickerText,
          audioLevel: getAudioEnergyAtTime(audioTrack ?? null, clampedT),
          slideImage: activeImg,
        });
      }

      onProgress({
        elapsed: clampedT,
        total: clampedExportDur,
        percent: Math.min(100, (clampedT / clampedExportDur) * 100),
        sizeBytes: totalBytes,
        formatLabel: format.label,
      });

      if (elapsed >= clampedExportDur) {
        try {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        } catch {
          handleAbort();
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

export function captureCurrentFramePng(
  project: ProjectState,
  slides: Slide[],
  theme: BroadcastTheme,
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
    theme,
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
    const a = document.createElement('a');
    a.href = url;
    a.download = `newscast-frame-${Math.floor(time)}s.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }, 'image/png');
}
