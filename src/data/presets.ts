import { BroadcastTheme, ProjectState, ThemeId } from '../types';

export const BROADCAST_THEMES: Record<ThemeId, BroadcastTheme> = {
  'prime-bulletin': {
    id: 'prime-bulletin',
    name: 'Prime Bulletin',
    description: 'Deep navy broadcast desk with crimson breaking rules and crisp white type.',
    bgPrimary: '#081120',
    bgSecondary: '#0F223D',
    bgAccentGlow: 'rgba(225, 29, 72, 0.22)',
    surface: 'rgba(11, 22, 42, 0.88)',
    surfaceBorder: 'rgba(148, 163, 184, 0.22)',
    accent: '#E11D48',
    accentSecondary: '#F59E0B',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textOnAccent: '#FFFFFF',
    tickerBg: '#060B16',
    tickerText: '#F8FAFC',
    gridColor: 'rgba(148, 163, 184, 0.08)',
    particleColor: 'rgba(248, 250, 252, 0.35)',
    isLight: false,
  },
  'breaking-red': {
    id: 'breaking-red',
    name: 'Breaking Red',
    description: 'High-impact crimson newsroom stage with diagonal broadcast sweeps.',
    bgPrimary: '#140509',
    bgSecondary: '#350B16',
    bgAccentGlow: 'rgba(239, 68, 68, 0.34)',
    surface: 'rgba(24, 6, 11, 0.9)',
    surfaceBorder: 'rgba(251, 113, 133, 0.28)',
    accent: '#EF4444',
    accentSecondary: '#FBBF24',
    textPrimary: '#FFFFFF',
    textSecondary: '#FECDD3',
    textOnAccent: '#FFFFFF',
    tickerBg: '#7F1D1D',
    tickerText: '#FFFFFF',
    gridColor: 'rgba(251, 113, 133, 0.09)',
    particleColor: 'rgba(251, 191, 36, 0.45)',
    isLight: false,
  },
  'market-desk': {
    id: 'market-desk',
    name: 'Market Desk',
    description: 'Financial terminal charcoal with emerald pulse lines and brass numerals.',
    bgPrimary: '#081210',
    bgSecondary: '#0E2420',
    bgAccentGlow: 'rgba(16, 185, 129, 0.22)',
    surface: 'rgba(9, 24, 21, 0.88)',
    surfaceBorder: 'rgba(52, 211, 153, 0.24)',
    accent: '#10B981',
    accentSecondary: '#F59E0B',
    textPrimary: '#F0FDF4',
    textSecondary: '#A7F3D0',
    textOnAccent: '#042F2E',
    tickerBg: '#04120F',
    tickerText: '#D1FAE5',
    gridColor: 'rgba(52, 211, 153, 0.09)',
    particleColor: 'rgba(110, 231, 183, 0.32)',
    isLight: false,
  },
  'editorial-light': {
    id: 'editorial-light',
    name: 'Broadsheet Light',
    description: 'Crisp studio ivory paper backdrop with bold ink headlines and crimson bar.',
    bgPrimary: '#F5F2EB',
    bgSecondary: '#E7E2D6',
    bgAccentGlow: 'rgba(220, 38, 38, 0.12)',
    surface: 'rgba(255, 255, 255, 0.94)',
    surfaceBorder: 'rgba(15, 23, 42, 0.16)',
    accent: '#DC2626',
    accentSecondary: '#0F172A',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textOnAccent: '#FFFFFF',
    tickerBg: '#0F172A',
    tickerText: '#F8FAFC',
    gridColor: 'rgba(15, 23, 42, 0.06)',
    particleColor: 'rgba(15, 23, 42, 0.14)',
    isLight: true,
  },
  'midnight-gold': {
    id: 'midnight-gold',
    name: 'Midnight Gold',
    description: 'Prestige documentary charcoal with warm brass studio light beams.',
    bgPrimary: '#0E0D0B',
    bgSecondary: '#221D15',
    bgAccentGlow: 'rgba(217, 119, 6, 0.24)',
    surface: 'rgba(20, 18, 14, 0.9)',
    surfaceBorder: 'rgba(245, 158, 11, 0.26)',
    accent: '#D97706',
    accentSecondary: '#FDE68A',
    textPrimary: '#FEF3C7',
    textSecondary: '#D6CFC0',
    textOnAccent: '#140F06',
    tickerBg: '#16120B',
    tickerText: '#FEF3C7',
    gridColor: 'rgba(245, 158, 11, 0.08)',
    particleColor: 'rgba(253, 230, 138, 0.35)',
    isLight: false,
  },
};

export const THEME_LIST: BroadcastTheme[] = Object.values(BROADCAST_THEMES);

export interface SampleTemplate {
  id: string;
  title: string;
  subtitle: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  themeId: ThemeId;
  targetDuration: number;
  channelName: string;
  liveLabel: string;
  locationLabel: string;
  script: string;
}

export const SAMPLE_TEMPLATES: SampleTemplate[] = [
  {
    id: 'hindi-bulletin',
    title: 'Hindi News Bulletin',
    subtitle: 'Full broadcast headline script in Hindi',
    aspectRatio: '16:9',
    themeId: 'prime-bulletin',
    targetDuration: 600,
    channelName: 'PUBLIC SAMACHAR',
    liveLabel: 'LIVE',
    locationLabel: 'NEW DELHI',
    script: `नमस्कार, स्वागत है आपका आज के मुख्य समाचार बुलेटिन में | देश और दुनिया की हर बड़ी खबर सबसे पहले

ब्रेकिंग न्यूज़: डिजिटल इंडिया ने रचा नया इतिहास | देशभर में तेज रफ्तार इंटरनेट सेवा का विस्तार अब ग्रामीण क्षेत्रों तक पहुंच चुका है

मौसम अपडेट: उत्तर भारत में बदला मौसम का मिजाज | अगले 48 घंटों में कई राज्यों में हल्की बारिश और ठंडी हवाओं की संभावना

व्यापार जगत: शेयर बाजार में आज जोरदार उछाल दर्ज किया गया | निवेशकों के भरोसे से प्रमुख सूचकांक नए स्तर पर पहुंचे

खेल समाचार: अंतरराष्ट्रीय टूर्नामेंट में शानदार प्रदर्शन | युवा खिलाड़ियों ने बेहतरीन टीम वर्क के साथ जीता दर्शकों का दिल

शिक्षा और रोजगार: युवाओं के लिए कौशल विकास के नए अवसर | तकनीकी प्रशिक्षण केंद्रों में इस वर्ष रिकॉर्ड नामांकन हुए हैं

विज्ञान और तकनीक: अंतरिक्ष अनुसंधान में एक और बड़ी कामयाबी | नए उपग्रह के प्रक्षेपण से संचार और मौसम की सटीक जानकारी मिलेगी

कृषि समाचार: आधुनिक तकनीक से किसानों की आय में बढ़ोतरी | स्मार्ट सिंचाई और फसल निगरानी प्रणाली का बढ़ता उपयोग

स्वास्थ्य सलाह: बदलते मौसम में सेहत का रखें विशेष ध्यान | विशेषज्ञों ने नियमित व्यायाम और संतुलित आहार की सलाह दी

देखते रहिए आज का विशेष प्रसारण | ताजा खबरों और हर अपडेट के लिए हमारे साथ जुड़े रहें`,
  },
  {
    id: 'english-brief',
    title: 'Global News Desk',
    subtitle: 'Sharp English market & headline roundup',
    aspectRatio: '16:9',
    themeId: 'market-desk',
    targetDuration: 180,
    channelName: 'WORLD BRIEF 24',
    liveLabel: 'LIVE',
    locationLabel: 'LONDON',
    script: `BREAKING: Global transit corridors announce record upgrades | Major rail and port automation projects open across three continents this quarter

MARKETS: Energy indices stabilize after early morning swings | Analysts point to stronger industrial demand and balanced seasonal reserves

TECHNOLOGY: Next-generation battery facilities scale production | Faster charging cycles promise longer range for commercial transport fleets

CLIMATE: Coastal cities unveil unified flood resilience framework | Sensor-driven drainage networks are now active in twelve metropolitan hubs

SCIENCE: Deep-ocean survey maps previously uncharted ridge | High-resolution sonar reveals thriving mineral-vent ecosystems two miles below surface

SPORTS: Championship finals draw record international broadcast audience | Overtime thriller secures a dramatic victory in the closing seconds

SPECIAL: Evening edition continues with full field reports | Stay tuned for detailed economic briefs and live studio updates`,
  },
  {
    id: 'vertical-reel',
    title: 'TikTok / Shorts Headlines',
    subtitle: 'Fast-paced 9:16 vertical news bites',
    aspectRatio: '9:16',
    themeId: 'breaking-red',
    targetDuration: 60,
    channelName: 'DAILY PULSE',
    liveLabel: 'UPDATE',
    locationLabel: 'INDIA',
    script: `BIG UPDATE: 5 Headlines You Need To Know Today | Swipe through in 60 seconds

Headline 1: Solar power generation hits a brand new peak | Clean energy now powers millions of additional homes every day

Headline 2: High-speed metro corridors expand into new suburbs | Daily commute times expected to drop by nearly forty percent

Headline 3: Record number of local startups launch export lines | Made-at-home goods reach new shelves across Europe and Asia

Headline 4: Community libraries go fully digital nationwide | Free audiobooks and learning archives open to every student

Follow for tomorrow's fast broadcast briefing | Fresh headlines dropped daily`,
  },
];

export const DEFAULT_PROJECT_STATE: ProjectState = {
  script: SAMPLE_TEMPLATES[0].script,
  splitMode: 'paragraph',
  aspectRatio: '16:9',
  targetDuration: 600, // 10 minutes default as requested
  durationMode: 'auto-fit',
  fixedSlideDuration: 8,
  loopToFill: true,
  themeId: 'prime-bulletin',
  animationMode: 'auto-mix',
  customSlides: null,
  fx: {
    flashImpact: true,
    lightSweep: true,
    particles: true,
    scanlines: true,
    gridMotion: true,
    cameraDrift: true,
    showTicker: true,
    showTopBug: true,
    showProgressBar: true,
    showClock: true,
    vignette: true,
    audioReactive: true,
    tickerSpeed: 120,
    fontScale: 1,
    transitionSpeed: 0.85,
    textShadowGlow: 0.6,
  },
  audio: {
    enabled: true,
    whooshSfx: true,
    impactSfx: true,
    typewriterTick: false,
    ambientBed: true,
    masterVolume: 0.7,
    bedVolume: 0.25,
    trackVolume: 1.0,
    autoSyncToAudio: true,
    syncMode: 'pauses',
    syncSensitivity: 'medium',
  },
  branding: {
    channelName: SAMPLE_TEMPLATES[0].channelName,
    liveLabel: SAMPLE_TEMPLATES[0].liveLabel,
    locationLabel: SAMPLE_TEMPLATES[0].locationLabel,
    tickerPrefix: 'BREAKING',
    customTicker: '',
    useScriptAsTicker: true,
  },
  exportResolution: '1080p',
  exportFps: 30,
};
