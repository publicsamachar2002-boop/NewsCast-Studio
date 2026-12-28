import { LoadedSlideImage, Slide } from '../types';
import { fetchProxiedImageFile, ImageSearchItem, searchOnlineImages } from './imageSearch';

export interface AutoImageProgress {
  done: number;
  total: number;
  statusText: string;
}

export interface AutoImageMatchResult {
  updatedSlides: Slide[];
  newImages: Record<string, LoadedSlideImage>;
  attachedCount: number;
  skippedCount: number;
}

// High-signal Hindi/Hinglish → crisp English photo search terms
const TOPIC_KEYWORD_MAP: Array<[RegExp, string]> = [
  [/विराट|कोहली|virat|kohli/i, 'Virat Kohli cricket'],
  [/रोहित|शर्मा|rohit|sharma/i, 'Rohit Sharma cricket'],
  [/धोनी|महेंद्र|dhoni|msd/i, 'MS Dhoni cricket'],
  [/बुमराह|जसप्रीत|bumrah/i, 'Jasprit Bumrah cricket'],
  [/हार्दिक|पंड्या|hardik|pandya/i, 'Hardik Pandya cricket'],
  [/शुभमन|गिल|shubman|gill/i, 'Shubman Gill cricket'],
  [/सूर्यकुमार|सूर्या|suryakumar|sky/i, 'Suryakumar Yadav cricket'],
  [/ऋषभ|पंत|rishabh|pant/i, 'Rishabh Pant cricket'],
  [/जडेजा|रविंद्र|jadeja/i, 'Ravindra Jadeja cricket'],
  [/राहुल|केएल|kl rahul/i, 'KL Rahul cricket'],
  [/शमी|shami/i, 'Mohammed Shami cricket'],
  [/सचिन|तेंदुलकर|sachin|tendulkar/i, 'Sachin Tendulkar cricket'],
  [/बाबर|आज़म|babar|azam/i, 'Babar Azam cricket'],
  [/आईपीएल|ipl/i, 'IPL cricket match'],
  [/आरसीबी|बेंगलुरु|rcb|bengaluru/i, 'RCB IPL cricket'],
  [/सीएसके|चेन्नई|csk|chennai/i, 'CSK IPL cricket'],
  [/मुंबई इंडियंस|mi\b/i, 'Mumbai Indians IPL'],
  [/कोलकाता|केकेआर|kkr|kolkata/i, 'KKR IPL cricket'],
  [/वर्ल्ड कप|विश्व कप|world cup|t20/i, 'Cricket World Cup trophy'],
  [/स्टेडियम|stadium|वानखेड़े|मोदी स्टेडियम|eden/i, 'Cricket stadium night'],
  [/टीम इंडिया|भारत.*टीम|भारतीय टीम|team india|bcci/i, 'Team India cricket'],
  [/पाकिस्तान.*क्रिकेट|pakistan.*cricket/i, 'Pakistan cricket team'],
  [/ऑस्ट्रेलिया.*क्रिकेट|australia.*cricket/i, 'Australia cricket team'],
  [/इंग्लैंड.*क्रिकेट|england.*cricket/i, 'England cricket team'],
  [/शतक|रन|छक्का|विकेट|गेंदबाज|बल्लेबाज|मैच|क्रिकेट|cricket|century|wicket|ball/i, 'Cricket match action'],
  [/फुटबॉल|गोल|football|fifa|messi|ronaldo/i, 'Football stadium match'],
  [/मोदी|पीएम|प्रधानमंत्री|modi/i, 'Narendra Modi India news'],
  [/संसद|चुनाव|सरकार|parliament|election/i, 'India parliament news'],
  [/शेयर बाजार|सेंसेक्स|निफ्टी|stock market|sensex/i, 'Stock market chart news'],
  [/मौसम|बारिश|तूफान|weather|rain|storm/i, 'India weather rain news'],
  [/सोना|चांदी|पेट्रोल|gold|petrol/i, 'Gold price India news'],
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'been', 'will',
  'your', 'about', 'into', 'over', 'after', 'only', 'just', 'more', 'very',
  'hai', 'hain', 'tha', 'thi', 'ne', 'ko', 'ka', 'ki', 'ke', 'mein', 'me',
  'se', 'par', 'aur', 'ya', 'ek', 'sirf', 'bhi', 'nahi', 'nahin', 'kya',
  'aaj', 'ab', 'kal', 'to', 'ye', 'yeh', 'woh', 'vo', 'mara', 'kiya', 'gaya',
  'gayi', 'hua', 'hui', 'hue', 'karen', 'karein', 'rha', 'raha', 'rahi',
]);

/**
 * Extracts the best online image search query for a slide (handles Devanagari Hindi,
 * Hinglish, and English cricket/news headlines).
 */
export function buildSlideImageQuery(slide: Slide, fallbackTopic: string): string {
  const combined = `${slide.headline} ${slide.body}`.trim();
  for (const [pattern, query] of TOPIC_KEYWORD_MAP) {
    if (pattern.test(combined)) {
      return query;
    }
  }

  // Extract clean meaningful Latin words if present
  const latinWords = combined
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w.toLowerCase()));

  if (latinWords.length >= 2) {
    return latinWords.slice(0, 4).join(' ');
  }

  // If slide is mostly Hindi without a dictionary match, use fallback topic or crisp snippet
  if (fallbackTopic) return fallbackTopic;
  const trimmedHindi = slide.headline.split(/\s+/).slice(0, 4).join(' ').trim();
  return trimmedHindi || 'Cricket breaking news';
}

function findDominantScriptTopic(slides: Slide[]): string {
  const fullText = slides.map((s) => `${s.headline} ${s.body}`).join(' ');
  for (const [pattern, query] of TOPIC_KEYWORD_MAP) {
    if (pattern.test(fullText)) {
      return query;
    }
  }
  return 'India breaking news';
}

async function loadImageFileAsset(file: File): Promise<LoadedSlideImage> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image "${file.name}".`));
    };
    img.src = url;
  });
  const id = `auto-img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return { id, name: file.name, url, element: img };
}

/**
 * Automatically alternates slides between **Text Only** (Slide 1, 3, 5…) and
 * **Matching Auto Photo** (Slide 2, 4, 6…) using the built-in 5-source search engine.
 * Works on both the Live Web App and the updated Android APK (zero canvas taint).
 */
export async function applyAlternatingAutoImages(params: {
  slides: Slide[];
  onProgress?: (p: AutoImageProgress) => void;
  signal?: AbortSignal;
}): Promise<AutoImageMatchResult> {
  const { slides, onProgress, signal } = params;
  if (slides.length === 0) {
    throw new Error('Pehle script likhein ya slide add karein.');
  }
  if (slides.length === 1) {
    throw new Error('Text + Auto Photo pattern ke liye kam se kam 2 slides chahiye.');
  }

  const fallbackTopic = findDominantScriptTopic(slides);
  const updatedSlides: Slide[] = slides.map((s, idx) =>
    idx % 2 === 0
      ? { ...s, mediaMode: 'text' }
      : { ...s },
  );

  // Target indices: 1, 3, 5, 7... ("ek text, ek automatic image")
  const photoIndices: number[] = [];
  for (let i = 1; i < slides.length; i += 2) {
    photoIndices.push(i);
  }

  const searchCache = new Map<string, ImageSearchItem[]>();
  const usedUrls = new Set<string>();
  const newImages: Record<string, LoadedSlideImage> = {};
  let attachedCount = 0;
  let skippedCount = 0;

  for (let step = 0; step < photoIndices.length; step++) {
    if (signal?.aborted) break;
    const slideIdx = photoIndices[step];
    const slide = updatedSlides[slideIdx];
    const query = buildSlideImageQuery(slide, fallbackTopic);

    onProgress?.({
      done: step,
      total: photoIndices.length,
      statusText: `Auto photo dhoondh raha hoon (${step + 1}/${photoIndices.length}): ${query}…`,
    });

    let candidates = searchCache.get(query);
    if (!candidates) {
      try {
        const res = await searchOnlineImages(query, 1);
        candidates = res.results;
        searchCache.set(query, candidates);
      } catch (err) {
        // Propagate fatal offline/old-APK message immediately on first failure
        if (step === 0 && attachedCount === 0) {
          throw err instanceof Error ? err : new Error('Online photo search failed.');
        }
        candidates = [];
      }
    }

    // Try up to 4 unused candidate photos until one downloads cleanly without blocking
    let attached = false;
    let tries = 0;
    for (const item of candidates) {
      if (signal?.aborted) break;
      if (usedUrls.has(item.imageUrl)) continue;
      if (tries >= 4) break;
      tries++;
      usedUrls.add(item.imageUrl);
      try {
        const file = await fetchProxiedImageFile(item);
        const asset = await loadImageFileAsset(file);
        newImages[asset.id] = asset;
        updatedSlides[slideIdx] = {
          ...slide,
          imageId: asset.id,
          mediaMode: 'image',
          imageFit: 'cover',
          imageKenBurns: true,
        };
        attached = true;
        attachedCount++;
        break;
      } catch {
        // source site blocked hotlink — seamlessly try next photo candidate
      }
    }

    if (!attached) {
      skippedCount++;
    }
  }

  onProgress?.({
    done: photoIndices.length,
    total: photoIndices.length,
    statusText: `${attachedCount} automatic photos alternate slides par lag gayi!`,
  });

  return {
    updatedSlides,
    newImages,
    attachedCount,
    skippedCount,
  };
}
