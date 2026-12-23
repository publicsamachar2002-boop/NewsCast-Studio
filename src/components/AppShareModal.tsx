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

/** Direct public Android APK download & release links (no GitHub sign-in needed!) */
export const APK_DIRECT_DOWNLOAD_URL =
  'https://github.com/publicsamachar2002-boop/NewsCast-Studio/releases/download/latest/NewsCast-Studio.apk';
export const APK_RELEASES_PAGE_URL =
  'https://github.com/publicsamachar2002-boop/NewsCast-Studio/releases';

interface AppShareModalProps {
  open: boolean;
  onClose: () => void;
}

export const AppShareModal: React.FC<AppShareModalProps> = ({ open, onClose }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedKey, setCopiedKey] = useState<'web' | 'apk' | null>(null);
  const [shareNote, setShareNote] = useState('');

  if (!open) return null;

  const webAppUrl =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://github.com/publicsamachar2002-boop/NewsCast-Studio/releases';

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
      setShareNote('NewsCast Studio installed on your home screen!');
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
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="NewsCast Studio"
              className="h-8 w-8 rounded-lg border border-slate-700"
            />
            <div>
              <h2 id="app-share-modal-title" className="text-sm sm:text-base font-bold text-white leading-tight">
                Install &amp; Share App
              </h2>
              <p className="text-[11px] text-slate-400">
                Direct APK &amp; one-tap home screen install
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="studio-scroll flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* 1) One-Tap Install on Phone (PWA) */}
          <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-2.5">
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
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E11D48] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#BE123C] transition-colors"
              >
                <Download className="h-4 w-4 shrink-0" />
                Install NewsCast Studio
              </button>
            ) : isIOS ? (
              <p className="text-[11px] text-slate-300 leading-relaxed">
                On iPhone / iPad Safari: tap the <strong className="text-white">Share</strong> button at the bottom, then tap <strong className="text-white">Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Open this app link in <strong className="text-white">Chrome</strong>, tap the <strong className="text-white">⋮ menu</strong> at top-right, then tap <strong className="text-white">Install app</strong> / <strong className="text-white">Add to Home screen</strong>.
              </p>
            )}
          </div>

          {/* 2) Direct Android APK Download (No GitHub Sign-in needed!) */}
          <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                Direct Android APK
              </span>
              <span className="text-[10px] font-medium text-emerald-300">
                No sign-in needed
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Downloads raw <span className="font-mono text-slate-200">NewsCast-Studio.apk</span> directly from Releases (no ZIP extraction needed).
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
              <a
                href={APK_DIRECT_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                Download APK
              </a>
              <button
                type="button"
                onClick={() =>
                  handleNativeShare(
                    'NewsCast Studio APK',
                    'Download & install NewsCast Studio on Android:',
                    APK_DIRECT_DOWNLOAD_URL,
                  )
                }
                className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#171E2E] px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-800 transition-colors"
              >
                <Share2 className="h-3.5 w-3.5 shrink-0" />
                Share APK Link
              </button>
            </div>
            <a
              href={APK_RELEASES_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white underline"
            >
              <ExternalLink className="h-3 w-3" />
              Open GitHub Releases page
            </a>
          </div>

          {/* 3) Share Genuine Web App Link */}
          <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-white">
              Share App Link (Works on Any Phone)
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
                  'Make broadcast news videos right on your phone with NewsCast Studio:',
                  webAppUrl,
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-700 bg-[#171E2E] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" />
              Share App Link
            </button>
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
