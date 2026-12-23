/**
 * Android native save & direct social share bridge.
 *
 * Inside the Capacitor 7 Android APK built by GitHub Actions:
 * 1) Prefers `window.NewsCastNative` (MediaStore -> Gallery/Movies/NewsCast-Studio
 *    plus direct ACTION_SEND intents for WhatsApp, YouTube, Instagram, Facebook).
 * 2) Falls back to Capacitor `@capacitor/filesystem` + `@capacitor/share` for older APKs.
 *
 * Outside the APK (Android Chrome / Samsung Internet / desktop):
 * - Normalizes video MIME types (`video/mp4`, `video/webm`) so `navigator.canShare`
 *   actually works on Android Chrome (which rejects `;codecs=...` parameters!).
 */

export type SocialShareTarget = 'whatsapp' | 'youtube' | 'instagram' | 'facebook' | 'any';

export interface SocialTargetConfig {
  id: SocialShareTarget;
  label: string;
  androidPackage: string;
  webUploadUrl?: string;
}

export const SOCIAL_SHARE_TARGETS: SocialTargetConfig[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    androidPackage: 'com.whatsapp',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    androidPackage: 'com.google.android.youtube',
    webUploadUrl: 'https://studio.youtube.com/',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    androidPackage: 'com.instagram.android',
    webUploadUrl: 'https://www.instagram.com/',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    androidPackage: 'com.facebook.katana',
    webUploadUrl: 'https://www.facebook.com/',
  },
];

interface NewsCastNativeBridge {
  isAvailable?: () => boolean;
  writeCacheChunk: (filename: string, base64Chunk: string, isFirst: boolean) => string;
  saveCacheToGallery: (filename: string, mimeType: string) => string;
  shareVideo: (
    uriString: string,
    mimeType: string,
    targetPackage: string,
    title: string,
  ) => boolean;
  clearCacheFile?: (filename: string) => void;
}

interface CapacitorPluginFilesystem {
  writeFile(options: {
    path: string;
    data: string;
    directory: string;
    recursive?: boolean;
  }): Promise<{ uri: string }>;
  appendFile(options: {
    path: string;
    data: string;
    directory: string;
  }): Promise<void>;
  getUri(options: { path: string; directory: string }): Promise<{ uri: string }>;
}

interface CapacitorPluginShare {
  share(options: {
    title?: string;
    text?: string;
    url?: string;
    dialogTitle?: string;
  }): Promise<void>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Filesystem?: CapacitorPluginFilesystem;
    Share?: CapacitorPluginShare;
  };
}

function getNativeBridge(): NewsCastNativeBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { NewsCastNative?: NewsCastNativeBridge }).NewsCastNative;
  if (!bridge || typeof bridge.writeCacheChunk !== 'function' || typeof bridge.saveCacheToGallery !== 'function') {
    return null;
  }
  return bridge;
}

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor ?? null;
}

export function normalizeVideoMime(mimeType: string | undefined, filename: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('mp4') || filename.toLowerCase().endsWith('.mp4')) {
    return 'video/mp4';
  }
  if (lower.includes('webm') || filename.toLowerCase().endsWith('.webm')) {
    return 'video/webm';
  }
  return 'video/mp4';
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function hasNativeGallerySaver(): boolean {
  return getNativeBridge() !== null;
}

export function isNativeAndroidApp(): boolean {
  if (getNativeBridge()) return true;
  const cap = getCapacitor();
  return Boolean(cap?.isNativePlatform?.() && cap?.Plugins?.Filesystem);
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function safeJsonParse<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export interface AndroidSaveResult {
  uri: string;
  displayPath: string;
  savedToGallery: boolean;
}

export interface AndroidSaveOutcome {
  saved: AndroidSaveResult | null;
  error?: string;
}

/**
 * Saves an exported video Blob directly to Android Gallery (`Movies/NewsCast-Studio/`)
 * via MediaStore in safe 768 KB chunks so even 4–15 minute videos never crash RAM.
 * Falls back to Capacitor `DOCUMENTS` / `CACHE` on older APKs without the native bridge.
 */
export async function saveVideoToAndroidPhone(
  blob: Blob,
  filename: string,
  mimeType: string,
  onChunkProgress?: (pct: number) => void,
): Promise<AndroidSaveOutcome> {
  const cleanMime = normalizeVideoMime(mimeType, filename);
  const chunkSize = 768 * 1024; // exact multiple of 3 bytes for clean base64 chunk appends
  const total = blob.size;

  // 1) Preferred path: Native Android MediaStore bridge -> appears immediately in Gallery, WhatsApp, YouTube, Instagram, Facebook
  const bridge = getNativeBridge();
  if (bridge) {
    try {
      let offset = 0;
      let isFirst = true;
      while (offset < total) {
        const slice = blob.slice(offset, Math.min(total, offset + chunkSize));
        const buf = await slice.arrayBuffer();
        const b64 = uint8ToBase64(new Uint8Array(buf));
        const writeResRaw = bridge.writeCacheChunk(filename, b64, isFirst);
        const writeRes = safeJsonParse<{ ok?: boolean; error?: string }>(writeResRaw);
        if (!writeRes?.ok) {
          throw new Error(writeRes?.error || 'Could not stage video on phone.');
        }
        isFirst = false;
        offset += slice.size;
        onChunkProgress?.(Math.min(92, (offset / Math.max(1, total)) * 92));
      }

      onChunkProgress?.(95);
      const saveResRaw = bridge.saveCacheToGallery(filename, cleanMime);
      const saveRes = safeJsonParse<{
        ok?: boolean;
        uri?: string;
        displayPath?: string;
        error?: string;
      }>(saveResRaw);

      if (!saveRes?.ok || !saveRes.uri) {
        throw new Error(saveRes?.error || 'Gallery save failed on this device.');
      }

      onChunkProgress?.(100);
      return {
        saved: {
          uri: saveRes.uri,
          displayPath: saveRes.displayPath || `Gallery → Movies/NewsCast-Studio/${filename}`,
          savedToGallery: true,
        },
      };
    } catch (err) {
      try {
        bridge.clearCacheFile?.(filename);
      } catch {
        // ignore
      }
      return {
        saved: null,
        error: err instanceof Error ? err.message : 'Android Gallery save failed.',
      };
    }
  }

  // 2) Legacy Capacitor APK fallback: try DOCUMENTS, then guaranteed-writable CACHE
  const cap = getCapacitor();
  const fs = cap?.Plugins?.Filesystem;
  if (!fs) return { saved: null };

  const relativePath = `NewsCast-Studio/${filename}`;
  const dirs: Array<{ dir: 'DOCUMENTS' | 'CACHE'; prefix: string; gallery: boolean }> = [
    { dir: 'DOCUMENTS', prefix: 'Documents', gallery: false },
    { dir: 'CACHE', prefix: 'App Cache (use Share to Save)', gallery: false },
  ];

  let lastError = 'Could not write video to phone storage.';
  for (const target of dirs) {
    try {
      let offset = 0;
      let isFirst = true;
      while (offset < total) {
        const slice = blob.slice(offset, Math.min(total, offset + chunkSize));
        const buf = await slice.arrayBuffer();
        const b64 = uint8ToBase64(new Uint8Array(buf));
        if (isFirst) {
          await fs.writeFile({
            path: relativePath,
            data: b64,
            directory: target.dir,
            recursive: true,
          });
          isFirst = false;
        } else {
          await fs.appendFile({
            path: relativePath,
            data: b64,
            directory: target.dir,
          });
        }
        offset += slice.size;
        onChunkProgress?.(Math.min(100, (offset / Math.max(1, total)) * 100));
      }

      const { uri } = await fs.getUri({
        path: relativePath,
        directory: target.dir,
      });

      return {
        saved: {
          uri,
          displayPath: `${target.prefix}/${relativePath}`,
          savedToGallery: target.gallery,
        },
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
  }

  return { saved: null, error: lastError };
}

/**
 * Checks whether Web Share API Level 2 supports sharing a video file on this browser.
 * Uses a tiny 1-byte probe File with normalized MIME type (`video/mp4` / `video/webm`)
 * so Android Chrome never rejects `;codecs=...` and never wastes RAM on huge blobs.
 */
export function canWebShareVideoFile(mimeType: string | undefined, filename: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') {
    return false;
  }
  const cleanMime = normalizeVideoMime(mimeType, filename);
  try {
    const probe = new File(['x'], filename, { type: cleanMime });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareAndroidFileUri(
  uri: string,
  filename: string,
  mimeType: string,
  target: SocialShareTarget = 'any',
  title?: string,
): Promise<boolean> {
  const cleanMime = normalizeVideoMime(mimeType, filename);
  const shareTitle = title?.trim() || filename;
  const targetInfo = SOCIAL_SHARE_TARGETS.find((t) => t.id === target);
  const targetPackage = targetInfo?.androidPackage || '';

  const bridge = getNativeBridge();
  if (bridge && typeof bridge.shareVideo === 'function') {
    try {
      const launched = bridge.shareVideo(uri, cleanMime, targetPackage, shareTitle);
      if (launched) return true;
    } catch {
      // fall through to Capacitor Share
    }
  }

  const cap = getCapacitor();
  const sharePlugin = cap?.Plugins?.Share;
  if (!sharePlugin) return false;
  try {
    await sharePlugin.share({
      title: shareTitle,
      text: shareTitle,
      url: uri,
      dialogTitle:
        target === 'any'
          ? 'Save or Share Video'
          : `Share video to ${targetInfo?.label || 'App'}`,
    });
    return true;
  } catch {
    return false;
  }
}

export async function shareVideoBlobViaWeb(
  blob: Blob,
  filename: string,
  mimeType: string,
  title?: string,
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  const cleanMime = normalizeVideoMime(mimeType, filename);
  try {
    const file = new File([blob], filename, { type: cleanMime });
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      return 'unsupported';
    }
    await navigator.share({
      files: [file],
      title: title?.trim() || filename,
    });
    return 'shared';
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}
