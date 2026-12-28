import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

/** Verified live public Android APK download & release links (NO ZIP, NO GitHub sign-in needed) */
export const APK_DIRECT_DOWNLOAD_URL =
  'https://github.com/publicsamachar2002-boop/NewsCast-Studio/releases/download/latest/NewsCast-Studio.apk';
export const APK_RELEASES_PAGE_URL =
  'https://github.com/publicsamachar2002-boop/NewsCast-Studio/releases/tag/latest';
export const PUBLIC_WEB_APP_URL =
  'https://ais-pre-ciyh4kw4bzvym25wmhb47k-97836227275.asia-northeast1.run.app';

function getGenuineWebAppUrl(): string {
  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    const isLocalOrDev =
      !origin.startsWith('https://') ||
      origin.includes('localhost') ||
      origin.includes('127.0.0.1') ||
      origin.includes('ais-dev-');
    if (!isLocalOrDev) {
      return origin;
    }
  }
  return PUBLIC_WEB_APP_URL;
}

interface AppShareModalProps {
  open: boolean;
  onClose: () => void;
}

export const AppShareModal: React.FC<AppShareModalProps> = ({ open, onClose }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedKey, setCopiedKey] = useState<'web' | 'apk' | null>(null);
  const [shareNote, setShareNote] = useState('');

  if (!open) return null;

  const webAppUrl = getGenuineWebAppUrl();

  const handleCopy = async (text: string, key: 'web' | 'apk') => {
    setShareNote('');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setShareNote('Long-press the link to copy manually.');
    }
  };

  const handleNativeShare = async (title: string, text: string, url: string) => {
    setShareNote('');
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    await handleCopy(url, url === APK_DIRECT_DOWNLOAD_URL ? 'apk' : 'web');
    setShareNote('Link copied! Paste it in WhatsApp, Telegram, or anywhere to share.');
  };

  const handleInstallClick = async () => {
    setShareNote('');
    const ok = await install();
    if (ok) {
      setShareNote('App installed on your home screen!');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-share-modal-title"
    >
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-xl border border-slate-700/80 bg-[#121722] shadow-2xl overflow-hidden">
        {/* Header with Breaking 24 Sports App Logo */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="Breaking 24 Sports — NewsCast Studio"
              className="h-10 w-10 rounded-lg border border-slate-700 object-cover bg-[#070B18]"
            />
            <div>
              <h2 id="app-share-modal-title" className="text-sm sm:text-base font-bold text-white leading-tight">
                Download &amp; Share App
              </h2>
              <p className="text-[11px] text-slate-400">
                Direct APK (no ZIP) &amp; genuine share link
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="studio-scroll flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* 1) Primary Direct Android APK (Raw .APK, NO ZIP, NO GitHub Login!) */}
          <div className="rounded-lg border border-emerald-500/35 bg-[#0B0E14] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">
                Android APK Download (No ZIP)
              </span>
              <span className="text-[10px] font-semibold text-emerald-300">
                Direct .APK
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Share this genuine link with anyone on WhatsApp, Telegram, or Facebook — downloads the raw <span className="font-mono text-white">NewsCast-Studio.apk</span> directly without login.
            </p>
            <div className="flex items-center gap-2 rounded-md border border-slate-800 bg-[#121722] px-2.5 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-300">
                {APK_DIRECT_DOWNLOAD_URL}
              </span>
              <button
                type="button"
                onClick={() => handleCopy(APK_DIRECT_DOWNLOAD_URL, 'apk')}
                aria-label="Copy APK download link"
                className="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
              >
                {copiedKey === 'apk' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  handleNativeShare(
                    'NewsCast Studio APK',
                    'Download NewsCast Studio directly (Android APK, no ZIP):',
                    APK_DIRECT_DOWNLOAD_URL,
                  )
                }
                className="flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
              >
                <Share2 className="h-3.5 w-3.5 shrink-0" />
                Share APK Link
              </button>
              <a
                href={APK_DIRECT_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 transition-colors"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                Download APK
              </a>
            </div>
            <a
              href={APK_RELEASES_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white underline"
            >
              <ExternalLink className="h-3 w-3" />
              Open download page in Chrome
            </a>
          </div>

          {/* 2) Genuine Web App Link (Runs on any Android/iPhone browser) */}
          <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-white">
              Share App Link (Any Phone)
            </div>
            <div className="flex items-center gap-2 rounded-md border border-slate-800 bg-[#121722] px-2.5 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-300">
                {webAppUrl}
              </span>
              <button
                type="button"
                onClick={() => handleCopy(webAppUrl, 'web')}
                aria-label="Copy app link"
                className="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
              >
                {copiedKey === 'web' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                handleNativeShare(
                  'NewsCast Studio',
                  'Create broadcast news videos right on your phone with NewsCast Studio:',
                  webAppUrl,
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-700 bg-[#171E2E] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" />
              Share Web App Link
            </button>
          </div>

          {/* 3) One-Tap Install on This Phone (PWA) */}
          <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Smartphone className="h-4 w-4 text-[#F59E0B] shrink-0" />
              <span>Install on This Phone</span>
            </div>

            {isInstalled ? (
              <div className="flex items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Already installed on this device!</span>
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={handleInstallClick}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white hover:bg-[#BE123C] transition-colors"
              >
                <Download className="h-4 w-4 shrink-0" />
                Install App Icon
              </button>
            ) : isIOS ? (
              <p className="text-[11px] text-slate-300 leading-relaxed">
                On iPhone / iPad Safari: tap <strong className="text-white">Share</strong> then <strong className="text-white">Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-[11px] text-slate-300 leading-relaxed">
                In Chrome, tap <strong className="text-white">⋮ menu</strong> then <strong className="text-white">Install app</strong> / <strong className="text-white">Add to Home screen</strong>.
              </p>
            )}
          </div>

          {shareNote && (
            <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-100">
              {shareNote}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end border-t border-slate-800 bg-[#0F131C] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-4 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
