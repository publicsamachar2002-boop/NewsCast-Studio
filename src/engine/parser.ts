import {
  AnimationDirection,
  AnimationMode,
  Slide,
  SlideLayout,
  SplitMode,
} from '../types';

const FOUR_WAY_CYCLE: AnimationDirection[] = [
  'from-top',
  'from-right',
  'from-bottom',
  'from-left',
];

const AUTO_MIX_CYCLE: AnimationDirection[] = [
  'from-left',
  'from-right',
  'from-top',
  'from-bottom',
  'zoom-burst',
  'angle-sweep',
  'split-curtain',
  'typewriter',
];

const LAYOUT_CYCLE: SlideLayout[] = [
  'breaking',
  'headline',
  'lower-third',
  'split-band',
  'headline',
  'quote',
];

function detectTag(headline: string, index: number): { tag: string; cleanHeadline: string; layoutHint?: SlideLayout } {
  const match = headline.match(/^(ब्रेकिंग न्यूज़|ब्रेकिंग|मौसम अपडेट|व्यापार जगत|खेल समाचार|शिक्षा और रोजगार|विज्ञान और तकनीक|कृषि समाचार|स्वास्थ्य सलाह|BREAKING NEWS|BREAKING|MARKETS|TECHNOLOGY|CLIMATE|SCIENCE|SPORTS|SPECIAL|UPDATE|BIG UPDATE|NEWS|HEADLINE\s*\d*|ALERT)\s*[:：\-]\s*(.+)$/i);
  if (match) {
    const rawTag = match[1].trim().toUpperCase();
    const isBreaking = /BREAKING|ब्रेकिंग|ALERT|BIG UPDATE/.test(rawTag);
    return {
      tag: rawTag,
      cleanHeadline: match[2].trim(),
      layoutHint: isBreaking ? 'breaking' : undefined,
    };
  }
  const fallbackTags = ['HEADLINE', 'REPORT', 'UPDATE', 'BULLETIN', 'SPECIAL'];
  return {
    tag: index === 0 ? 'HEADLINES' : fallbackTags[index % fallbackTags.length],
    cleanHeadline: headline.trim(),
  };
}

function splitRawText(script: string, splitMode: SplitMode): string[] {
  const normalized = script.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  if (splitMode === 'paragraph') {
    return normalized
      .split(/\n\s*\n+/)
      .map((s) => s.replace(/\s*\n\s*/g, ' ').trim())
      .filter(Boolean);
  }

  if (splitMode === 'line') {
    return normalized
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  if (splitMode === 'sentence') {
    return normalized
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  // Smart mode: split on blank lines first; if only single block, split lines or sentences
  const paragraphs = normalized
    .split(/\n\s*\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (paragraphs.length > 1) {
    return paragraphs.map((p) => p.replace(/\s*\n\s*/g, ' ').trim());
  }

  const lines = normalized
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (lines.length > 1) {
    return lines;
  }

  return normalized
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function pickAnimation(mode: AnimationMode, index: number): AnimationDirection {
  if (mode === 'four-way') {
    return FOUR_WAY_CYCLE[index % FOUR_WAY_CYCLE.length];
  }
  if (mode === 'auto-mix') {
    return AUTO_MIX_CYCLE[index % AUTO_MIX_CYCLE.length];
  }
  return mode;
}

export function parseScriptToSlides(
  script: string,
  splitMode: SplitMode,
  animationMode: AnimationMode,
  targetDuration: number,
  durationMode: 'auto-fit' | 'fixed-per-slide',
  fixedSlideDuration: number,
  loopToFill: boolean,
): Slide[] {
  const chunks = splitRawText(script, splitMode);
  if (chunks.length === 0) return [];

  const rawSlides: Omit<Slide, 'duration'>[] = chunks.map((chunk, idx) => {
    let headline = chunk;
    let body = '';

    if (chunk.includes('|')) {
      const [h, ...rest] = chunk.split('|');
      headline = h.trim();
      body = rest.join(' | ').trim();
    } else if (chunk.length > 95) {
      // Split gracefully at first sentence boundary or around middle space
      const sentenceMatch = chunk.match(/^(.{25,110}?[.!?।:])\s+(.+)$/);
      if (sentenceMatch) {
        headline = sentenceMatch[1].trim();
        body = sentenceMatch[2].trim();
      } else {
        const dashMatch = chunk.match(/^(.{20,95}?)\s+[–—-]\s+(.+)$/);
        if (dashMatch) {
          headline = dashMatch[1].trim();
          body = dashMatch[2].trim();
        } else {
          headline = chunk.slice(0, 92).trim();
          const lastSpace = headline.lastIndexOf(' ');
          if (lastSpace > 45) {
            body = chunk.slice(lastSpace).trim();
            headline = chunk.slice(0, lastSpace).trim();
          }
        }
      }
    }

    const { tag, cleanHeadline, layoutHint } = detectTag(headline, idx);
    const layout: SlideLayout =
      layoutHint ?? (body.length === 0 && cleanHeadline.length < 70 ? 'breaking' : LAYOUT_CYCLE[idx % LAYOUT_CYCLE.length]);

    return {
      id: `slide-${idx}-${cleanHeadline.slice(0, 8)}`,
      headline: cleanHeadline,
      body,
      tag,
      animation: pickAnimation(animationMode, idx),
      layout,
    };
  });

  // Compute duration per slide
  let slides: Slide[];
  if (durationMode === 'fixed-per-slide') {
    const dur = Math.max(2, Math.min(60, fixedSlideDuration));
    slides = rawSlides.map((s) => ({ ...s, duration: dur }));
  } else {
    // Auto-fit to targetDuration
    const clampedTarget = Math.max(10, Math.min(600, targetDuration));
    const desiredPerSlide = clampedTarget / rawSlides.length;

    if (loopToFill && desiredPerSlide > 14 && rawSlides.length >= 2) {
      // Repeat script cleanly with fresh varied animations so a 10-minute video stays lively & broadcast-paced!
      const idealSlideDur = Math.max(6, Math.min(12, Math.round(clampedTarget / Math.max(rawSlides.length, Math.round(clampedTarget / 9)))));
      const totalNeededSlides = Math.max(rawSlides.length, Math.round(clampedTarget / idealSlideDur));
      const expanded: Slide[] = [];
      for (let i = 0; i < totalNeededSlides; i++) {
        const base = rawSlides[i % rawSlides.length];
        expanded.push({
          ...base,
          id: `slide-${i}-r${Math.floor(i / rawSlides.length)}`,
          animation: pickAnimation(animationMode, i),
          duration: clampedTarget / totalNeededSlides,
        });
      }
      slides = expanded;
    } else {
      slides = rawSlides.map((s) => ({
        ...s,
        duration: Math.max(2, clampedTarget / rawSlides.length),
      }));
    }
  }

  return slides;
}

export function getTotalDuration(slides: Slide[]): number {
  return slides.reduce((sum, s) => sum + s.duration, 0);
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildTickerText(slides: Slide[], customTicker: string, useScript: boolean, prefix: string): string {
  if (!useScript && customTicker.trim()) {
    return customTicker.trim();
  }
  const uniqueHeadlines: string[] = [];
  const seen = new Set<string>();
  for (const s of slides) {
    const clean = s.headline.replace(/\s+/g, ' ').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      uniqueHeadlines.push(clean);
    }
  }
  if (uniqueHeadlines.length === 0) {
    return `${prefix || 'LIVE'}: Enter your script in the editor to start your broadcast ticker.`;
  }
  return uniqueHeadlines.join('   ◆   ');
}

export function findSlideAtTime(slides: Slide[], time: number): { slide: Slide; index: number; localTime: number; startTime: number } | null {
  if (slides.length === 0) return null;
  let cursor = 0;
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    if (time < cursor + s.duration || i === slides.length - 1) {
      return {
        slide: s,
        index: i,
        localTime: Math.max(0, Math.min(s.duration, time - cursor)),
        startTime: cursor,
      };
    }
    cursor += s.duration;
  }
  return null;
}
