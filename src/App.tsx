import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioSettings,
  AspectRatio,
  BrandingSettings,
  FxSettings,
  LoadedSlideImage,
  ProjectState,
  Slide,
} from './types';
import {
  BROADCAST_THEMES,
  DEFAULT_PROJECT_STATE,
  SAMPLE_TEMPLATES,
} from './data/presets';
import {
  findSlideAtTime,
  getTotalDuration,
  parseScriptToSlides,
} from './engine/parser';
import { BroadcastAudioEngine } from './engine/audio';
import {
  AnalyzedAudioTrack,
  analyzeAudioFile,
  computeSyncedCuePoints,
  getAudioDurationsFromCues,
} from './engine/audioAnalyzer';
import { transcribeAudioToHindiSlides } from './engine/audioTranscriber';
import { alignExactScriptToAudio } from './engine/scriptAligner';
import { Share2 } from 'lucide-react';
import { captureCurrentFramePng } from './engine/exporter';
import { CanvasStage } from './components/CanvasStage';
import { InspectorPanels, StudioTab } from './components/InspectorPanels';
import { ExportModal } from './components/ExportModal';
import { AppShareModal } from './components/AppShareModal';
import { ImageSearchModal } from './components/ImageSearchModal';
import { VoiceoverModal } from './components/VoiceoverModal';
import { GeneratedVoiceoverResult } from './engine/ttsGenerator';
import { applyAlternatingAutoImages } from './engine/autoImageMatcher';

const STORAGE_KEY = 'newscast-studio-project-v1';

function loadSavedProject(): ProjectState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROJECT_STATE;
    const parsed = JSON.parse(raw) as Partial<ProjectState>;
    const savedChannel = (parsed.branding?.channelName ?? '').trim();
    const hadOldDefaultLogo = savedChannel.toUpperCase() === 'PUBLIC SAMACHAR';
    return {
      ...DEFAULT_PROJECT_STATE,
      ...parsed,
      fx: {
        ...DEFAULT_PROJECT_STATE.fx,
        ...(parsed.fx ?? {}),
        ...(hadOldDefaultLogo ? { showTopBug: false } : {}),
      },
      audio: { ...DEFAULT_PROJECT_STATE.audio, ...(parsed.audio ?? {}) },
      branding: {
        ...DEFAULT_PROJECT_STATE.branding,
        ...(parsed.branding ?? {}),
        ...(hadOldDefaultLogo ? { channelName: '' } : {}),
      },
    };
  } catch {
    return DEFAULT_PROJECT_STATE;
  }
}

const NAV_TABS: { id: StudioTab; label: string }[] = [
  { id: 'editor', label: 'Editor' },
  { id: 'styles', label: 'Styles' },
  { id: 'fx', label: 'Audio & FX' },
  { id: 'slides', label: 'Slides' },
];

export default function App() {
  const [project, setProject] = useState<ProjectState>(loadSavedProject);
  const [activeTab, setActiveTab] = useState<StudioTab>('editor');
  const [currentTime, setCurrentTime] = useState(1.1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [shareAppOpen, setShareAppOpen] = useState(false);
  const [imageSearchOpen, setImageSearchOpen] = useState(false);
  const [voiceoverOpen, setVoiceoverOpen] = useState(false);
  const [imageSearchTargetIdx, setImageSearchTargetIdx] = useState<number | null>(null);
  const [audioTrack, setAudioTrack] = useState<AnalyzedAudioTrack | null>(null);
  const [audioAnalyzing, setAudioAnalyzing] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeStatus, setTranscribeStatus] = useState('');
  const [aligning, setAligning] = useState(false);
  const [alignStatus, setAlignStatus] = useState('');
  const [autoImaging, setAutoImaging] = useState(false);
  const [autoImageStatus, setAutoImageStatus] = useState('');
  const [autoImageError, setAutoImageError] = useState('');
  const [slideImages, setSlideImages] = useState<Record<string, LoadedSlideImage>>({});

  const audioRef = useRef<BroadcastAudioEngine | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const slideImagesRef = useRef<Record<string, LoadedSlideImage>>({});
  const lastSlideIdxRef = useRef<number>(-1);
  const lastTickTimeRef = useRef<number>(0);

  slideImagesRef.current = slideImages;

  // Lazy initialize Web Audio engine
  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new BroadcastAudioEngine();
    }
    return audioRef.current;
  }, []);

  // Persist project changes to localStorage (debounced to keep typing/sliders snappy)
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
      } catch {
        // ignore storage quota failures
      }
    }, 350);
    return () => window.clearTimeout(id);
  }, [project]);

  // Dispose audio engine & revoke uploaded image/audio URLs on unmount
  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      Object.values(slideImagesRef.current).forEach((entry) => {
        URL.revokeObjectURL(entry.url);
      });
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioTrack?.objectUrl) {
        URL.revokeObjectURL(audioTrack.objectUrl);
      }
    };
  }, [audioTrack]);

  const handleUploadAudio = useCallback(async (file: File) => {
    setAudioError('');
    setAudioAnalyzing(true);
    setIsPlaying(false);
    try {
      const analyzed = await analyzeAudioFile(file);
      setAudioTrack(analyzed);
      setCurrentTime(0);
      lastSlideIdxRef.current = -1;
      setProject((prev) => ({
        ...prev,
        targetDuration: Math.max(10, Math.min(600, Math.round(analyzed.duration))),
        durationMode: 'auto-fit',
        loopToFill: false,
        customSlides: null,
        audio: {
          ...prev.audio,
          enabled: true,
          ambientBed: false,
          autoSyncToAudio: true,
        },
      }));
    } catch (err) {
      setAudioError(
        err instanceof Error
          ? err.message
          : 'Could not read audio file. Please try MP3, WAV, or M4A.',
      );
    } finally {
      setAudioAnalyzing(false);
    }
  }, []);

  const handleRemoveAudio = useCallback(() => {
    setIsPlaying(false);
    setAudioError('');
    setTranscribeStatus('');
    setAlignStatus('');
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    setAudioTrack(null);
  }, []);

  const handleAlignScript = useCallback(async () => {
    if (!audioTrack || aligning || transcribing) return;
    setIsPlaying(false);
    setAudioError('');
    setTranscribeStatus('');
    setAligning(true);
    setAlignStatus('Script aur audio ready kar raha hoon…');
    try {
      const alignedSlides = await alignExactScriptToAudio(
        project.script,
        audioTrack,
        project.animationMode,
        (p) => setAlignStatus(p.statusText),
      );
      setProject((prev) => ({
        ...prev,
        targetDuration: Math.max(10, Math.min(900, Math.round(audioTrack.duration))),
        durationMode: 'auto-fit',
        loopToFill: false,
        customSlides: alignedSlides,
        audio: {
          ...prev.audio,
          enabled: true,
          autoSyncToAudio: true,
        },
      }));
      if (audioElRef.current) {
        audioElRef.current.currentTime = 0;
      }
      lastSlideIdxRef.current = -1;
      setCurrentTime(0);
      setAlignStatus(`${alignedSlides.length} exact script slides audio ke exact time par lock ho gayi!`);
    } catch (err) {
      setAlignStatus('');
      setAudioError(
        err instanceof Error
          ? err.message
          : 'Script ko audio ke saath match nahi kar paaye.',
      );
    } finally {
      setAligning(false);
    }
  }, [audioTrack, aligning, transcribing, project.script, project.animationMode]);

  const handleTranscribeHindi = useCallback(async () => {
    if (!audioTrack || transcribing) return;
    setIsPlaying(false);
    setAudioError('');
    setTranscribing(true);
    setTranscribeStatus('Audio ready kar raha hoon…');
    try {
      const { script, slides: hindiSlides } = await transcribeAudioToHindiSlides(
        audioTrack.audioBuffer,
        project.animationMode,
        (p) => setTranscribeStatus(p.statusText),
      );
      setProject((prev) => ({
        ...prev,
        script,
        targetDuration: Math.max(10, Math.min(900, Math.round(audioTrack.duration))),
        durationMode: 'auto-fit',
        loopToFill: false,
        customSlides: hindiSlides,
        audio: {
          ...prev.audio,
          enabled: true,
          autoSyncToAudio: true,
        },
      }));
      if (audioElRef.current) {
        audioElRef.current.currentTime = 0;
      }
      lastSlideIdxRef.current = -1;
      setCurrentTime(0);
      setTranscribeStatus(`${hindiSlides.length} Hindi slides audio ke exact time par set ho gayi!`);
    } catch (err) {
      setTranscribeStatus('');
      setAudioError(
        err instanceof Error
          ? err.message
          : 'Audio ko Hindi text mein convert nahi kar paaye.',
      );
    } finally {
      setTranscribing(false);
    }
  }, [audioTrack, transcribing, project.animationMode]);

  const handleApplyVoiceover = useCallback(
    async (result: GeneratedVoiceoverResult, scriptUsed: string) => {
      setIsPlaying(false);
      setAudioError('');
      setAudioAnalyzing(true);
      try {
        const analyzed = await analyzeAudioFile(result.file);
        setAudioTrack(analyzed);
        setProject((prev) => ({
          ...prev,
          script: scriptUsed,
          targetDuration: Math.max(10, Math.min(900, Math.round(analyzed.duration))),
          durationMode: 'auto-fit',
          loopToFill: false,
          customSlides: result.slides,
          audio: {
            ...prev.audio,
            enabled: true,
            ambientBed: false,
            autoSyncToAudio: true,
          },
        }));
        if (audioElRef.current) {
          audioElRef.current.currentTime = 0;
        }
        lastSlideIdxRef.current = -1;
        setCurrentTime(0);
        setAlignStatus(`${result.slides.length} slides voiceover ke exact time par auto-sync ho gayi!`);
      } catch (err) {
        setAudioError(
          err instanceof Error ? err.message : 'Generated audio load nahi ho saka.',
        );
      } finally {
        setAudioAnalyzing(false);
      }
    },
    [],
  );

  const parsedSlides = useMemo(
    () =>
      parseScriptToSlides(
        project.script,
        project.splitMode,
        project.animationMode,
        project.targetDuration,
        project.durationMode,
        project.fixedSlideDuration,
        project.loopToFill,
      ),
    [
      project.script,
      project.splitMode,
      project.animationMode,
      project.targetDuration,
      project.durationMode,
      project.fixedSlideDuration,
      project.loopToFill,
    ],
  );

  const syncedParsedSlides = useMemo(() => {
    if (!audioTrack || !project.audio.autoSyncToAudio || parsedSlides.length === 0) {
      return parsedSlides;
    }
    const cuePoints = computeSyncedCuePoints(
      parsedSlides.length,
      audioTrack,
      project.audio.syncMode,
      project.audio.syncSensitivity,
    );
    const durations = getAudioDurationsFromCues(audioTrack.duration, cuePoints);
    return parsedSlides.map((slide, idx) => ({
      ...slide,
      duration: durations[idx] ?? slide.duration,
    }));
  }, [
    parsedSlides,
    audioTrack,
    project.audio.autoSyncToAudio,
    project.audio.syncMode,
    project.audio.syncSensitivity,
  ]);

  const slides = project.customSlides ?? syncedParsedSlides;
  const totalDuration = useMemo(() => getTotalDuration(slides), [slides]);
  const theme = BROADCAST_THEMES[project.themeId] ?? BROADCAST_THEMES['prime-bulletin'];

  const activeHit = useMemo(
    () => findSlideAtTime(slides, currentTime),
    [slides, currentTime],
  );
  const activeSlideIndex = activeHit?.index ?? 0;

  // Keep playhead within bounds when totalDuration shrinks
  useEffect(() => {
    if (currentTime > totalDuration && totalDuration > 0) {
      setCurrentTime(0);
    }
  }, [totalDuration, currentTime]);

  // Sync audio volumes and ambient bed when settings or play state change
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.updateVolumes(project.audio);
      if (isPlaying && project.audio.enabled && project.audio.ambientBed && !audioTrack && !exportOpen) {
        audio.startAmbientBed(project.audio);
      } else {
        audio.stopAmbientBed();
      }
    }
    const el = audioElRef.current;
    if (el) {
      el.volume = Math.max(0, Math.min(1, project.audio.trackVolume));
      el.muted = !project.audio.enabled;
    }
  }, [isPlaying, project.audio, audioTrack, exportOpen]);

  // Synchronize HTML5 audio element play/pause with studio playback
  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !audioTrack) return;

    if (isPlaying && !exportOpen) {
      if (Math.abs(el.currentTime - currentTime) > 0.25) {
        el.currentTime = Math.min(audioTrack.duration, Math.max(0, currentTime));
      }
      void el.play().catch(() => {
        // Ignore autoplay refusal inside strict browsers
      });
    } else {
      el.pause();
    }
  }, [isPlaying, exportOpen, audioTrack]);

  // Smooth 60fps playback clock (locks directly to uploaded audio element to avoid drift!)
  useEffect(() => {
    if (!isPlaying || exportOpen || totalDuration <= 0) return;

    let rafId = 0;
    let lastNow = performance.now();
    const audio = getAudio();

    if (project.audio.enabled && project.audio.ambientBed && !audioTrack) {
      audio.startAmbientBed(project.audio);
    }

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;
      const el = audioElRef.current;

      if (audioTrack && el && !el.paused && el.readyState >= 2) {
        const audioT = el.currentTime;
        if (el.ended || audioT >= totalDuration - 0.02) {
          if (isLooping) {
            el.currentTime = 0;
            void el.play().catch(() => {});
            lastSlideIdxRef.current = -1;
            setCurrentTime(0);
          } else {
            el.pause();
            setCurrentTime(totalDuration);
            setIsPlaying(false);
          }
        } else {
          setCurrentTime(audioT);
        }
      } else {
        setCurrentTime((prev) => {
          let next = prev + dt;
          if (next >= totalDuration) {
            if (isLooping) {
              next = 0;
              if (el && audioTrack) {
                el.currentTime = 0;
              }
              lastSlideIdxRef.current = -1;
            } else {
              next = totalDuration;
              setIsPlaying(false);
            }
          }
          return next;
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isPlaying, isLooping, exportOpen, totalDuration, getAudio, project.audio, audioTrack]);

  // Trigger transition SFX when active slide changes during live playback
  useEffect(() => {
    if (!isPlaying || exportOpen || !activeHit) {
      lastSlideIdxRef.current = activeHit?.index ?? -1;
      return;
    }

    if (activeHit.index !== lastSlideIdxRef.current) {
      lastSlideIdxRef.current = activeHit.index;
      if (project.audio.enabled) {
        const audio = getAudio();
        if (activeHit.slide.layout === 'breaking') {
          audio.playImpact(project.audio);
        } else {
          audio.playWhoosh(project.audio, Math.min(0.45, project.fx.transitionSpeed * 0.55));
        }
      }
    }

    // Subtle typewriter tick SFX
    if (
      project.audio.enabled &&
      project.audio.typewriterTick &&
      activeHit.slide.animation === 'typewriter' &&
      activeHit.localTime < project.fx.transitionSpeed
    ) {
      const nowMs = performance.now();
      if (nowMs - lastTickTimeRef.current > 85) {
        lastTickTimeRef.current = nowMs;
        getAudio().playTypeTick(project.audio);
      }
    }
  }, [isPlaying, exportOpen, activeHit, project.audio, project.fx.transitionSpeed, getAudio]);

  // Pause preview when opening export modal
  useEffect(() => {
    if (exportOpen && isPlaying) {
      setIsPlaying(false);
    }
  }, [exportOpen, isPlaying]);

  const handleUpdateProject = useCallback((patch: Partial<ProjectState>) => {
    setProject((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateFx = useCallback((patch: Partial<FxSettings>) => {
    setProject((prev) => ({ ...prev, fx: { ...prev.fx, ...patch } }));
  }, []);

  const handleUpdateAudio = useCallback((patch: Partial<AudioSettings>) => {
    setProject((prev) => ({ ...prev, audio: { ...prev.audio, ...patch } }));
  }, []);

  const handleUpdateBranding = useCallback((patch: Partial<BrandingSettings>) => {
    setProject((prev) => ({ ...prev, branding: { ...prev.branding, ...patch } }));
  }, []);

  const handleLoadTemplate = useCallback((templateId: string) => {
    const tpl = SAMPLE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setIsPlaying(false);
    setCurrentTime(1.1);
    lastSlideIdxRef.current = -1;
    setProject((prev) => ({
      ...prev,
      script: tpl.script,
      aspectRatio: tpl.aspectRatio,
      themeId: tpl.themeId,
      targetDuration: tpl.targetDuration,
      durationMode: 'auto-fit',
      splitMode: 'paragraph',
      customSlides: null,
      branding: {
        ...prev.branding,
        channelName: tpl.channelName,
        liveLabel: tpl.liveLabel,
        locationLabel: tpl.locationLabel,
      },
    }));
  }, []);

  const handleJumpToSlide = useCallback(
    (index: number) => {
      if (index < 0 || index >= slides.length) return;
      let cursor = 0;
      for (let i = 0; i < index; i++) {
        cursor += slides[i].duration;
      }
      lastSlideIdxRef.current = -1;
      const settleOffset = isPlaying ? 0 : Math.min(slides[index].duration * 0.4, project.fx.transitionSpeed + 0.1);
      const nextT = cursor + settleOffset;
      if (audioElRef.current && audioTrack) {
        audioElRef.current.currentTime = Math.min(audioTrack.duration, Math.max(0, nextT));
      }
      setCurrentTime(nextT);
    },
    [slides, isPlaying, project.fx.transitionSpeed, audioTrack],
  );

  const handlePrevSlide = useCallback(() => {
    if (slides.length === 0) return;
    const target = activeHit && activeHit.localTime > 1.2 ? activeSlideIndex : Math.max(0, activeSlideIndex - 1);
    handleJumpToSlide(target);
  }, [slides.length, activeHit, activeSlideIndex, handleJumpToSlide]);

  const handleNextSlide = useCallback(() => {
    if (slides.length === 0) return;
    const target = (activeSlideIndex + 1) % slides.length;
    handleJumpToSlide(target);
  }, [slides.length, activeSlideIndex, handleJumpToSlide]);

  const handleTogglePlay = useCallback(() => {
    if (slides.length === 0) return;
    getAudio();
    if (!isPlaying && currentTime >= totalDuration - 0.05) {
      if (audioElRef.current && audioTrack) {
        audioElRef.current.currentTime = 0;
      }
      setCurrentTime(0);
      lastSlideIdxRef.current = -1;
    }
    setIsPlaying((prev) => !prev);
  }, [slides.length, isPlaying, currentTime, totalDuration, getAudio, audioTrack]);

  // Custom slide editors
  const ensureCustomSlides = useCallback(
    (updater: (list: Slide[]) => Slide[]) => {
      setProject((prev) => {
        const currentList =
          prev.customSlides ??
          parseScriptToSlides(
            prev.script,
            prev.splitMode,
            prev.animationMode,
            prev.targetDuration,
            prev.durationMode,
            prev.fixedSlideDuration,
            prev.loopToFill,
          );
        return { ...prev, customSlides: updater([...currentList]) };
      });
    },
    [],
  );

  const handleUpdateSlide = useCallback(
    (index: number, patch: Partial<Slide>) => {
      ensureCustomSlides((list) => {
        if (!list[index]) return list;
        list[index] = { ...list[index], ...patch };
        return list;
      });
    },
    [ensureCustomSlides],
  );

  const handleMoveSlide = useCallback(
    (index: number, dir: -1 | 1) => {
      ensureCustomSlides((list) => {
        const next = index + dir;
        if (next < 0 || next >= list.length) return list;
        const [item] = list.splice(index, 1);
        list.splice(next, 0, item);
        return list;
      });
    },
    [ensureCustomSlides],
  );

  const handleDuplicateSlide = useCallback(
    (index: number) => {
      ensureCustomSlides((list) => {
        const item = list[index];
        if (!item) return list;
        list.splice(index + 1, 0, {
          ...item,
          id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        });
        return list;
      });
    },
    [ensureCustomSlides],
  );

  const handleDeleteSlide = useCallback(
    (index: number) => {
      ensureCustomSlides((list) => {
        list.splice(index, 1);
        return list;
      });
    },
    [ensureCustomSlides],
  );

  const handleAddSlide = useCallback(() => {
    ensureCustomSlides((list) => {
      list.push({
        id: `custom-${Date.now()}`,
        headline: 'Breaking Headline Goes Here',
        body: 'Add concise news details or key update summary.',
        tag: 'UPDATE',
        animation: 'from-right',
        layout: 'headline',
        duration: 8,
      });
      return list;
    });
  }, [ensureCustomSlides]);

  const loadImageAsset = useCallback(async (file: File): Promise<LoadedSlideImage> => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`Could not load image "${file.name}".`));
      };
      img.src = url;
    });
    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return { id, name: file.name, url, element: img };
  }, []);

  const handleAttachSlideImage = useCallback(
    async (index: number, file: File) => {
      try {
        const asset = await loadImageAsset(file);
        setSlideImages((prev) => ({ ...prev, [asset.id]: asset }));
        ensureCustomSlides((list) => {
          const target = list[index];
          if (!target) return list;
          const nextMode =
            target.mediaMode === 'image' ? 'image' : 'both';
          list[index] = {
            ...target,
            imageId: asset.id,
            mediaMode: nextMode,
            imageFit: target.imageFit ?? 'cover',
            imageKenBurns: target.imageKenBurns ?? true,
          };
          return list;
        });
        handleJumpToSlide(index);
      } catch {
        // ignore invalid image file
      }
    },
    [loadImageAsset, ensureCustomSlides, handleJumpToSlide],
  );

  const handleRemoveSlideImage = useCallback(
    (index: number) => {
      ensureCustomSlides((list) => {
        const target = list[index];
        if (!target) return list;
        list[index] = {
          ...target,
          imageId: undefined,
          mediaMode: 'text',
        };
        return list;
      });
    },
    [ensureCustomSlides],
  );

  const handleAddImageSlides = useCallback(
    async (files: FileList) => {
      const fileArr = Array.from(files);
      if (fileArr.length === 0) return;
      const loaded: LoadedSlideImage[] = [];
      for (const file of fileArr) {
        try {
          loaded.push(await loadImageAsset(file));
        } catch {
          // skip unreadable image
        }
      }
      if (loaded.length === 0) return;

      setSlideImages((prev) => {
        const next = { ...prev };
        for (const item of loaded) {
          next[item.id] = item;
        }
        return next;
      });

      const insertAt = Math.min(slides.length, activeSlideIndex + 1);
      const directions = ['zoom-burst', 'from-left', 'from-right', 'from-bottom', 'from-top'] as const;
      ensureCustomSlides((list) => {
        const newSlides: Slide[] = loaded.map((asset, i) => ({
          id: `img-slide-${Date.now()}-${i}`,
          headline: asset.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '),
          body: '',
          tag: 'PHOTO',
          animation: directions[i % directions.length],
          layout: 'lower-third',
          duration: 6,
          mediaMode: 'image',
          imageId: asset.id,
          imageFit: 'cover',
          imageKenBurns: true,
        }));
        const safeIdx = Math.min(list.length, Math.max(0, insertAt));
        list.splice(safeIdx, 0, ...newSlides);
        return list;
      });
    },
    [loadImageAsset, ensureCustomSlides, slides.length, activeSlideIndex],
  );

  const handleAddSearchedImageFile = useCallback(
    async (file: File, label?: string) => {
      const asset = await loadImageAsset(file);
      setSlideImages((prev) => ({ ...prev, [asset.id]: asset }));
      const insertAt = Math.min(slides.length, activeSlideIndex + 1);
      const directions = ['zoom-burst', 'from-left', 'from-right', 'from-bottom', 'from-top'] as const;
      ensureCustomSlides((list) => {
        const cleanTitle = (label || file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '))
          .trim()
          .slice(0, 72);
        const newSlide: Slide = {
          id: `web-img-${Date.now()}`,
          headline: cleanTitle || 'Breaking Update',
          body: '',
          tag: 'PHOTO',
          animation: directions[insertAt % directions.length],
          layout: 'lower-third',
          duration: 6,
          mediaMode: 'image',
          imageId: asset.id,
          imageFit: 'cover',
          imageKenBurns: true,
        };
        const safeIdx = Math.min(list.length, Math.max(0, insertAt));
        list.splice(safeIdx, 0, newSlide);
        return list;
      });
      window.setTimeout(() => handleJumpToSlide(insertAt), 40);
    },
    [loadImageAsset, slides.length, activeSlideIndex, ensureCustomSlides, handleJumpToSlide],
  );

  const handleAutoMatchImages = useCallback(async () => {
    if (autoImaging || slides.length < 2) return;
    setIsPlaying(false);
    setAutoImageError('');
    setAutoImaging(true);
    setAutoImageStatus('Script padh kar matching photos dhoondh raha hoon…');
    try {
      const res = await applyAlternatingAutoImages({
        slides,
        onProgress: (p) => setAutoImageStatus(p.statusText),
      });
      setSlideImages((prev) => ({ ...prev, ...res.newImages }));
      setProject((prev) => ({
        ...prev,
        customSlides: res.updatedSlides,
      }));
      if (res.attachedCount === 0) {
        setAutoImageStatus('');
        setAutoImageError('Matching photos nahi mil saki — internet check karein ya Search button use karein.');
      } else {
        setAutoImageStatus(
          `${res.attachedCount} auto photos lag gayi! Video ab 1 Text → 1 Photo chalega.`,
        );
        lastSlideIdxRef.current = -1;
        setCurrentTime(0);
      }
    } catch (err) {
      setAutoImageStatus('');
      setAutoImageError(
        err instanceof Error ? err.message : 'Auto photos load nahi ho saki.',
      );
    } finally {
      setAutoImaging(false);
    }
  }, [autoImaging, slides]);

  const handleResetSlidesToScript = useCallback(() => {
    handleUpdateProject({ customSlides: null });
    setCurrentTime(0);
    setAutoImageStatus('');
    setAutoImageError('');
    lastSlideIdxRef.current = -1;
  }, [handleUpdateProject]);

  const handleTestSfx = useCallback(
    (kind: 'whoosh' | 'impact') => {
      const audio = getAudio();
      const testSettings = { ...project.audio, enabled: true };
      audio.updateVolumes(testSettings);
      if (kind === 'whoosh') {
        audio.playWhoosh(testSettings);
      } else {
        audio.playImpact(testSettings);
      }
    },
    [getAudio, project.audio],
  );

  const handleToggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => !prev);
  }, []);

  // Keyboard shortcuts (ignored when typing inside inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === ' ') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowRight') {
        handleNextSlide();
      } else if (e.key === 'ArrowLeft') {
        handlePrevSlide();
      } else if (e.key.toLowerCase() === 'f') {
        handleToggleFullscreen();
      } else if (e.key === 'Escape') {
        if (exportOpen) setExportOpen(false);
        else if (shareAppOpen) setShareAppOpen(false);
        else if (voiceoverOpen) setVoiceoverOpen(false);
        else if (imageSearchOpen) setImageSearchOpen(false);
        else if (isFullscreen) setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleNextSlide, handlePrevSlide, handleToggleFullscreen, exportOpen, shareAppOpen, voiceoverOpen, imageSearchOpen, isFullscreen]);

  return (
    <div className="flex h-[100dvh] w-full max-w-full flex-col overflow-hidden bg-[#0B0E14] text-[#F1F5F9]">
      {/* Top Bar: Clean 2-row compact bar on mobile, single-row 3-zone bar on desktop */}
      <header className="flex shrink-0 flex-wrap items-center justify-between border-b border-slate-800/90 bg-[#0F131C] px-3 pt-[env(safe-area-inset-top)] lg:h-14 lg:flex-nowrap lg:gap-8 lg:px-6 lg:pt-0">
        {/* Zone 1: Brand icon & wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('editor');
          }}
          className="order-1 flex items-center gap-2 py-2 lg:py-0 font-[family-name:var(--font-display)] text-base sm:text-xl font-extrabold tracking-wide text-white whitespace-nowrap shrink-0"
        >
          <img
            src="/pwa-192x192.png"
            alt="Breaking 24 Sports"
            className="h-7 w-7 rounded-md border border-slate-700/80 object-cover bg-[#070B18] shrink-0"
          />
          <span>NewsCast Studio</span>
        </a>

        {/* Zone 2: 4 clean single-line navigation tabs (full-width row on mobile) */}
        <nav className="order-3 flex w-full items-center justify-between border-t border-slate-800/70 lg:order-2 lg:w-auto lg:justify-center lg:gap-6 lg:border-t-0">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex-1 lg:flex-none py-2.5 lg:py-4 text-center text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-[#E11D48]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Install/Share App + Export Video */}
        <div className="order-2 flex items-center gap-1.5 sm:gap-2 py-2 lg:order-3 lg:py-0 shrink-0">
          <button
            type="button"
            onClick={() => setShareAppOpen(true)}
            aria-label="Share or Download App"
            title="Share or Download App"
            className="flex items-center gap-1 rounded-md border border-slate-700 bg-[#171E2E] px-2.5 py-1.5 lg:px-3 lg:py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" />
            <span>Share</span>
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="rounded-md bg-[#E11D48] px-3 py-1.5 lg:px-4 lg:py-2 text-xs font-semibold text-white hover:bg-[#BE123C] transition-colors whitespace-nowrap shrink-0"
          >
            Export Video
          </button>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex flex-1 min-h-0 min-w-0 w-full flex-col-reverse lg:flex-row overflow-hidden">
        {/* Left Inspector Sidebar (bottom scrollable sheet on mobile) */}
        <aside className="studio-scroll h-[38dvh] max-h-[38dvh] w-full min-w-0 lg:h-auto lg:max-h-none lg:w-[372px] shrink-0 overflow-y-auto overflow-x-hidden border-t lg:border-t-0 lg:border-r border-slate-800/90 bg-[#10151F] p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] lg:p-5">
          <InspectorPanels
            activeTab={activeTab}
            project={project}
            slides={slides}
            totalDuration={totalDuration}
            activeSlideIndex={activeSlideIndex}
            onUpdateProject={handleUpdateProject}
            onUpdateFx={handleUpdateFx}
            onUpdateAudio={handleUpdateAudio}
            onUpdateBranding={handleUpdateBranding}
            onLoadTemplate={handleLoadTemplate}
            onUpdateSlide={handleUpdateSlide}
            onMoveSlide={handleMoveSlide}
            onDuplicateSlide={handleDuplicateSlide}
            onDeleteSlide={handleDeleteSlide}
            onAddSlide={handleAddSlide}
            onResetSlidesToScript={handleResetSlidesToScript}
            onJumpToSlide={handleJumpToSlide}
            onTestSfx={handleTestSfx}
            audioTrack={audioTrack}
            audioAnalyzing={audioAnalyzing}
            audioError={audioError}
            onUploadAudio={handleUploadAudio}
            onRemoveAudio={handleRemoveAudio}
            onTranscribeHindi={handleTranscribeHindi}
            transcribing={transcribing}
            transcribeStatus={transcribeStatus}
            onAlignScript={handleAlignScript}
            aligning={aligning}
            alignStatus={alignStatus}
            slideImages={slideImages}
            onAttachSlideImage={handleAttachSlideImage}
            onRemoveSlideImage={handleRemoveSlideImage}
            onAddImageSlides={handleAddImageSlides}
            onOpenImageSearch={(idx) => {
              setImageSearchTargetIdx(idx);
              setImageSearchOpen(true);
            }}
            onOpenVoiceover={() => setVoiceoverOpen(true)}
            onAutoMatchImages={() => void handleAutoMatchImages()}
            autoImaging={autoImaging}
            autoImageStatus={autoImageStatus}
            autoImageError={autoImageError}
          />
        </aside>

        {/* Live Broadcast Stage */}
        <CanvasStage
          project={project}
          slides={slides}
          theme={theme}
          currentTime={currentTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          isLooping={isLooping}
          isFullscreen={isFullscreen}
          onTogglePlay={handleTogglePlay}
          onSeek={(t) => {
            const clamped = Math.max(0, Math.min(totalDuration, t));
            lastSlideIdxRef.current = -1;
            if (audioElRef.current && audioTrack) {
              audioElRef.current.currentTime = Math.min(audioTrack.duration, clamped);
            }
            setCurrentTime(clamped);
          }}
          onPrevSlide={handlePrevSlide}
          onNextSlide={handleNextSlide}
          onRestart={() => {
            lastSlideIdxRef.current = -1;
            if (audioElRef.current && audioTrack) {
              audioElRef.current.currentTime = 0;
            }
            setCurrentTime(0);
            setIsPlaying(true);
          }}
          onToggleLoop={() => setIsLooping((p) => !p)}
          onToggleMute={() => handleUpdateAudio({ enabled: !project.audio.enabled })}
          onToggleFullscreen={handleToggleFullscreen}
          onChangeAspectRatio={(ratio: AspectRatio) => handleUpdateProject({ aspectRatio: ratio })}
          onSnapshot={() => captureCurrentFramePng(project, slides, theme, currentTime, slideImages)}
          audioTrack={audioTrack}
          slideImages={slideImages}
        />
      </main>

      {/* Hidden synchronized audio track player */}
      {audioTrack && (
        <audio
          ref={audioElRef}
          src={audioTrack.objectUrl}
          preload="auto"
          className="hidden"
        />
      )}

      {/* Video Export Modal */}
      <ExportModal
        open={exportOpen}
        project={project}
        slides={slides}
        theme={theme}
        totalDuration={totalDuration}
        audioTrack={audioTrack}
        slideImages={slideImages}
        onUpdateProject={handleUpdateProject}
        onClose={() => setExportOpen(false)}
      />

      {/* Install & Share App Modal */}
      <AppShareModal
        open={shareAppOpen}
        onClose={() => setShareAppOpen(false)}
      />

      {/* Online Image Search Modal (Cricket & News Photos) */}
      <ImageSearchModal
        open={imageSearchOpen}
        targetSlideIndex={imageSearchTargetIdx}
        totalSlides={slides.length}
        onAddImageFileAsSlide={handleAddSearchedImageFile}
        onAttachImageFileToSlide={handleAttachSlideImage}
        onClose={() => setImageSearchOpen(false)}
      />

      {/* Free Text-to-Audio Voiceover Generator (8-10+ Min) */}
      <VoiceoverModal
        open={voiceoverOpen}
        initialScript={project.script}
        animationMode={project.animationMode}
        onApplyVoiceover={handleApplyVoiceover}
        onClose={() => setVoiceoverOpen(false)}
      />
    </div>
  );
}
