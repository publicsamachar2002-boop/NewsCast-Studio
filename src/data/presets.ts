import {
  BackgroundCategory,
  BackgroundPattern,
  BroadcastTheme,
  ProjectState,
  Slide,
  ThemeId,
} from '../types';

export const BACKGROUND_CATEGORIES: { id: 'all' | BackgroundCategory; label: string }[] = [
  { id: 'all', label: 'All 56' },
  { id: 'newsroom', label: 'Newsroom' },
  { id: 'vibrant', label: 'Vibrant' },
  { id: 'tech', label: 'Tech' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'warm', label: 'Warm' },
  { id: 'light', label: 'Light' },
];

interface ThemeSeed {
  id: string;
  name: string;
  description: string;
  category: BackgroundCategory;
  pattern: BackgroundPattern;
  bg1: string;
  bg2: string;
  accent: string;
  accent2: string;
  glow: string;
  isLight?: boolean;
  tickerBg?: string;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function luminance(hex: string): number {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function buildTheme(seed: ThemeSeed): BroadcastTheme {
  const isLight = Boolean(seed.isLight);
  const textOnAccent = luminance(seed.accent) > 0.62 ? '#0B0E14' : '#FFFFFF';
  return {
    id: seed.id,
    name: seed.name,
    description: seed.description,
    category: seed.category,
    pattern: seed.pattern,
    bgPrimary: seed.bg1,
    bgSecondary: seed.bg2,
    bgAccentGlow: hexToRgba(seed.glow, isLight ? 0.16 : 0.28),
    surface: isLight ? 'rgba(255, 255, 255, 0.92)' : hexToRgba(seed.bg1, 0.84),
    surfaceBorder: isLight ? 'rgba(15, 23, 42, 0.16)' : hexToRgba(seed.accent2, 0.26),
    accent: seed.accent,
    accentSecondary: seed.accent2,
    textPrimary: isLight ? '#0F172A' : '#F8FAFC',
    textSecondary: isLight ? '#334155' : '#CBD5E1',
    textOnAccent,
    tickerBg: seed.tickerBg ?? (isLight ? '#0F172A' : hexToRgba(seed.bg1, 0.96)),
    tickerText: '#F8FAFC',
    gridColor: isLight ? 'rgba(15, 23, 42, 0.07)' : hexToRgba(seed.accent2, 0.1),
    particleColor: isLight ? hexToRgba(seed.accent, 0.24) : hexToRgba(seed.accent2, 0.42),
    isLight,
  };
}

// 56 Distinct Animated Broadcast Backgrounds across 6 Mood Categories & 12 Procedural Patterns
const THEME_SEEDS: ThemeSeed[] = [
  // --- 1. NEWSROOM (10) ---
  { id: 'prime-bulletin', name: 'Prime Bulletin', description: 'Navy desk · globe wireframe', category: 'newsroom', pattern: 'globe-grid', bg1: '#071120', bg2: '#0F2544', accent: '#E11D48', accent2: '#F59E0B', glow: '#E11D48' },
  { id: 'breaking-red', name: 'Breaking Red', description: 'Crimson alert · diagonal stripes', category: 'newsroom', pattern: 'diagonal-stripes', bg1: '#160409', bg2: '#3B0A17', accent: '#EF4444', accent2: '#FBBF24', glow: '#EF4444', tickerBg: '#7F1D1D' },
  { id: 'world-desk', name: 'World Desk Blue', description: 'Royal blue · radar rings', category: 'newsroom', pattern: 'concentric-radar', bg1: '#07132A', bg2: '#133163', accent: '#38BDF8', accent2: '#E2E8F0', glow: '#0EA5E9' },
  { id: 'headline-slate', name: 'Headline Slate', description: 'Charcoal steel · studio rays', category: 'newsroom', pattern: 'studio-rays', bg1: '#0C1117', bg2: '#1E293B', accent: '#F43F5E', accent2: '#94A3B8', glow: '#F43F5E' },
  { id: 'parliament-navy', name: 'Capital Navy', description: 'Midnight blue · prism beams', category: 'newsroom', pattern: 'prism-beams', bg1: '#060D1E', bg2: '#172554', accent: '#F59E0B', accent2: '#60A5FA', glow: '#3B82F6' },
  { id: 'urgent-maroon', name: 'Urgent Bulletin', description: 'Dark maroon · halftone pulse', category: 'newsroom', pattern: 'halftone-matrix', bg1: '#1A070C', bg2: '#4A0F1E', accent: '#FB7185', accent2: '#FDE047', glow: '#E11D48' },
  { id: 'debate-arena', name: 'Debate Arena', description: 'Indigo crimson split · wave', category: 'newsroom', pattern: 'wave-ribbons', bg1: '#0B1026', bg2: '#2B0D22', accent: '#EF4444', accent2: '#38BDF8', glow: '#6366F1' },
  { id: 'evening-anchor', name: 'Evening Anchor', description: 'Cobalt dark · hex lattice', category: 'newsroom', pattern: 'hex-lattice', bg1: '#070F1F', bg2: '#173056', accent: '#0EA5E9', accent2: '#FBBF24', glow: '#0284C7' },
  { id: 'weather-live', name: 'Weather Radar', description: 'Storm teal · radar sweep', category: 'newsroom', pattern: 'concentric-radar', bg1: '#061A20', bg2: '#0E3A47', accent: '#22D3EE', accent2: '#FDE047', glow: '#06B6D4' },
  { id: 'sports-flash', name: 'Sports Flash', description: 'Dark stadium · diagonal beams', category: 'newsroom', pattern: 'diagonal-stripes', bg1: '#071914', bg2: '#103B2E', accent: '#22C55E', accent2: '#FACC15', glow: '#10B981' },

  // --- 2. VIBRANT / SOCIAL (10) ---
  { id: 'electric-indigo', name: 'Electric Indigo', description: 'Purple blue · aurora bands', category: 'vibrant', pattern: 'aurora-curtain', bg1: '#140B33', bg2: '#311068', accent: '#EC4899', accent2: '#22D3EE', glow: '#A855F7' },
  { id: 'neon-magenta', name: 'Neon Magenta', description: 'Deep plum · soft bokeh', category: 'vibrant', pattern: 'soft-bokeh', bg1: '#1A061C', bg2: '#4A0E4E', accent: '#F43F5E', accent2: '#FDE047', glow: '#EC4899' },
  { id: 'tiktok-pulse', name: 'Pulse Cyan-Pink', description: 'Jet black · prism beams', category: 'vibrant', pattern: 'prism-beams', bg1: '#080B14', bg2: '#161C30', accent: '#FE2C55', accent2: '#25F4EE', glow: '#25F4EE' },
  { id: 'violet-wave', name: 'Violet Wave', description: 'Royal violet · wave ribbons', category: 'vibrant', pattern: 'wave-ribbons', bg1: '#120829', bg2: '#2E1065', accent: '#C084FC', accent2: '#38BDF8', glow: '#9333EA' },
  { id: 'acid-lime', name: 'Street Lime', description: 'Deep olive · halftone dots', category: 'vibrant', pattern: 'halftone-matrix', bg1: '#0B1407', bg2: '#1D320F', accent: '#A3E635', accent2: '#FFFFFF', glow: '#84CC16' },
  { id: 'coral-pop', name: 'Coral Pop', description: 'Berry dark · studio rays', category: 'vibrant', pattern: 'studio-rays', bg1: '#1E0812', bg2: '#4E1529', accent: '#FB7185', accent2: '#FDBA74', glow: '#F43F5E' },
  { id: 'aqua-rush', name: 'Aqua Rush', description: 'Deep ocean · aurora curtain', category: 'vibrant', pattern: 'aurora-curtain', bg1: '#041C24', bg2: '#0B4657', accent: '#2DD4BF', accent2: '#FDE047', glow: '#14B8A6' },
  { id: 'grape-soda', name: 'Grape Energy', description: 'Deep berry · diagonal stripes', category: 'vibrant', pattern: 'diagonal-stripes', bg1: '#1A0930', bg2: '#4C1D95', accent: '#F472B6', accent2: '#A78BFA', glow: '#C084FC' },
  { id: 'turbo-cobalt', name: 'Turbo Cobalt', description: 'Electric blue · starfield', category: 'vibrant', pattern: 'starfield-drift', bg1: '#060E36', bg2: '#1D4ED8', accent: '#FACC15', accent2: '#67E8F9', glow: '#38BDF8' },
  { id: 'festival-glow', name: 'Festival Glow', description: 'Dark magenta · bokeh lights', category: 'vibrant', pattern: 'soft-bokeh', bg1: '#230719', bg2: '#5B1136', accent: '#F59E0B', accent2: '#F472B6', glow: '#FB923C' },

  // --- 3. TECH & MARKET (10) ---
  { id: 'market-desk', name: 'Market Desk', description: 'Terminal dark · globe grid', category: 'tech', pattern: 'globe-grid', bg1: '#071210', bg2: '#0E2924', accent: '#10B981', accent2: '#F59E0B', glow: '#10B981' },
  { id: 'synth-horizon', name: 'Synth Horizon', description: 'Retrowave · perspective floor', category: 'tech', pattern: 'perspective-floor', bg1: '#0C0620', bg2: '#260E4A', accent: '#F43F5E', accent2: '#22D3EE', glow: '#A855F7' },
  { id: 'cyber-matrix', name: 'Cyber Matrix', description: 'Carbon green · hex lattice', category: 'tech', pattern: 'hex-lattice', bg1: '#05120A', bg2: '#0D331B', accent: '#4ADE80', accent2: '#2DD4BF', glow: '#22C55E' },
  { id: 'quantum-cyan', name: 'Quantum Cyan', description: 'Deep cyber · perspective floor', category: 'tech', pattern: 'perspective-floor', bg1: '#040F1C', bg2: '#0B2D47', accent: '#06B6D4', accent2: '#818CF8', glow: '#22D3EE' },
  { id: 'crypto-noir', name: 'Crypto Noir', description: 'Obsidian · radar rings', category: 'tech', pattern: 'concentric-radar', bg1: '#09090B', bg2: '#18181B', accent: '#F59E0B', accent2: '#22D3EE', glow: '#F59E0B' },
  { id: 'ai-lab', name: 'Neural Blue', description: 'Deep slate · wave ribbons', category: 'tech', pattern: 'wave-ribbons', bg1: '#060D1B', bg2: '#112548', accent: '#3B82F6', accent2: '#34D399', glow: '#60A5FA' },
  { id: 'fintech-teal', name: 'Fintech Teal', description: 'Pine teal · halftone matrix', category: 'tech', pattern: 'halftone-matrix', bg1: '#061717', bg2: '#0F3636', accent: '#2DD4BF', accent2: '#FCD34D', glow: '#0D9488' },
  { id: 'space-probe', name: 'Deep Space', description: 'Cosmos black · starfield drift', category: 'tech', pattern: 'starfield-drift', bg1: '#030612', bg2: '#0D1533', accent: '#60A5FA', accent2: '#E2E8F0', glow: '#6366F1' },
  { id: 'laser-grid', name: 'Laser Grid', description: 'Midnight teal · perspective floor', category: 'tech', pattern: 'perspective-floor', bg1: '#050D12', bg2: '#0E2430', accent: '#34D399', accent2: '#38BDF8', glow: '#10B981' },
  { id: 'circuit-amber', name: 'Silicon Amber', description: 'Graphite · hex lattice', category: 'tech', pattern: 'hex-lattice', bg1: '#100E0A', bg2: '#292214', accent: '#FBBF24', accent2: '#FB923C', glow: '#D97706' },

  // --- 4. CINEMATIC & DOCUMENTARY (10) ---
  { id: 'midnight-gold', name: 'Midnight Gold', description: 'Charcoal brass · studio rays', category: 'cinematic', pattern: 'studio-rays', bg1: '#0E0D0B', bg2: '#262016', accent: '#D97706', accent2: '#FDE68A', glow: '#D97706' },
  { id: 'noir-silver', name: 'Noir Monochrome', description: 'Cinema black · prism beams', category: 'cinematic', pattern: 'prism-beams', bg1: '#09090B', bg2: '#27272A', accent: '#E4E4E7', accent2: '#A1A1AA', glow: '#D4D4D8' },
  { id: 'emerald-velvet', name: 'Emerald Velvet', description: 'Forest dark · soft bokeh', category: 'cinematic', pattern: 'soft-bokeh', bg1: '#051410', bg2: '#0D3327', accent: '#EAB308', accent2: '#6EE7B7', glow: '#059669' },
  { id: 'royal-burgundy', name: 'Royal Burgundy', description: 'Wine velvet · aurora curtain', category: 'cinematic', pattern: 'aurora-curtain', bg1: '#170710', bg2: '#3B1126', accent: '#F59E0B', accent2: '#FDA4AF', glow: '#BE123C' },
  { id: 'arctic-dusk', name: 'Arctic Dusk', description: 'Nordic blue · starfield drift', category: 'cinematic', pattern: 'starfield-drift', bg1: '#08131E', bg2: '#1C354D', accent: '#7DD3FC', accent2: '#E0F2FE', glow: '#38BDF8' },
  { id: 'bronze-archive', name: 'Bronze Archive', description: 'Espresso · globe wireframe', category: 'cinematic', pattern: 'globe-grid', bg1: '#140E0B', bg2: '#302119', accent: '#EA580C', accent2: '#FDE68A', glow: '#C2410C' },
  { id: 'storm-cloud', name: 'Storm Cloud', description: 'Blue-gray · wave ribbons', category: 'cinematic', pattern: 'wave-ribbons', bg1: '#0B121C', bg2: '#1E2C3E', accent: '#94A3B8', accent2: '#38BDF8', glow: '#64748B' },
  { id: 'jade-mist', name: 'Jade Horizon', description: 'Misty slate · aurora curtain', category: 'cinematic', pattern: 'aurora-curtain', bg1: '#071418', bg2: '#153238', accent: '#5EEAD4', accent2: '#F8FAFC', glow: '#2DD4BF' },
  { id: 'shadow-opera', name: 'Shadow Opera', description: 'Deep plume · studio rays', category: 'cinematic', pattern: 'studio-rays', bg1: '#120A1A', bg2: '#2B183B', accent: '#E879F9', accent2: '#FDE68A', glow: '#A855F7' },
  { id: 'obsidian-ember', name: 'Obsidian Ember', description: 'Volcanic dark · bokeh sparks', category: 'cinematic', pattern: 'soft-bokeh', bg1: '#110908', bg2: '#2E1410', accent: '#F97316', accent2: '#FDE047', glow: '#EA580C' },

  // --- 5. WARM & HEADLINE IMPACT (8) ---
  { id: 'sunset-amber', name: 'Sunset Amber', description: 'Burnt dusk · wave ribbons', category: 'warm', pattern: 'wave-ribbons', bg1: '#1F0C08', bg2: '#5C1E12', accent: '#FB923C', accent2: '#FDE047', glow: '#F97316' },
  { id: 'saffron-stage', name: 'Saffron Broadcast', description: 'Deep saffron · studio rays', category: 'warm', pattern: 'studio-rays', bg1: '#1C0D05', bg2: '#4D220A', accent: '#F97316', accent2: '#FEF08A', glow: '#FB923C' },
  { id: 'crimson-flare', name: 'Crimson Flare', description: 'Hot red dark · prism beams', category: 'warm', pattern: 'prism-beams', bg1: '#1E0606', bg2: '#5E1111', accent: '#F87171', accent2: '#FCD34D', glow: '#DC2626' },
  { id: 'copper-glow', name: 'Copper Studio', description: 'Deep copper · hex lattice', category: 'warm', pattern: 'hex-lattice', bg1: '#1A0F0A', bg2: '#432518', accent: '#F59E0B', accent2: '#FED7AA', glow: '#EA580C' },
  { id: 'desert-night', name: 'Desert Dusk', description: 'Dusk plum · halftone pulse', category: 'warm', pattern: 'halftone-matrix', bg1: '#1F0D18', bg2: '#57222B', accent: '#FBBF24', accent2: '#FDA4AF', glow: '#F43F5E' },
  { id: 'golden-hour', name: 'Golden Hour', description: 'Warm umber · soft bokeh', category: 'warm', pattern: 'soft-bokeh', bg1: '#1C1307', bg2: '#4B3210', accent: '#FACC15', accent2: '#FFFBEB', glow: '#EAB308' },
  { id: 'terracotta', name: 'Terracotta Live', description: 'Clay dark · diagonal stripes', category: 'warm', pattern: 'diagonal-stripes', bg1: '#1D0E0C', bg2: '#4C201B', accent: '#FB7185', accent2: '#FDE68A', glow: '#E11D48' },
  { id: 'flame-pulse', name: 'Flame Pulse', description: 'Red orange · radar rings', category: 'warm', pattern: 'concentric-radar', bg1: '#1C0906', bg2: '#521A0E', accent: '#F97316', accent2: '#FEF08A', glow: '#EF4444' },

  // --- 6. LIGHT & BROADSHEET (8) ---
  { id: 'editorial-light', name: 'Broadsheet Light', description: 'Ivory paper · globe grid', category: 'light', pattern: 'globe-grid', bg1: '#F5F2EB', bg2: '#E4DED1', accent: '#DC2626', accent2: '#0F172A', glow: '#DC2626', isLight: true, tickerBg: '#0F172A' },
  { id: 'morning-paper', name: 'Morning Paper', description: 'Crisp white · diagonal stripes', category: 'light', pattern: 'diagonal-stripes', bg1: '#F8FAFC', bg2: '#E2E8F0', accent: '#2563EB', accent2: '#0F172A', glow: '#3B82F6', isLight: true, tickerBg: '#1E293B' },
  { id: 'sky-bulletin', name: 'Sky Bulletin', description: 'Ice blue · wave ribbons', category: 'light', pattern: 'wave-ribbons', bg1: '#F0F9FF', bg2: '#CBEAFB', accent: '#0284C7', accent2: '#0F172A', glow: '#0EA5E9', isLight: true, tickerBg: '#0C4A6E' },
  { id: 'mint-brief', name: 'Mint Brief', description: 'Soft mint · hex lattice', category: 'light', pattern: 'hex-lattice', bg1: '#ECFDF5', bg2: '#C7F2DF', accent: '#059669', accent2: '#064E3B', glow: '#10B981', isLight: true, tickerBg: '#064E3B' },
  { id: 'blush-studio', name: 'Rose Studio', description: 'Blush cream · soft bokeh', category: 'light', pattern: 'soft-bokeh', bg1: '#FFF1F2', bg2: '#FDE2E7', accent: '#E11D48', accent2: '#881337', glow: '#F43F5E', isLight: true, tickerBg: '#4C0519' },
  { id: 'sand-journal', name: 'Sand Journal', description: 'Warm linen · halftone dots', category: 'light', pattern: 'halftone-matrix', bg1: '#FEFCE8', bg2: '#F5ECC9', accent: '#B45309', accent2: '#451A03', glow: '#D97706', isLight: true, tickerBg: '#451A03' },
  { id: 'lavender-press', name: 'Lavender Press', description: 'Soft lilac · prism beams', category: 'light', pattern: 'prism-beams', bg1: '#F5F3FF', bg2: '#E2DCFC', accent: '#7C3AED', accent2: '#2E1065', glow: '#8B5CF6', isLight: true, tickerBg: '#2E1065' },
  { id: 'pearl-minimal', name: 'Pearl Minimal', description: 'Pure pearl · studio rays', category: 'light', pattern: 'studio-rays', bg1: '#FAFAFA', bg2: '#E5E7EB', accent: '#111827', accent2: '#DC2626', glow: '#6B7280', isLight: true, tickerBg: '#111827' },
];

export const THEME_LIST: BroadcastTheme[] = THEME_SEEDS.map(buildTheme);

export const BROADCAST_THEMES: Record<ThemeId, BroadcastTheme> = THEME_LIST.reduce(
  (acc, theme) => {
    acc[theme.id] = theme;
    return acc;
  },
  {} as Record<ThemeId, BroadcastTheme>,
);

/** Deterministic pseudo-shuffle index so every slide in auto-rotate gets a distinct varied background */
export function resolveSlideTheme(
  project: Pick<ProjectState, 'themeId' | 'backgroundMode' | 'backgroundCategory' | 'backgroundSeed'>,
  slide: Pick<Slide, 'themeId'> | null | undefined,
  slideIndex: number,
): BroadcastTheme {
  // Per-slide manual override takes highest priority
  if (slide?.themeId && BROADCAST_THEMES[slide.themeId]) {
    return BROADCAST_THEMES[slide.themeId];
  }

  // Single locked background mode
  if (project.backgroundMode === 'single') {
    return BROADCAST_THEMES[project.themeId] ?? THEME_LIST[0];
  }

  // Auto-Rotate mode across chosen pool (default: all 56 backgrounds!)
  const pool =
    project.backgroundCategory && project.backgroundCategory !== 'all'
      ? THEME_LIST.filter((t) => t.category === project.backgroundCategory)
      : THEME_LIST;

  if (pool.length === 0) {
    return BROADCAST_THEMES[project.themeId] ?? THEME_LIST[0];
  }

  // Start rotation at the user's selected theme if it's in the pool, then jump by prime stride so neighbors look starkly different
  const startIdx = Math.max(
    0,
    pool.findIndex((t) => t.id === project.themeId),
  );
  const stride = pool.length > 13 ? 11 : pool.length > 7 ? 5 : pool.length > 3 ? 3 : 1;
  const seedOffset = Math.abs(Math.floor(project.backgroundSeed || 0));
  const pickedIdx = (startIdx + slideIndex * stride + seedOffset) % pool.length;
  return pool[pickedIdx] ?? THEME_LIST[0];
}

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
    channelName: '',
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
    channelName: '',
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
    channelName: '',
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
  backgroundMode: 'rotate', // Auto-rotate across all 56 unique backgrounds by default!
  backgroundCategory: 'all',
  backgroundSeed: 0,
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
    showTopTicker: true,
    showTopBug: false,
    showProgressBar: true,
    showClock: true,
    vignette: true,
    audioReactive: true,
    tickerSpeed: 120,
    topTickerScale: 1.25,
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
    channelName: '',
    liveLabel: SAMPLE_TEMPLATES[0].liveLabel,
    locationLabel: SAMPLE_TEMPLATES[0].locationLabel,
    tickerPrefix: 'BREAKING',
    customTicker: '',
    useScriptAsTicker: true,
    topTickerPrefix: '',
    topTickerText: '',
  },
  exportResolution: '720p',
  exportFps: 24,
};
