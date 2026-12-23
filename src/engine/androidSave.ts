/**
 * Zero-dependency bridge to Capacitor 7 native Android Filesystem & Share plugins
 * (injected automatically inside the GitHub Actions APK build).
 * Gracefully returns false when running inside a regular web browser.
 */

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

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap ?? null;
}

export function isNativeAndroidApp(): boolean {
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

/**
 * Saves an exported video Blob directly to Android phone Documents/NewsCast-Studio/<filename>
 * in small 1 MB base64 chunks so even 4–10 minute videos never spike phone memory.
 */
export async function saveBlobToAndroidDocuments(
  blob: Blob,
  filename: string,
  onChunkProgress?: (pct: number) => void,
): Promise<{ uri: string; displayPath: string } | null> {
  const cap = getCapacitor();
  const fs = cap?.Plugins?.Filesystem;
  if (!fs) return null;

  const relativePath = `NewsCast-Studio/${filename}`;
  const chunkSize = 768 * 1024; // multiple of 3 bytes (786,432) for clean base64 chunk appends!
  const total = blob.size;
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
        directory: 'DOCUMENTS',
        recursive: true,
      });
      isFirst = false;
    } else {
      await fs.appendFile({
        path: relativePath,
        data: b64,
        directory: 'DOCUMENTS',
      });
    }
    offset += slice.size;
    onChunkProgress?.(Math.min(100, (offset / Math.max(1, total)) * 100));
  }

  const { uri } = await fs.getUri({
    path: relativePath,
    directory: 'DOCUMENTS',
  });

  return { uri, displayPath: `Documents/${relativePath}` };
}

export async function shareAndroidFileUri(uri: string, filename: string): Promise<boolean> {
  const cap = getCapacitor();
  const sharePlugin = cap?.Plugins?.Share;
  if (!sharePlugin) return false;
  try {
    await sharePlugin.share({
      title: filename,
      text: 'Exported from NewsCast Studio',
      url: uri,
      dialogTitle: 'Save or Share Video',
    });
    return true;
  } catch {
    return false;
  }
}
