import 'dotenv/config';
import dns from 'dns/promises';
import express from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Shared Gemini client for multimodal audio+script forced alignment
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for gemini-3.5-transcribe (required on SDK 3.0+; works cleanly on 2.x too)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface TranscriptSegment {
  offsetSec: number;
  text: string;
}

interface ImageSearchResultItem {
  id: string;
  title: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  domain: string;
  width: number;
  height: number;
}

const ALLOWED_AUDIO_MIME = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/webm',
  'audio/aac',
  'audio/flac',
]);

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const ALLOWED_IMAGE_MIME_PREFIXES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];

function isPrivateIp(ip: string): boolean {
  const clean = ip.toLowerCase().replace(/^::ffff:/, '');
  const version = net.isIP(clean);
  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe80') || clean.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP/HTTPS image URLs are allowed.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Blocked host.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) throw new Error('Blocked private IP.');
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (records.length === 0) throw new Error('Could not resolve image host.');
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Blocked private network address.');
    }
  }
  return parsed;
}

function getDomainSafe(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return 'web';
  }
}

async function searchDuckDuckGoImages(
  query: string,
  page: number,
): Promise<{ results: ImageSearchResultItem[]; hasMore: boolean }> {
  const tokenRes = await fetch(`https://duckduckgo.com/?q=${encodeURIComponent(query)}`, {
    headers: { 'User-Agent': BROWSER_UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!tokenRes.ok) {
    throw new Error(`Image search token failed (${tokenRes.status}).`);
  }
  const html = await tokenRes.text();
  const match =
    html.match(/vqd=([\"']?)([^\"'&]+)\1/) || html.match(/vqd=\"([^\"]+)\"/);
  const vqd = match ? (match[2] || match[1] || '').trim() : '';
  if (!vqd) {
    throw new Error('Could not initialize image search session.');
  }

  const offset = Math.max(0, (page - 1) * 30);
  const imgUrl =
    `https://duckduckgo.com/i.js?l=in-en&o=json&q=${encodeURIComponent(query)}` +
    `&vqd=${encodeURIComponent(vqd)}&f=,,,,,&p=1&s=${offset}`;
  const imgRes = await fetch(imgUrl, {
    headers: {
      'User-Agent': BROWSER_UA,
      Referer: 'https://duckduckgo.com/',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!imgRes.ok) {
    throw new Error(`Image search failed (${imgRes.status}).`);
  }

  const data = (await imgRes.json()) as {
    results?: Array<{
      title?: string;
      image?: string;
      thumbnail?: string;
      url?: string;
      width?: number;
      height?: number;
    }>;
    next?: string;
  };

  const list = Array.isArray(data.results) ? data.results : [];
  const results: ImageSearchResultItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const imageUrl = (r.image || '').trim();
    const thumbnailUrl = (r.thumbnail || imageUrl).trim();
    if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) continue;
    if (seen.has(imageUrl)) continue;
    seen.add(imageUrl);

    const sourceUrl = (r.url || imageUrl).trim();
    results.push({
      id: `ddg-${page}-${i}-${imageUrl.length}`,
      title: (r.title || query).trim(),
      imageUrl,
      thumbnailUrl: /^https?:\/\//i.test(thumbnailUrl) ? thumbnailUrl : imageUrl,
      sourceUrl: /^https?:\/\//i.test(sourceUrl) ? sourceUrl : imageUrl,
      domain: getDomainSafe(sourceUrl),
      width: Number(r.width) || 0,
      height: Number(r.height) || 0,
    });
    if (results.length >= 30) break;
  }

  return {
    results,
    hasMore: Boolean(data.next) || list.length >= 30,
  };
}

async function searchOpenverseImages(
  query: string,
  page: number,
): Promise<{ results: ImageSearchResultItem[]; hasMore: boolean }> {
  const apiUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=24&page=${Math.max(1, page)}`;
  const res = await fetch(apiUrl, {
    headers: { 'User-Agent': 'NewsCastStudio/1.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Openverse search failed (${res.status}).`);
  }
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      url?: string;
      thumbnail?: string;
      foreign_landing_url?: string;
      source?: string;
      width?: number;
      height?: number;
    }>;
    page_count?: number;
  };
  const list = Array.isArray(data.results) ? data.results : [];
  const results: ImageSearchResultItem[] = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const imageUrl = (r.url || '').trim();
    if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) continue;
    const sourceUrl = (r.foreign_landing_url || imageUrl).trim();
    results.push({
      id: `ov-${r.id || `${page}-${i}`}`,
      title: (r.title || query).trim(),
      imageUrl,
      thumbnailUrl: (r.thumbnail || imageUrl).trim(),
      sourceUrl,
      domain: r.source || getDomainSafe(sourceUrl),
      width: Number(r.width) || 0,
      height: Number(r.height) || 0,
    });
  }
  return {
    results,
    hasMore: page < (Number(data.page_count) || 1),
  };
}

const WIKI_UA =
  'NewsCastStudio/1.0 (https://github.com/publicsamachar2002-boop/NewsCast-Studio)';

async function searchWikimediaCommons(
  query: string,
  page: number,
): Promise<{ results: ImageSearchResultItem[]; hasMore: boolean }> {
  const offset = Math.max(0, (page - 1) * 25);
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&format=json` +
    `&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}` +
    `&gsrlimit=25&gsroffset=${offset}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=800`;
  const res = await fetch(url, {
    headers: { 'User-Agent': WIKI_UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Wikimedia search failed (${res.status}).`);
  const data = (await res.json()) as {
    error?: unknown;
    continue?: unknown;
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            mime?: string;
            width?: number;
            height?: number;
          }>;
        }
      >;
    };
  };
  if (data.error) throw new Error('Wikimedia search temporarily busy.');
  const pages = Object.values(data.query?.pages || {});
  const results: ImageSearchResultItem[] = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const ii = p.imageinfo?.[0];
    if (!ii?.url) continue;
    const mime = (ii.mime || '').toLowerCase();
    if (!mime.startsWith('image/') || mime.includes('svg') || mime.includes('tiff')) continue;
    const imageUrl = ii.url.trim();
    const thumbnailUrl = (ii.thumburl || imageUrl).trim();
    const sourceUrl = (ii.descriptionurl || imageUrl).trim();
    const title = (p.title || query)
      .replace(/^File:/i, '')
      .replace(/\.[^.]+$/, '')
      .replace(/_/g, ' ')
      .trim();
    results.push({
      id: `wm-${p.pageid || `${page}-${i}`}`,
      title: title || query,
      imageUrl,
      thumbnailUrl,
      sourceUrl,
      domain: 'commons.wikimedia.org',
      width: Number(ii.width) || 0,
      height: Number(ii.height) || 0,
    });
  }
  return { results, hasMore: Boolean(data.continue) };
}

async function searchWikipediaPageImages(
  query: string,
  page: number,
): Promise<{ results: ImageSearchResultItem[]; hasMore: boolean }> {
  const offset = Math.max(0, (page - 1) * 20);
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&format=json` +
    `&generator=search&gsrsearch=${encodeURIComponent(query)}` +
    `&gsrlimit=20&gsroffset=${offset}&prop=pageimages&piprop=original|thumbnail&pithumbsize=960`;
  const res = await fetch(url, {
    headers: { 'User-Agent': WIKI_UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Wikipedia search failed (${res.status}).`);
  const data = (await res.json()) as {
    continue?: unknown;
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          original?: { source?: string; width?: number; height?: number };
          thumbnail?: { source?: string; width?: number; height?: number };
        }
      >;
    };
  };
  const pages = Object.values(data.query?.pages || {});
  const results: ImageSearchResultItem[] = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const imageUrl = (p.original?.source || p.thumbnail?.source || '').trim();
    const thumbnailUrl = (p.thumbnail?.source || imageUrl).trim();
    if (!imageUrl || imageUrl.toLowerCase().includes('.svg')) continue;
    const title = (p.title || query).trim();
    results.push({
      id: `wp-${p.pageid || `${page}-${i}`}`,
      title,
      imageUrl,
      thumbnailUrl,
      sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      domain: 'en.wikipedia.org',
      width: Number(p.original?.width || p.thumbnail?.width) || 0,
      height: Number(p.original?.height || p.thumbnail?.height) || 0,
    });
  }
  return { results, hasMore: Boolean(data.continue) };
}

function normalizeMime(raw: unknown): string {
  if (typeof raw !== 'string') return 'audio/wav';
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/mp3') return 'audio/mp3';
  if (ALLOWED_AUDIO_MIME.has(base)) return base;
  return 'audio/wav';
}

function parseTimestampedHindi(rawText: string, chunkDurationSec: number): TranscriptSegment[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: TranscriptSegment[] = [];
  const tsPattern = /^\[?(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\]?\s*[-–:|]?\s*(.+)$/;

  for (const line of lines) {
    const cleaned = line.replace(/^[*-]\s+/, '').trim();
    const match = cleaned.match(tsPattern);
    if (match) {
      const hasHours = match[3] !== undefined;
      const secs = hasHours
        ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
        : Number(match[1]) * 60 + Number(match[2]);
      const text = match[4].replace(/^["']|["']$/g, '').trim();
      if (text) {
        parsed.push({
          offsetSec: Math.max(0, Math.min(chunkDurationSec, Number.isFinite(secs) ? secs : 0)),
          text,
        });
      }
    }
  }

  if (parsed.length > 0) {
    // Keep timestamps strictly non-decreasing
    for (let i = 1; i < parsed.length; i++) {
      if (parsed[i].offsetSec < parsed[i - 1].offsetSec) {
        parsed[i].offsetSec = parsed[i - 1].offsetSec;
      }
    }
    return parsed;
  }

  // Fallback if model omitted timestamps: split naturally by Devanagari danda / sentence boundaries
  const plain = rawText.replace(/\s+/g, ' ').trim();
  if (!plain) return [];
  const sentences = plain
    .split(/(?<=[।.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const count = sentences.length;
  const totalChars = Math.max(
    1,
    sentences.reduce((sum, s) => sum + s.length, 0),
  );
  let cursor = 0;
  return sentences.map((text, idx) => {
    const offsetSec = Number(((cursor / totalChars) * chunkDurationSec).toFixed(2));
    cursor += text.length;
    if (idx === 0) return { offsetSec: 0, text };
    return {
      offsetSec: Math.min(Math.max(0, chunkDurationSec - 0.5), offsetSec),
      text: count > 0 ? text : plain,
    };
  });
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Live online image search (DuckDuckGo primary, Openverse fallback)
  app.get('/api/images/search', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const pageRaw = Number(req.query.page);
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(10, Math.floor(pageRaw)) : 1;

    if (!query || query.length < 2) {
      res.status(400).json({ error: 'Please enter a search term (e.g. Virat Kohli, IPL, Cricket).' });
      return;
    }

    try {
      const ddg = await searchDuckDuckGoImages(query, page);
      if (ddg.results.length > 0) {
        res.json({ results: ddg.results, hasMore: ddg.hasMore, source: 'web' });
        return;
      }
    } catch {
      // fall through to reliable Wikimedia / Wikipedia backups
    }

    const shortQ = query
      .replace(/\b(cricket|match|photo|photos|image|images|hd|wallpaper|news)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const wikiQueries = shortQ && shortQ.toLowerCase() !== query.toLowerCase() ? [query, shortQ] : [query];

    for (const wq of wikiQueries) {
      try {
        const wm = await searchWikimediaCommons(wq, page);
        if (wm.results.length > 0) {
          res.json({ results: wm.results, hasMore: wm.hasMore, source: 'wikimedia' });
          return;
        }
      } catch {
        // try next source
      }
    }

    for (const wq of wikiQueries) {
      try {
        const wp = await searchWikipediaPageImages(wq, page);
        if (wp.results.length > 0) {
          res.json({ results: wp.results, hasMore: wp.hasMore, source: 'wikipedia' });
          return;
        }
      } catch {
        // try next source
      }
    }

    try {
      const ov = await searchOpenverseImages(query, page);
      res.json({ results: ov.results, hasMore: ov.hasMore, source: 'openverse' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      res.status(502).json({
        error: msg.includes('429')
          ? 'Abhi image server busy hai — 2 second baad dobara Search dabayein.'
          : msg || 'Image search is temporarily unavailable.',
      });
    }
  });

  // CORS-safe, SSRF-protected image proxy so searched images never taint canvas export or fail download
  app.get('/api/images/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing image url.' });
      return;
    }

    try {
      let currentUrl = await validatePublicHttpUrl(rawUrl);
      let upstream: globalThis.Response | null = null;

      for (let hop = 0; hop < 4; hop++) {
        const isWiki =
          currentUrl.hostname.toLowerCase().includes('wikimedia.org') ||
          currentUrl.hostname.toLowerCase().includes('wikipedia.org');
        upstream = await fetch(currentUrl.toString(), {
          redirect: 'manual',
          headers: {
            'User-Agent': isWiki ? WIKI_UA : BROWSER_UA,
            Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
            ...(isWiki ? {} : { Referer: `${currentUrl.origin}/` }),
          },
          signal: AbortSignal.timeout(12000),
        });

        if (upstream.status >= 300 && upstream.status < 400) {
          const location = upstream.headers.get('location');
          if (!location) break;
          const nextUrl = new URL(location, currentUrl).toString();
          currentUrl = await validatePublicHttpUrl(nextUrl);
          continue;
        }
        break;
      }

      if (!upstream || !upstream.ok) {
        res.status(upstream?.status === 404 ? 404 : 502).json({
          error: 'Could not download this image from the source website. Try another image.',
        });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIME_PREFIXES.some((p) => contentType.startsWith(p))) {
        res.status(415).json({ error: 'Source URL did not return a supported photo format.' });
        return;
      }

      const declaredLen = Number(upstream.headers.get('content-length') || 0);
      const MAX_BYTES = 10 * 1024 * 1024;
      if (declaredLen > MAX_BYTES) {
        res.status(413).json({ error: 'Image is larger than 10 MB.' });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_BYTES) {
        res.status(413).json({ error: 'Image size is invalid or exceeds 10 MB.' });
        return;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch image.';
      res.status(400).json({ error: msg });
    }
  });

  // Exact Script-to-Audio Forced Alignment Sensor:
  // Takes a lightweight audio chunk + numbered lines of the USER'S EXACT script
  // and returns the exact spoken [startSec, endSec] timestamp for each line heard in the audio.
  app.post('/api/audio/align-script', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Server API key is not configured. Please check Settings > Secrets.',
        });
        return;
      }

      const body = req.body as {
        audioBase64?: unknown;
        mimeType?: unknown;
        chunkDurationSec?: unknown;
        lines?: unknown;
      };

      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      if (!audioBase64 || audioBase64.length < 32) {
        res.status(400).json({ error: 'Audio data is missing or empty.' });
        return;
      }
      if (audioBase64.length > 10 * 1024 * 1024) {
        res.status(413).json({ error: 'Audio chunk is too large.' });
        return;
      }

      if (!Array.isArray(body.lines) || body.lines.length === 0) {
        res.status(400).json({ error: 'Script lines are missing.' });
        return;
      }

      const cleanLines = body.lines
        .slice(0, 120)
        .map((item) => {
          const obj = item as { index?: unknown; text?: unknown };
          return {
            index: Number(obj?.index),
            text: typeof obj?.text === 'string' ? obj.text.trim() : '',
          };
        })
        .filter((l) => Number.isInteger(l.index) && l.index >= 0 && l.text.length > 0);

      if (cleanLines.length === 0) {
        res.status(400).json({ error: 'No valid script lines provided.' });
        return;
      }

      const mimeType = normalizeMime(body.mimeType);
      const rawDur = Number(body.chunkDurationSec);
      const chunkDurationSec = Number.isFinite(rawDur) && rawDur > 0 ? Math.min(300, rawDur) : 60;

      const numberedScript = cleanLines
        .map((l) => `${l.index}: ${l.text}`)
        .join('\n');

      const prompt = [
        `Listen very carefully to this ${chunkDurationSec.toFixed(1)}-second audio clip.`,
        'Below is the user’s EXACT script with numbered lines (the speaker reads these lines in order; the script may be in Hindi, Devanagari, Hinglish, or English).',
        'Your ONLY job is forced timestamp alignment: find EVERY line that is actually spoken in this audio clip and return its exact startSec and endSec (in seconds, relative to the start of THIS audio clip: 0.0 to ' + chunkDurationSec.toFixed(1) + ').',
        'Rules:',
        '- Do NOT rewrite or invent text. Only reference line indices from the list below.',
        '- Include ONLY lines actually spoken during this clip (stop before lines spoken in later clips).',
        '- Match spoken timing as precisely as possible so text changes neither early nor late.',
        '- Keep startSec strictly non-decreasing and endSec > startSec.',
        '',
        'SCRIPT LINES:',
        numberedScript,
      ].join('\n');

      let lastErr: unknown = null;
      let rawJson = '';

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: [
              {
                type: 'audio',
                data: audioBase64,
                mime_type: mimeType,
              },
              {
                type: 'text',
                text: prompt,
              },
            ],
            generation_config: {
              thinking_level: 'low',
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  alignments: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        index: { type: 'integer', description: 'Line index from SCRIPT LINES' },
                        startSec: { type: 'number', description: 'Exact spoken start time in seconds' },
                        endSec: { type: 'number', description: 'Exact spoken end time in seconds' },
                      },
                      required: ['index', 'startSec', 'endSec'],
                    },
                  },
                },
                required: ['alignments'],
              },
            },
            store: false,
          });
          rawJson = interaction.output_text?.trim() || '';
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isRetryable = /429|500|502|503|504|temporar|overloaded/i.test(msg);
          if (attempt === 0 && isRetryable) {
            await sleep(900);
            continue;
          }
          break;
        }
      }

      if (lastErr) {
        const msg = lastErr instanceof Error ? lastErr.message : 'Alignment failed.';
        const status = /429|RESOURCE_EXHAUSTED/i.test(msg)
          ? 429
          : /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)
            ? 403
            : 502;
        res.status(status).json({
          error:
            status === 429
              ? 'Rate limit reached. Please wait a moment and try again.'
              : status === 403
                ? 'API key permission issue. Please check Settings > Secrets.'
                : `Script alignment error: ${msg}`,
        });
        return;
      }

      let parsedItems: Array<{ index: number; startSec: number; endSec: number }> = [];
      try {
        const obj = JSON.parse(rawJson || '{}') as {
          alignments?: Array<{ index?: unknown; startSec?: unknown; endSec?: unknown }>;
        };
        const validSet = new Set(cleanLines.map((l) => l.index));
        const seen = new Set<number>();
        if (Array.isArray(obj.alignments)) {
          for (const a of obj.alignments) {
            const idx = Number(a?.index);
            const s = Number(a?.startSec);
            const e = Number(a?.endSec);
            if (!Number.isInteger(idx) || !validSet.has(idx) || seen.has(idx)) continue;
            if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
            const startSec = Math.max(0, Math.min(chunkDurationSec - 0.1, s));
            const endSec = Math.max(startSec + 0.25, Math.min(chunkDurationSec, e));
            seen.add(idx);
            parsedItems.push({ index: idx, startSec, endSec });
          }
        }
      } catch {
        res.status(502).json({ error: 'Could not parse alignment response. Please try again.' });
        return;
      }

      parsedItems.sort((a, b) => a.index - b.index);
      res.json({ alignments: parsedItems });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected alignment error.';
      res.status(500).json({ error: msg });
    }
  });

  // Text-to-Audio (TTS) Broadcast Voiceover API powered by Gemini 3.8 TTS (v1beta audioAi)
  // Supports flagship 'hd' (gemini-3.8-flash-tts) and high-efficiency 'fast' (gemini-3.8-flash-lite-tts)
  // with automatic cross-model fallback and crisp 24kHz mono 16-bit WAV output.
  const ALLOWED_TTS_VOICES = new Set([
    'Charon',
    'Kore',
    'Fenrir',
    'Puck',
    'Orus',
    'Aoede',
    'Leda',
    'Zephyr',
  ]);
  const ALLOWED_TTS_LANGS = new Set(['hi-IN', 'en-IN', 'en-US']);

  app.post('/api/audio/tts', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Server API key is not configured. Please check Settings > Secrets.',
        });
        return;
      }

      const body = req.body as {
        text?: unknown;
        voice?: unknown;
        language?: unknown;
        style?: unknown;
        quality?: unknown;
      };

      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'Script text is empty.' });
        return;
      }
      if (text.length > 4000) {
        res.status(400).json({ error: 'Text chunk is too long (max 4000 chars).' });
        return;
      }

      const rawVoice = typeof body.voice === 'string' ? body.voice.trim() : 'Charon';
      const voice = ALLOWED_TTS_VOICES.has(rawVoice) ? rawVoice : 'Charon';

      const rawLang = typeof body.language === 'string' ? body.language.trim() : 'hi-IN';
      const language = ALLOWED_TTS_LANGS.has(rawLang) ? rawLang : 'hi-IN';

      const quality = body.quality === 'fast' ? 'fast' : 'hd';
      const modelOrder: Array<{ id: string; tier: 'hd' | 'fast' }> =
        quality === 'fast'
          ? [
              { id: 'gemini-3.8-flash-lite-tts', tier: 'fast' },
              { id: 'gemini-3.8-flash-tts', tier: 'hd' },
            ]
          : [
              { id: 'gemini-3.8-flash-tts', tier: 'hd' },
              { id: 'gemini-3.8-flash-lite-tts', tier: 'fast' },
            ];

      const style =
        typeof body.style === 'string' && body.style.trim()
          ? body.style.trim().slice(0, 220)
          : 'Clear, engaging broadcast news anchor with natural pacing';

      let lastErr: unknown = null;
      let audioBase64 = '';
      let mimeType = 'audio/wav';
      let usedTier: 'hd' | 'fast' = quality;

      for (const candidate of modelOrder) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const interaction = await audioAi.interactions.create({
              model: candidate.id,
              input: [
                {
                  type: 'text',
                  text,
                  annotations: [
                    {
                      type: 'speech_metadata',
                      style,
                    },
                  ],
                },
              ],
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: [
                  {
                    language,
                    voice,
                  },
                ],
              },
              store: false,
            });
            const outAudio = interaction.output_audio;
            if (!outAudio?.data) {
              throw new Error('No audio returned by voice engine.');
            }
            audioBase64 = outAudio.data;
            mimeType = outAudio.mime_type || 'audio/wav';
            usedTier = candidate.tier;
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : String(err);
            const isAuthErr = /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg);
            if (isAuthErr) break;
            const isRetryable = /429|500|502|503|504|temporar|overloaded/i.test(msg);
            if (attempt === 0 && isRetryable) {
              await sleep(/429/i.test(msg) ? 2200 : 1400);
              continue;
            }
            break;
          }
        }
        if (audioBase64) break;
        const msg = lastErr instanceof Error ? lastErr.message : '';
        if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) break;
      }

      if (lastErr || !audioBase64) {
        const msg = lastErr instanceof Error ? lastErr.message : 'Voice generation failed.';
        const status = /429|RESOURCE_EXHAUSTED/i.test(msg)
          ? 429
          : /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)
            ? 403
            : 502;
        res.status(status).json({
          error:
            status === 429
              ? 'Studio Voice ki current rate limit hit ho gayi hai. Thoda ruk kar dobara try karein ya "Free Backup Voice" option chunein (Settings > Secrets mein billing-enabled key se higher quota milta hai).'
              : status === 403
                ? 'API key permission issue. Please check Settings > Secrets.'
                : `Voice generation error: ${msg}`,
        });
        return;
      }

      res.json({
        audioBase64,
        mimeType,
        usedTier,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected TTS error.';
      res.status(500).json({ error: msg });
    }
  });

  // Free Unlimited Hindi/English Voiceover endpoint (chunks <=175 chars -> stitched MP3)
  // Zero API key quota / 429 limits so 8–10+ minute scripts always generate reliably on the web app.
  function splitTextForFreeTts(rawText: string, maxChars = 175): string[] {
    const cleaned = rawText.replace(/\s+/g, ' ').trim();
    if (!cleaned) return [];
    const pieces = cleaned
      .split(/(?<=[।.!?;,\n])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const out: string[] = [];
    for (const piece of pieces) {
      if (piece.length <= maxChars) {
        out.push(piece);
      } else {
        const words = piece.split(/\s+/);
        let buf = '';
        for (const w of words) {
          if (!buf) {
            buf = w.slice(0, maxChars);
          } else if (buf.length + 1 + w.length <= maxChars) {
            buf = `${buf} ${w}`;
          } else {
            out.push(buf);
            buf = w.slice(0, maxChars);
          }
        }
        if (buf) out.push(buf);
      }
    }
    return out;
  }

  function stripId3Header(buf: Buffer): Buffer {
    if (buf.length > 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
      const size =
        ((buf[6] & 0x7f) << 21) |
        ((buf[7] & 0x7f) << 14) |
        ((buf[8] & 0x7f) << 7) |
        (buf[9] & 0x7f);
      const offset = 10 + size;
      if (offset < buf.length) return buf.subarray(offset);
    }
    return buf;
  }

  app.post('/api/audio/tts-free', async (req, res) => {
    try {
      const body = req.body as {
        text?: unknown;
        language?: unknown;
      };
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'Script text is empty.' });
        return;
      }
      if (text.length > 3500) {
        res.status(400).json({ error: 'Text chunk is too long (max 3500 chars).' });
        return;
      }

      const rawLang = typeof body.language === 'string' ? body.language.trim() : 'hi-IN';
      const tl = rawLang === 'en-US' ? 'en' : rawLang === 'en-IN' ? 'en-IN' : 'hi';

      const parts = splitTextForFreeTts(text, 175);
      if (parts.length === 0) {
        res.status(400).json({ error: 'No readable text found.' });
        return;
      }

      const mp3Buffers: Buffer[] = [];
      for (let i = 0; i < parts.length; i++) {
        const segment = parts[i];
        const url =
          `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob` +
          `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(segment)}`;

        let lastErr: unknown = null;
        let segBuf: Buffer | null = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const upstream = await fetch(url, {
              headers: {
                'User-Agent': BROWSER_UA,
                Accept: 'audio/mpeg,*/*;q=0.8',
              },
              signal: AbortSignal.timeout(12000),
            });
            if (!upstream.ok) {
              throw new Error(`Free voice returned HTTP ${upstream.status}`);
            }
            const ab = await upstream.arrayBuffer();
            if (ab.byteLength < 100) {
              throw new Error('Empty audio chunk returned.');
            }
            segBuf = stripId3Header(Buffer.from(ab));
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            await sleep(400);
          }
        }
        if (lastErr || !segBuf) {
          throw lastErr instanceof Error ? lastErr : new Error('Free voice fetch failed.');
        }
        mp3Buffers.push(segBuf);
        if (i < parts.length - 1) {
          await sleep(100);
        }
      }

      const merged = Buffer.concat(mp3Buffers);
      res.json({
        audioBase64: merged.toString('base64'),
        mimeType: 'audio/mpeg',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Free voice generation failed.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/audio/transcribe-hindi', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Server API key is not configured. Please check Settings > Secrets.',
        });
        return;
      }

      const body = req.body as {
        audioBase64?: unknown;
        mimeType?: unknown;
        chunkDurationSec?: unknown;
      };

      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      if (!audioBase64 || audioBase64.length < 32) {
        res.status(400).json({ error: 'Audio data is missing or empty.' });
        return;
      }
      if (audioBase64.length > 10 * 1024 * 1024) {
        res.status(413).json({ error: 'Audio chunk is too large. Please try a shorter file.' });
        return;
      }

      const mimeType = normalizeMime(body.mimeType);
      const rawDur = Number(body.chunkDurationSec);
      const chunkDurationSec = Number.isFinite(rawDur) && rawDur > 0 ? Math.min(300, rawDur) : 60;

      const prompt = [
        'Transcribe this spoken audio accurately in Hindi using Devanagari script only (do NOT use Roman Hindi/Hinglish).',
        'If the speaker uses common English news terms or names, keep them natural in Devanagari Hindi.',
        'Format EVERY natural news sentence or headline phrase on its own line starting with its exact spoken timestamp in [MM:SS] format relative to the start of this audio clip.',
        'Keep each line concise and readable like a broadcast news caption (roughly 5 to 14 words per line).',
        'Do not add any commentary, intro, markdown bullets, or translation. Output only the [MM:SS] Hindi lines.',
        'Example format:',
        '[00:00] नमस्कार, आज की सबसे बड़ी खबर सामने आई है।',
        '[00:05] भारतीय टीम ने शानदार जीत दर्ज की।',
      ].join('\n');

      let lastErr: unknown = null;
      let outputText = '';
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const interaction = await audioAi.interactions.create({
            model: 'gemini-3.5-transcribe',
            input: [
              {
                type: 'audio',
                data: audioBase64,
                mime_type: mimeType,
              },
              {
                type: 'text',
                text: prompt,
              },
            ],
            store: false,
          });
          outputText = interaction.output_text?.trim() || '';
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isRetryable = /429|500|502|503|504|temporar|overloaded/i.test(msg);
          if (attempt === 0 && isRetryable) {
            await sleep(900);
            continue;
          }
          break;
        }
      }

      if (lastErr) {
        const msg = lastErr instanceof Error ? lastErr.message : 'Transcription failed.';
        const status = /429|RESOURCE_EXHAUSTED/i.test(msg)
          ? 429
          : /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)
            ? 403
            : 502;
        res.status(status).json({
          error:
            status === 429
              ? 'Rate limit reached. Please wait a moment and try again.'
              : status === 403
                ? 'API key permission issue. Please check Settings > Secrets.'
                : `Hindi transcription error: ${msg}`,
        });
        return;
      }

      const segments = parseTimestampedHindi(outputText, chunkDurationSec);
      res.json({
        transcript: outputText,
        segments,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected transcription error.';
      res.status(500).json({ error: msg });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`NewsCast Studio server running on http://0.0.0.0:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
