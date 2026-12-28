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

function getApiBase(): string {
  const override = (import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim();
  return override ? override.replace(/\/$/, '') : '';
}

export function isOfflineStandaloneApkForSearch(): boolean {
  if (typeof window === 'undefined') return false;
  const isCap = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );
  const hasOverride = Boolean((import.meta.env?.VITE_TRANSCRIBE_API_URL as string | undefined)?.trim());
  return isCap && !hasOverride;
}

export function getProxiedImageUrl(rawUrl: string): string {
  return `${getApiBase()}/api/images/proxy?url=${encodeURIComponent(rawUrl)}`;
}

export async function searchOnlineImages(
  query: string,
  page = 1,
): Promise<{ results: ImageSearchItem[]; hasMore: boolean; source: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Internet connection required to search online images.');
  }
  if (isOfflineStandaloneApkForSearch()) {
    throw new Error(
      'Online Image Search needs the live web app connection. Open the NewsCast Studio web link in Chrome to search cricket & news photos.',
    );
  }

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
 * Downloads an online photo through the CORS-safe server proxy so it can be
 * edited on slides, exported cleanly inside MP4/WebM videos without canvas taint,
 * or saved directly to the phone.
 */
export async function fetchProxiedImageFile(item: ImageSearchItem): Promise<File> {
  const candidates = [item.imageUrl, item.thumbnailUrl].filter(
    (u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx,
  );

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
