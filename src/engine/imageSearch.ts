export interface ImageSearchItem {
  id: string;
  title: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  domain: string;
  width: number;
  height: number;
}

export const CRICKET_QUICK_SEARCHES: string[] = [
  'Virat Kohli cricket',
  'Rohit Sharma cricket',
  'MS Dhoni cricket',
  'Team India cricket',
  'IPL cricket match',
  'Jasprit Bumrah',
  'Hardik Pandya cricket',
  'Cricket stadium night',
  'Cricket World Cup trophy',
  'India cricket breaking news',
];

interface NativeImageBridge {
  searchImages?: (query: string, page: number) => string;
  fetchImageDataUrl?: (rawUrl: string) => string;
  saveImageToGallery?: (filename: string, base64Data: string, mimeType: string) => string;
}

function getNativeImageBridge(): NativeImageBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as unknown as { NewsCastNative?: NativeImageBridge }).NewsCastNative;
  return b && typeof b.searchImages === 'function' ? b : null;
}

function getApiBase(): string {
  const override = (import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim();
  return override ? override.replace(/\/$/, '') : '';
}

export function hasNativeImageSearch(): boolean {
  return getNativeImageBridge() !== null;
}

export function isOfflineStandaloneApkForSearch(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasNativeImageSearch()) return false;
  const isCap = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );
  const hasOverride = Boolean((import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim());
  return isCap && !hasOverride;
}

export function getProxiedImageUrl(rawUrl: string): string {
  if (hasNativeImageSearch()) return rawUrl;
  return `${getApiBase()}/api/images/proxy?url=${encodeURIComponent(rawUrl)}`;
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 20));
}

function dataUrlToFile(dataUrl: string, title: string, fallbackMime: string): File {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid image data received.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const b64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1].trim().toLowerCase() : fallbackMime;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new File([bytes], safeImageFilename(title, mime), { type: mime });
}

export async function searchOnlineImages(
  query: string,
  page = 1,
): Promise<{ results: ImageSearchItem[]; hasMore: boolean; source: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Internet connection required to search online images.');
  }

  // 1) Inside updated Android APK: search directly over native Android HTTPS (no backend server required!)
  const nativeBridge = getNativeImageBridge();
  if (nativeBridge && typeof nativeBridge.searchImages === 'function') {
    await nextTick();
    let rawResp = '';
    try {
      rawResp = nativeBridge.searchImages(query, page);
    } catch {
      throw new Error('Native image search failed. Please check your internet connection.');
    }
    let parsed: {
      ok?: boolean;
      results?: ImageSearchItem[];
      hasMore?: boolean;
      source?: string;
      error?: string;
    };
    try {
      parsed = JSON.parse(rawResp || '{}');
    } catch {
      throw new Error('Could not read image search results.');
    }
    if (!parsed.ok) {
      throw new Error(parsed.error || 'Image search is temporarily unavailable.');
    }
    return {
      results: Array.isArray(parsed.results) ? parsed.results : [],
      hasMore: Boolean(parsed.hasMore),
      source: parsed.source || 'web',
    };
  }

  // 2) Older APK without native search bridge
  if (isOfflineStandaloneApkForSearch()) {
    throw new Error(
      'Yeh purana APK version hai. Live Online Image Search chalane ke liye updated NewsCast-Studio.apk install karein ya Chrome web link kholein.',
    );
  }

  // 3) Live Web App / PWA: use Express proxy endpoint
  const endpoint = `${getApiBase()}/api/images/search?q=${encodeURIComponent(query)}&page=${page}`;
  let resp: Response;
  try {
    resp = await fetch(endpoint);
  } catch {
    throw new Error('Could not reach image search server. Check your internet connection.');
  }

  if (!resp.ok) {
    let msg = `Image search failed (${resp.status}).`;
    try {
      const err = (await resp.json()) as { error?: string };
      if (err?.error) msg = err.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const data = (await resp.json()) as {
    results?: ImageSearchItem[];
    hasMore?: boolean;
    source?: string;
  };
  return {
    results: Array.isArray(data.results) ? data.results : [],
    hasMore: Boolean(data.hasMore),
    source: data.source || 'web',
  };
}

function safeImageFilename(title: string, mime: string): string {
  const ext = mime.includes('png')
    ? 'png'
    : mime.includes('webp')
      ? 'webp'
      : mime.includes('gif')
        ? 'gif'
        : 'jpg';
  const slug = (title || 'cricket-image')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `${slug || 'newscast-photo'}.${ext}`;
}

/**
 * Downloads an online photo via native Android HTTPS (inside APK) or the
 * CORS-safe server proxy (on web) so it can be edited on slides, exported cleanly
 * inside MP4/WebM videos without canvas taint, or saved straight to phone Gallery.
 */
export async function fetchProxiedImageFile(item: ImageSearchItem): Promise<File> {
  const candidates = [item.imageUrl, item.thumbnailUrl].filter(
    (u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx,
  );

  const nativeBridge = getNativeImageBridge();
  if (nativeBridge && typeof nativeBridge.fetchImageDataUrl === 'function') {
    await nextTick();
    let lastError = 'Could not load this image. Please try another photo.';
    for (const url of candidates) {
      try {
        const raw = nativeBridge.fetchImageDataUrl(url);
        const parsed = JSON.parse(raw || '{}') as {
          ok?: boolean;
          dataUrl?: string;
          mimeType?: string;
          error?: string;
        };
        if (parsed.ok && parsed.dataUrl) {
          return dataUrlToFile(parsed.dataUrl, item.title, parsed.mimeType || 'image/jpeg');
        }
        if (parsed.error) lastError = parsed.error;
      } catch (err) {
        lastError = err instanceof Error ? err.message : lastError;
      }
    }
    throw new Error(lastError);
  }

  let lastError = 'Could not load this image. Please try another photo.';
  for (const url of candidates) {
    try {
      const resp = await fetch(getProxiedImageUrl(url));
      if (!resp.ok) {
        try {
          const err = (await resp.json()) as { error?: string };
          if (err?.error) lastError = err.error;
        } catch {
          // ignore
        }
        continue;
      }
      const blob = await resp.blob();
      if (blob.size < 200) continue;
      const mime = blob.type || 'image/jpeg';
      return new File([blob], safeImageFilename(item.title, mime), { type: mime });
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
  }
  throw new Error(lastError);
}

/**
 * Inside updated Android APK, saves a downloaded photo directly to phone Gallery
 * (`Pictures/NewsCast-Studio/`) via MediaStore. Returns display path if saved natively,
 * or null on web so caller can fall back to browser blob download.
 */
export async function saveImageFileToAndroidGallery(file: File): Promise<string | null> {
  const nativeBridge = getNativeImageBridge();
  if (!nativeBridge || typeof nativeBridge.saveImageToGallery !== 'function') {
    return null;
  }
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  const b64 = btoa(binary);
  const raw = nativeBridge.saveImageToGallery(file.name, b64, file.type || 'image/jpeg');
  const parsed = JSON.parse(raw || '{}') as {
    ok?: boolean;
    displayPath?: string;
    error?: string;
  };
  if (!parsed.ok) {
    throw new Error(parsed.error || 'Could not save photo to Gallery.');
  }
  return parsed.displayPath || `Gallery → Pictures/NewsCast-Studio/${file.name}`;
}
