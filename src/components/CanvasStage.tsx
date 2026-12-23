import React, { useEffect, useMemo, useRef } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ASPECT_RESOLUTIONS,
  AspectRatio,
  BroadcastTheme,
  DIRECTION_META_MAP,
  LoadedSlideImage,
  ProjectState,
  Slide,
} from '../types';
import { resolveSlideTheme } from '../data/presets';
import { AnalyzedAudioTrack, getAudioEnergyAtTime } from '../engine/audioAnalyzer';
import { buildTickerText, findSlideAtTime, formatTimecode } from '../engine/parser';
import { renderBroadcastFrame } from '../engine/renderer';

interface CanvasStageProps {
  project: ProjectState;
  slides: Slide[];
  theme: BroadcastTheme;
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  isLooping: boolean;
  isFullscreen: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  onRestart: () => void;
  onToggleLoop: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onSnapshot: () => void;
  audioTrack: AnalyzedAudioTrack | null;
  slideImages: Record<string, LoadedSlideImage>;
}

const RATIO_OPTIONS: { id: AspectRatio; label: string; short: string }[] = [
  { id: '16:9', label: 'YouTube 16:9', short: '16:9' },
  { id: '9:16', label: 'TikTok 9:16', short: '9:16' },
  { id: '1:1', label: 'Square 1:1', short: '1:1' },
];

export const CanvasStage: React.FC<CanvasStageProps> = ({
  project,
  slides,
  theme,
  currentTime,
  totalDuration,
  isPlaying,
  isLooping,
  isFullscreen,
  onTogglePlay,
  onSeek,
  onPrevSlide,
  onNextSlide,
  onRestart,
  onToggleLoop,
  onToggleMute,
  onToggleFullscreen,
  onChangeAspectRatio,
  onSnapshot,
  audioTrack,
  slideImages,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const [fontsVersion, setFontsVersion] = React.useState(0);
  const [stageSize, setStageSize] = React.useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useEffect(() => {
    let active = true;
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        if (active) setFontsVersion((v) => v + 1);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el) return;

    const updateSize = () => {
      const style = window.getComputedStyle(el);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const nextW = Math.max(0, el.clientWidth - padX);
      const nextH = Math.max(0, el.clientHeight - padY);
      setStageSize((prev) =>
        Math.abs(prev.width - nextW) < 1 && Math.abs(prev.height - nextH) < 1
          ? prev
          : { width: nextW, height: nextH },
      );
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [isFullscreen, project.aspectRatio]);

  const tickerText = useMemo(
    () =>
      buildTickerText(
        slides,
        project.branding.customTicker,
        project.branding.useScriptAsTicker,
        project.branding.tickerPrefix,
      ),
    [
      slides,
      project.branding.customTicker,
      project.branding.useScriptAsTicker,
      project.branding.tickerPrefix,
    ],
  );

  // Crisp, fast preview buffer matching aspect ratio (export still uses full 720p/1080p)
  const previewRes = useMemo(() => {
    if (project.aspectRatio === '16:9') return { width: 960, height: 540 };
    if (project.aspectRatio === '9:16') return { width: 540, height: 960 };
    return { width: 720, height: 720 };
  }, [project.aspectRatio]);

  const activeSpec = ASPECT_RESOLUTIONS[project.aspectRatio][project.exportResolution];

  const activeHit = useMemo(
    () => findSlideAtTime(slides, currentTime),
    [slides, currentTime],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (canvas.width !== previewRes.width || canvas.height !== previewRes.height) {
      canvas.width = previewRes.width;
      canvas.height = previewRes.height;
    }

    if (!activeHit) {
      ctx.fillStyle = theme.bgPrimary;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = theme.textSecondary;
      ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Paste text in the Editor to build your video', canvas.width / 2, canvas.height / 2);
      return;
    }

    const activeImg = activeHit.slide.imageId
      ? slideImages[activeHit.slide.imageId]?.element ?? null
      : null;

    const activeTheme = resolveSlideTheme(project, activeHit.slide, activeHit.index);

    renderBroadcastFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      globalTime: currentTime,
      totalDuration,
      slide: activeHit.slide,
      slideIndex: activeHit.index,
      totalSlides: slides.length,
      localTime: activeHit.localTime,
      theme: activeTheme,
      fx: project.fx,
      branding: project.branding,
      tickerText,
      audioLevel: getAudioEnergyAtTime(audioTrack, currentTime),
      slideImage: activeImg,
    });
  }, [
    previewRes,
    activeHit,
    currentTime,
    totalDuration,
    slides.length,
    theme,
    project.themeId,
    project.backgroundMode,
    project.backgroundCategory,
    project.backgroundSeed,
    project.fx,
    project.branding,
    tickerText,
    fontsVersion,
    audioTrack,
    slideImages,
  ]);

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineRef.current || totalDuration <= 0) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * totalDuration);
  };

  const progressPct = totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0;

  // Build timeline block percentages
  const slideBlocks = useMemo(() => {
    if (totalDuration <= 0) return [];
    let cursor = 0;
    return slides.map((s, idx) => {
      const start = cursor;
      cursor += s.duration;
      return {
        id: s.id,
        index: idx,
        start,
        duration: s.duration,
        leftPct: (start / totalDuration) * 100,
        widthPct: (s.duration / totalDuration) * 100,
        arrow: DIRECTION_META_MAP[s.animation].arrow,
        tag: s.tag,
        headline: s.headline,
        hasImage: Boolean(s.imageId && slideImages[s.imageId]) && s.mediaMode !== 'text',
        bgAccent: resolveSlideTheme(project, s, idx).accent,
        bgName: resolveSlideTheme(project, s, idx).name,
      };
    });
  }, [
    slides,
    totalDuration,
    slideImages,
    project.themeId,
    project.backgroundMode,
    project.backgroundCategory,
    project.backgroundSeed,
  ]);

  const targetRatio =
    project.aspectRatio === '16:9' ? 16 / 9 : project.aspectRatio === '9:16' ? 9 / 16 : 1;

  const fittedFrameStyle = useMemo<React.CSSProperties>(() => {
    if (stageSize.width <= 0 || stageSize.height <= 0) {
      return {
        aspectRatio: project.aspectRatio.replace(':', ' / '),
        maxWidth: '100%',
        maxHeight: '100%',
        width: project.aspectRatio === '16:9' ? '100%' : 'auto',
        height: project.aspectRatio === '16:9' ? 'auto' : '100%',
      };
    }
    let fitW = stageSize.width;
    let fitH = fitW / targetRatio;
    if (fitH > stageSize.height) {
      fitH = stageSize.height;
      fitW = fitH * targetRatio;
    }
    return {
      width: `${Math.floor(fitW)}px`,
      height: `${Math.floor(fitH)}px`,
    };
  }, [stageSize.width, stageSize.height, targetRatio, project.aspectRatio]);

  const currentDirectionLabel = activeHit
    ? `${DIRECTION_META_MAP[activeHit.slide.animation].arrow} ${DIRECTION_META_MAP[activeHit.slide.animation].shortLabel}`
    : '';

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex h-[100dvh] w-full flex-col overflow-hidden bg-[#05070A] select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
          : 'flex flex-1 min-h-0 min-w-0 w-full flex-col overflow-hidden bg-[#0B0E14]'
      }
    >
      {/* Format & Preview Toolbar */}
      <div
        className={`flex shrink-0 items-center justify-between gap-2 border-b border-slate-800/80 px-2.5 py-1.5 sm:px-4 sm:py-2 lg:px-6 ${
          isFullscreen ? 'bg-[#0B0E14]/90 backdrop-blur-sm' : 'bg-[#0F131C]'
        }`}
      >
        <div className="flex items-center gap-0.5 sm:gap-1 rounded-lg bg-[#161C28] p-0.5 sm:p-1 shrink-0">
          {RATIO_OPTIONS.map((opt) => {
            const active = project.aspectRatio === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeAspectRatio(opt.id)}
                className={`rounded-md px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <span className="sm:hidden">{opt.short}</span>
                <span className="hidden sm:inline">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
          <span>{activeSpec.label}</span>
          <span aria-hidden="true">·</span>
          <span>{project.exportFps} fps</span>
          <span aria-hidden="true">·</span>
          <span>{formatTimecode(totalDuration)}</span>
          {currentDirectionLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-slate-300">{currentDirectionLabel}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onSnapshot}
            title="Save current frame as PNG"
            className="flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#161C28] p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Frame PNG</span>
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
            className="flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#161C28] p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Exit</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Canvas Stage */}
      <div
        ref={stageWrapRef}
        className={`flex flex-1 min-h-0 min-w-0 items-center justify-center overflow-hidden ${
          isFullscreen ? 'p-1.5 sm:p-4' : 'p-2 sm:p-4 lg:p-6'
        }`}
      >
        <div
          style={fittedFrameStyle}
          className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-800/90 bg-black shadow-2xl"
          onClick={onTogglePlay}
        >
          <canvas
            ref={canvasRef}
            className="h-full w-full block cursor-pointer"
          />
          {!isPlaying && slides.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              aria-label="Play preview"
              className="group absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/30 transition-colors"
            >
              <span className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-[#E11D48]/95 text-white shadow-xl transition-transform group-hover:scale-105">
                <Play className="h-6 w-6 sm:h-7 sm:w-7 translate-x-0.5 fill-current" />
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Playback Controls & Timeline */}
      <div
        className={`shrink-0 border-t border-slate-800/80 px-2.5 py-2 sm:px-4 sm:py-2.5 lg:px-6 ${
          isFullscreen ? 'bg-[#0B0E14]/95' : 'bg-[#0F131C]'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 sm:gap-3 mb-2">
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRestart}
              title="Restart from beginning"
              className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={onPrevSlide}
              title="Previous slide"
              className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className="flex h-8 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-md bg-[#E11D48] px-2.5 sm:px-4 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#BE123C] transition-colors whitespace-nowrap shrink-0"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-current" /> : <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-current" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={onNextSlide}
              title="Next slide"
              className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] sm:text-xs tabular-nums text-slate-300 min-w-0 truncate">
            <span className="whitespace-nowrap">
              <strong className="text-white">{formatTimecode(currentTime)}</strong>
              <span className="text-slate-500"> / {formatTimecode(totalDuration)}</span>
            </span>
            {activeHit && (
              <span className="hidden md:inline text-slate-400 truncate">
                Slide {String(activeHit.index + 1).padStart(2, '0')}/{String(slides.length).padStart(2, '0')} · {resolveSlideTheme(project, activeHit.slide, activeHit.index).name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLoop}
              title={isLooping ? 'Loop playback enabled' : 'Loop playback disabled'}
              className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md transition-colors ${
                isLooping
                  ? 'bg-slate-800 text-[#F59E0B]'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Repeat className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title={project.audio.enabled ? 'Mute audio SFX' : 'Unmute audio SFX'}
              className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md transition-colors ${
                project.audio.enabled
                  ? 'text-slate-200 hover:bg-slate-800'
                  : 'text-rose-400 hover:bg-slate-800'
              }`}
            >
              {project.audio.enabled ? <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
            </button>
          </div>
        </div>

        {/* Multi-Slide Timeline Track + Live Audio Waveform */}
        <div
          ref={timelineRef}
          onClick={handleTimelineClick}
          role="slider"
          aria-label="Video timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 5));
            if (e.key === 'ArrowRight') onSeek(Math.min(totalDuration, currentTime + 5));
          }}
          className="relative h-10 sm:h-12 w-full overflow-hidden rounded-md bg-[#161C28] border border-slate-800 cursor-pointer"
        >
          {/* Slide Blocks */}
          {slideBlocks.map((block) => {
            const isActive = activeHit?.index === block.index;
            return (
              <div
                key={block.id}
                style={{ left: `${block.leftPct}%`, width: `${block.widthPct}%` }}
                title={`${block.index + 1}. ${block.headline} (${block.duration.toFixed(1)}s)`}
                className={`absolute top-0 bottom-0 flex items-start justify-center overflow-hidden border-r border-[#0B0E14] px-1 pt-1 text-[10px] font-mono transition-colors ${
                  isActive
                    ? 'bg-[#E11D48]/35 text-white'
                    : block.hasImage
                      ? 'bg-sky-500/25 text-sky-200'
                      : block.index % 2 === 0
                        ? 'bg-[#1D2535] text-slate-300'
                        : 'bg-[#171E2C] text-slate-400'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: block.bgAccent }}
                  className="absolute top-0 left-0 right-0 h-[3px] opacity-90"
                />
                {block.widthPct >= 2.2 && (
                  <span className="truncate whitespace-nowrap leading-tight relative z-10">
                    {block.hasImage ? '▣ ' : ''}
                    {block.arrow} {block.widthPct >= 6 ? `${block.index + 1}` : ''}
                  </span>
                )}
              </div>
            );
          })}

          {/* Analyzed Audio Waveform Bars Overlay */}
          {audioTrack && audioTrack.waveformPeaks.length > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 flex h-7 items-end gap-px px-0.5 opacity-60"
            >
              {audioTrack.waveformPeaks.map((peak, i) => (
                <div
                  key={i}
                  style={{ height: `${Math.max(10, Math.round(peak * 100))}%` }}
                  className="flex-1 bg-[#F59E0B]/80 rounded-t-[1px]"
                />
              ))}
            </div>
          )}

          {/* Playhead */}
          <div
            style={{ left: `${progressPct}%` }}
            className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.85)]"
          >
            <div className="h-2.5 w-2.5 -translate-x-1 rounded-b-sm bg-[#F59E0B]" />
          </div>
        </div>
      </div>
    </div>
  );
};
