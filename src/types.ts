export type AspectRatio = '16:9' | '9:16' | '1:1';

export type AnimationDirection =
  | 'from-left'
  | 'from-right'
  | 'from-top'
  | 'from-bottom'
  | 'zoom-burst'
  | 'split-curtain'
  | 'typewriter'
  | 'angle-sweep';

export type AnimationMode = 'auto-mix' | 'four-way' | AnimationDirection;

export type ThemeId =
  | 'prime-bulletin'
  | 'breaking-red'
  | 'market-desk'
  | 'editorial-light'
  | 'midnight-gold';

export type SplitMode = 'smart' | 'line' | 'paragraph' | 'sentence';

export type SlideLayout = 'headline' | 'lower-third' | 'breaking' | 'quote' | 'split-band';
export type SlideMediaMode = 'text' | 'image' | 'both';
export type SlideImageFit = 'cover' | 'contain';

export interface LoadedSlideImage {
  id: string;
  name: string;
  url: string;
  element: HTMLImageElement;
}

export interface Slide {
  id: string;
  headline: string;
  body: string;
  tag: string;
  animation: AnimationDirection;
  layout: SlideLayout;
  duration: number; // seconds
  mediaMode?: SlideMediaMode;
  imageId?: string;
  imageFit?: SlideImageFit;
  imageKenBurns?: boolean;
}

export interface FxSettings {
  flashImpact: boolean;
  lightSweep: boolean;
  particles: boolean;
  scanlines: boolean;
  gridMotion: boolean;
  cameraDrift: boolean;
  showTicker: boolean;
  showTopBug: boolean;
  showProgressBar: boolean;
  showClock: boolean;
  vignette: boolean;
  audioReactive: boolean;
  tickerSpeed: number; // pixels per second base (60 - 220)
  fontScale: number; // 0.75 - 1.35
  transitionSpeed: number; // 0.4 - 1.6 seconds
  textShadowGlow: number; // 0 - 1
}

export interface AudioSettings {
  enabled: boolean;
  whooshSfx: boolean;
  impactSfx: boolean;
  typewriterTick: boolean;
  ambientBed: boolean;
  masterVolume: number; // 0 - 1
  bedVolume: number; // 0 - 1
  trackVolume: number; // 0 - 1 uploaded audio volume
  autoSyncToAudio: boolean;
  syncMode: 'pauses' | 'beats' | 'even';
  syncSensitivity: 'low' | 'medium' | 'high';
}

export interface BrandingSettings {
  channelName: string;
  liveLabel: string;
  locationLabel: string;
  tickerPrefix: string;
  customTicker: string;
  useScriptAsTicker: boolean;
}

export interface ProjectState {
  script: string;
  splitMode: SplitMode;
  aspectRatio: AspectRatio;
  targetDuration: number; // seconds (up to 600 = 10 min)
  durationMode: 'auto-fit' | 'fixed-per-slide';
  fixedSlideDuration: number;
  loopToFill: boolean;
  themeId: ThemeId;
  animationMode: AnimationMode;
  customSlides: Slide[] | null;
  fx: FxSettings;
  audio: AudioSettings;
  branding: BrandingSettings;
  exportResolution: '720p' | '1080p';
  exportFps: 30 | 60;
}

export interface BroadcastTheme {
  id: ThemeId;
  name: string;
  description: string;
  bgPrimary: string;
  bgSecondary: string;
  bgAccentGlow: string;
  surface: string;
  surfaceBorder: string;
  accent: string;
  accentSecondary: string;
  textPrimary: string;
  textSecondary: string;
  textOnAccent: string;
  tickerBg: string;
  tickerText: string;
  gridColor: string;
  particleColor: string;
  isLight: boolean;
}

export interface ResolutionSpec {
  width: number;
  height: number;
  label: string;
  platform: string;
}

export const ASPECT_RESOLUTIONS: Record<AspectRatio, Record<'720p' | '1080p', ResolutionSpec>> = {
  '16:9': {
    '720p': { width: 1280, height: 720, label: '1280 × 720', platform: 'YouTube HD' },
    '1080p': { width: 1920, height: 1080, label: '1920 × 1080', platform: 'YouTube Full HD' },
  },
  '9:16': {
    '720p': { width: 720, height: 1280, label: '720 × 1280', platform: 'TikTok / Reels HD' },
    '1080p': { width: 1080, height: 1920, label: '1080 × 1920', platform: 'TikTok / Reels Full HD' },
  },
  '1:1': {
    '720p': { width: 720, height: 720, label: '720 × 720', platform: 'Square HD' },
    '1080p': { width: 1080, height: 1080, label: '1080 × 1080', platform: 'Square Full HD' },
  },
};

export interface DirectionMeta {
  id: AnimationDirection;
  label: string;
  shortLabel: string;
  arrow: string;
}

export const DIRECTION_LIST: DirectionMeta[] = [
  { id: 'from-left', label: 'Slide from Left', shortLabel: 'Left', arrow: '→' },
  { id: 'from-right', label: 'Slide from Right', shortLabel: 'Right', arrow: '←' },
  { id: 'from-top', label: 'Drop from Top', shortLabel: 'Top', arrow: '↓' },
  { id: 'from-bottom', label: 'Rise from Bottom', shortLabel: 'Bottom', arrow: '↑' },
  { id: 'zoom-burst', label: 'Breaking Zoom', shortLabel: 'Zoom', arrow: '⊕' },
  { id: 'split-curtain', label: 'Center Split Wipe', shortLabel: 'Split', arrow: '↔' },
  { id: 'typewriter', label: 'Teleprinter Type', shortLabel: 'Type', arrow: '▏' },
  { id: 'angle-sweep', label: 'Diagonal Sweep', shortLabel: 'Sweep', arrow: '↗' },
];

export const DIRECTION_META_MAP: Record<AnimationDirection, DirectionMeta> = DIRECTION_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AnimationDirection, DirectionMeta>,
);
