import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Share2,
  Video,
  X,
} from 'lucide-react';
import {
  ASPECT_RESOLUTIONS,
  BroadcastTheme,
  LoadedSlideImage,
  ProjectState,
  Slide,
} from '../types';
import { AnalyzedAudioTrack } from '../engine/audioAnalyzer';
import {
  SOCIAL_SHARE_TARGETS,
  SocialShareTarget,
  canWebShareVideoFile,
  hasNativeGallerySaver,
  isEmbeddedIframe,
  isNativeAndroidApp,
  normalizeVideoMime,
  saveVideoToAndroidPhone,
  shareAndroidFileUri,
  shareVideoBlobViaWeb,
} from '../engine/androidSave';
import {
  ExportProgress,
  ExportResult,
  estimateExportSizeBytes,
  exportBroadcastVideo,
  getSupportedExportLabel,
  triggerBlobDownload,
} from '../engine/exporter';
import { formatTimecode } from '../engine/parser';

interface ExportModalProps {
  open: boolean;
  project: ProjectState;
  slides: Slide[];
  theme: BroadcastTheme;
  totalDuration: number;
  audioTrack: AnalyzedAudioTrack | null;
  slideImages: Record<string, LoadedSlideImage>;
  onUpdateProject: (patch: Partial<ProjectState>) => void;
  onClose: () => void;
}

type ClipScope = 'full' | 'custom';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const TARGET_STYLES: Record<
  Exclude<SocialShareTarget, 'any'>,
  { bg: string; border: string; text: string }
> = {
  whatsapp: {
    bg: 'bg-emerald-500/15 hover:bg-emerald-500/25',
    border: 'border-emerald-500/40',
    text: 'text-emerald-200',
  },
  youtube: {
    bg: 'bg-red-500/15 hover:bg-red-500/25',
    border: 'border-red-500/40',
    text: 'text-red-200',
  },
  instagram: {
    bg: 'bg-pink-500/15 hover:bg-pink-500/25',
    border: 'border-pink-500/40',
    text: 'text-pink-200',
  },
  facebook: {
    bg: 'bg-blue-500/15 hover:bg-blue-500/25',
    border: 'border-blue-500/40',
    text: 'text-blue-200',
  },
};

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  project,
  slides,
  theme,
  totalDuration,
  audioTrack,
  slideImages,
  onUpdateProject,
  onClose,
}) => {
  const [scope, setScope] = useState<ClipScope>('full');
  const [customSeconds, setCustomSeconds] = useState<number>(() =>
    Math.max(10, Math.round(totalDuration)),
  );
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);
  const [status, setStatus] = useState<'idle' | 'rendering' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState<ExportProgress>({
    elapsed: 0,
    total: 0,
    percent: 0,
    sizeBytes: 0,
    formatLabel: '',
  });
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<ExportResult | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    tone: 'ok' | 'warn';
    text: string;
    linkUrl?: string;
    linkLabel?: string;
  } | null>(null);
  const [savingManual, setSavingManual] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const supportedFormat = useMemo(() => getSupportedExportLabel(), []);
  const inIframe = useMemo(() => isEmbeddedIframe(), []);
  const canWebShareResult = useMemo(
    () =>
      result ? canWebShareVideoFile(result.mimeType, result.filename) : false,
    [result],
  );

  if (!open) return null;

  const maxDuration = Math.max(5, Math.ceil(totalDuration));
  const clampedCustom = Math.max(5, Math.min(maxDuration, customSeconds));
  const durationToExport = scope === 'full' ? totalDuration : clampedCustom;
  const customMins = Math.floor(clampedCustom / 60);
  const customSecs = Math.floor(clampedCustom % 60);

  const resSpec = ASPECT_RESOLUTIONS[project.aspectRatio][project.exportResolution];
  const shareTitle =
    project.branding.channelName?.trim() ||
    slides[0]?.headline?.slice(0, 60)?.trim() ||
    'NewsCast Studio Video';

  const handleStart = async () => {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }
    setResult(null);
    setErrorMsg('');
    setActionNotice(null);
    setStatus('rendering');
    setProgress({
      elapsed: 0,
      total: durationToExport,
      percent: 0,
      sizeBytes: 0,
      formatLabel: supportedFormat,
    });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const exported = await exportBroadcastVideo({
        project,
        slides,
        theme,
        durationToExport,
        includeAudio,
        audioTrack,
        slideImages,
        onProgress: (p) => setProgress(p),
        signal: controller.signal,
      });

      const cleanMime = normalizeVideoMime(exported.mimeType, exported.filename);
      const safeBlob =
        exported.blob.type === cleanMime
          ? exported.blob
          : new Blob([exported.blob], { type: cleanMime });
      const normalizedExport: ExportResult = {
        ...exported,
        blob: safeBlob,
        mimeType: cleanMime,
      };

      const url = URL.createObjectURL(safeBlob);
      setResult(normalizedExport);
      setDownloadUrl(url);
      setStatus('done');

      // On regular web (not APK), trigger best-effort auto-download AND keep explicit buttons ready
      if (!normalizedExport.androidPath && !isNativeAndroidApp()) {
        try {
          triggerBlobDownload(url, normalizedExport.filename);
        } catch {
          // User can tap Save to Phone or Share buttons right below
        }
      }
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') {
        setStatus('idle');
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Export failed unexpectedly.');
      setStatus('error');
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  };

  const handleSaveToPhone = async () => {
    if (!result || !downloadUrl) return;
    setActionNotice(null);

    // 1) Inside Android APK: save directly via MediaStore Gallery bridge
    if (isNativeAndroidApp()) {
      setSavingManual(true);
      const outcome = await saveVideoToAndroidPhone(
        result.blob,
        result.filename,
        result.mimeType,
      );
      setSavingManual(false);
      if (outcome.saved) {
        setResult({
          ...result,
          androidPath: outcome.saved.displayPath,
          androidUri: outcome.saved.uri,
          savedToGallery: outcome.saved.savedToGallery,
          androidSaveError: undefined,
        });
        setActionNotice({
          tone: 'ok',
          text: outcome.saved.savedToGallery
            ? `Saved in ${outcome.saved.displayPath}`
            : `Saved in ${outcome.saved.displayPath} — use Share below to send to Gallery.`,
        });
        return;
      }
      setActionNotice({
        tone: 'warn',
        text: outcome.error
          ? `Could not auto-save (${outcome.error}). Tap Share / More Apps below to save.`
          : 'Could not save directly. Tap Share / More Apps below.',
      });
      return;
    }

    // 2) Web browser: fresh user-gesture download (with clean MP4/WebM MIME)
    try {
      triggerBlobDownload(downloadUrl, result.filename);
      setActionNotice({
        tone: 'ok',
        text: inIframe
          ? 'Download sent. If your preview window blocked it, tap Share / More Apps below or open the app in Chrome.'
          : 'Download started — check your phone’s Downloads folder (or tap Share below to save to Gallery).',
      });
    } catch {
      setActionNotice({
        tone: 'warn',
        text: 'Browser blocked download — tap Share / More Apps below to save the video.',
      });
    }
  };

  const handleShareTarget = async (target: SocialShareTarget) => {
    if (!result || !downloadUrl) return;
    setActionNotice(null);
    const info = SOCIAL_SHARE_TARGETS.find((t) => t.id === target);

    // 1) Inside Android APK: open exact app (WhatsApp / YouTube / Instagram / Facebook) or chooser
    if (result.androidUri) {
      const ok = await shareAndroidFileUri(
        result.androidUri,
        result.filename,
        result.mimeType,
        target,
        shareTitle,
      );
      if (ok) {
        setActionNotice({
          tone: 'ok',
          text:
            target === 'any'
              ? 'Opened Android share menu — choose Gallery, Files, or any app.'
              : `Opened ${info?.label || 'Share'} with your video ready.`,
        });
        return;
      }
    }

    // 2) Mobile browser Web Share API Level 2 (native Android share sheet with actual video attached!)
    if (canWebShareResult) {
      const outcome = await shareVideoBlobViaWeb(
        result.blob,
        result.filename,
        result.mimeType,
        shareTitle,
      );
      if (outcome === 'shared') {
        setActionNotice({
          tone: 'ok',
          text:
            target === 'any'
              ? 'Video shared successfully.'
              : `Pick ${info?.label || 'your app'} from the share sheet to upload.`,
        });
        return;
      }
      if (outcome === 'cancelled') {
        return;
      }
    }

    // 3) Fallback when direct file sharing is unsupported (desktop / embedded WebView):
    // Download the video first and show an official upload link (no window.open!)
    try {
      triggerBlobDownload(downloadUrl, result.filename);
    } catch {
      // ignore
    }

    if (info?.webUploadUrl) {
      setActionNotice({
        tone: 'warn',
        text: `Video saved first (direct ${info.label} share needs Android Chrome or the APK). Open ${info.label} to upload it:`,
        linkUrl: info.webUploadUrl,
        linkLabel: `Open ${info.label} Upload`,
      });
    } else {
      setActionNotice({
        tone: 'warn',
        text: 'Direct app sharing is supported on Android Chrome and the Android APK. Video download was started instead.',
      });
    }
  };

  const handleClose = () => {
    if (status === 'rendering') {
      handleCancel();
    }
    onClose();
  };

  const estBytes = estimateExportSizeBytes(
    durationToExport,
    project.exportResolution,
    project.exportFps,
    includeAudio,
  );
  const isApk = isNativeAndroidApp();
  const hasGallery = hasNativeGallerySaver();
  const canAnyShare = Boolean(result?.androidUri) || canWebShareResult;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-xl border border-slate-700/80 bg-[#121722] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 sm:px-5 py-3.5 sm:py-4">
          <div>
            <h2 id="export-modal-title" className="text-base font-bold text-white">
              Export Broadcast Video
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {resSpec.platform} · {resSpec.label} · {supportedFormat}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close export dialog"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="studio-scroll flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {status === 'rendering' ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-[#E11D48] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white">
                    {progress.engineLabel || 'Fast Video Export'} — {progress.formatLabel}
                  </div>
                  <div className="text-xs text-slate-400">
                    {progress.speedRatio && progress.speedRatio > 1.05
                      ? `Rendering ${progress.speedRatio.toFixed(1)}× faster than real time`
                      : 'Keep this screen open until saving finishes.'}
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-[#F59E0B]">
                  {Math.round(progress.percent)}%
                </span>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-[#E11D48] transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <div className="flex items-center justify-between font-mono text-xs tabular-nums text-slate-400">
                <span>
                  {formatTimecode(progress.elapsed)} / {formatTimecode(progress.total)}
                  {progress.etaSeconds !== undefined && progress.etaSeconds > 0
                    ? ` · ETA ${Math.ceil(progress.etaSeconds)}s`
                    : ''}
                </span>
                <span>{formatBytes(progress.sizeBytes)}</span>
              </div>
            </div>
          ) : status === 'done' && result && downloadUrl ? (
            <div className="space-y-3.5 py-0.5">
              {/* Save status banner */}
              <div
                className={`flex items-start gap-2.5 rounded-lg border p-3 ${
                  result.androidSaveError
                    ? 'border-amber-500/40 bg-amber-500/10'
                    : 'border-emerald-500/35 bg-emerald-500/10'
                }`}
              >
                {result.androidSaveError ? (
                  <AlertCircle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div
                    className={`text-sm font-semibold ${
                      result.androidSaveError ? 'text-amber-200' : 'text-emerald-200'
                    }`}
                  >
                    {result.savedToGallery
                      ? 'Saved to Phone Gallery!'
                      : result.androidPath
                        ? 'Saved on Android Phone!'
                        : result.androidSaveError
                          ? 'Video Ready — Tap Save or Share'
                          : 'Video Ready to Save & Share!'}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 font-mono break-all ${
                      result.androidSaveError ? 'text-amber-100/80' : 'text-emerald-100/75'
                    }`}
                  >
                    {result.androidPath ?? result.filename} · {formatBytes(result.blob.size)}
                  </div>
                  {result.androidSaveError && (
                    <div className="text-[11px] text-amber-200/90 mt-1">
                      Auto-save note: {result.androidSaveError}
                    </div>
                  )}
                </div>
              </div>

              {/* In-iframe warning if running inside preview pane */}
              {!isApk && inIframe && (
                <div className="rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100 leading-snug">
                  Preview pane blocks automatic file downloads. Tap{' '}
                  <span className="font-semibold">WhatsApp / YouTube / Share</span> below, or open the app link directly in Chrome to save.
                </div>
              )}

              {/* Playable video preview */}
              <div className="overflow-hidden rounded-lg border border-slate-700 bg-black">
                <video
                  src={downloadUrl}
                  controls
                  playsInline
                  className="max-h-44 w-full object-contain bg-black"
                />
              </div>

              {/* Primary Save + All Apps Share */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={savingManual}
                  onClick={handleSaveToPhone}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E11D48] px-3 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#BE123C] disabled:opacity-60 transition-colors"
                >
                  {savingManual ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="h-4 w-4 shrink-0" />
                  )}
                  <span className="truncate">
                    {isApk ? 'Save to Gallery' : 'Save to Phone'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleShareTarget('any')}
                  className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-600 bg-[#1A2233] px-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-100 hover:bg-slate-700/80 transition-colors"
                >
                  <Share2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {canAnyShare ? 'Share / More' : 'Download'}
                  </span>
                </button>
              </div>

              {/* Direct Publish / Share buttons: WhatsApp, YouTube, Instagram, Facebook */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                  <span>Direct Share &amp; Publish</span>
                  <span className="font-normal text-slate-400">
                    {result.androidUri
                      ? 'Opens app with video'
                      : canWebShareResult
                        ? 'Uses phone share sheet'
                        : 'Downloads & opens upload'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SOCIAL_SHARE_TARGETS.map((target) => {
                    const style = TARGET_STYLES[target.id as Exclude<SocialShareTarget, 'any'>];
                    return (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() => handleShareTarget(target.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-md border px-2 py-2 text-xs font-semibold transition-colors ${style.bg} ${style.border} ${style.text}`}
                      >
                        {target.id === 'whatsapp' ? (
                          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                        ) : target.id === 'youtube' ? (
                          <Video className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Share2 className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">{target.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Inline feedback notice for save/share action */}
              {actionNotice && (
                <div
                  className={`rounded-md border px-3 py-2 text-[11px] leading-snug ${
                    actionNotice.tone === 'ok'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                  }`}
                >
                  <div>{actionNotice.text}</div>
                  {actionNotice.linkUrl && actionNotice.linkLabel && (
                    <a
                      href={actionNotice.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 font-semibold underline text-white"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {actionNotice.linkLabel}
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {status === 'error' && errorMsg && (
                <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              {/* Export Duration: Full Video (auto) or Custom Exact Length */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-300">
                    Duration to Export
                  </label>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#F59E0B]">
                    {formatTimecode(durationToExport)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#171E2E] p-1">
                  <button
                    type="button"
                    onClick={() => setScope('full')}
                    className={`rounded-md py-1.5 px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      scope === 'full'
                        ? 'bg-[#E11D48] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Full ({formatTimecode(totalDuration)})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScope('custom');
                      setCustomSeconds((prev) =>
                        prev > maxDuration || prev < 5 ? maxDuration : prev,
                      );
                    }}
                    className={`rounded-md py-1.5 px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      scope === 'custom'
                        ? 'bg-[#E11D48] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Custom Time
                  </button>
                </div>

                {scope === 'custom' && (
                  <div className="space-y-2 rounded-md border border-slate-800 bg-[#0B0E14] p-2.5">
                    <input
                      type="range"
                      min={5}
                      max={maxDuration}
                      step={1}
                      value={clampedCustom}
                      onChange={(e) => setCustomSeconds(Number(e.target.value))}
                      className="w-full"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center justify-between gap-2 rounded border border-slate-700/80 bg-[#121722] px-2.5 py-1.5 text-[11px] text-slate-400">
                        <span>Minutes</span>
                        <input
                          type="number"
                          min={0}
                          max={Math.floor(maxDuration / 60)}
                          value={customMins}
                          onChange={(e) => {
                            const m = Math.max(0, Number(e.target.value) || 0);
                            setCustomSeconds(Math.max(5, Math.min(maxDuration, m * 60 + customSecs)));
                          }}
                          className="w-12 bg-transparent text-right font-mono text-xs text-white focus:outline-none"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-2 rounded border border-slate-700/80 bg-[#121722] px-2.5 py-1.5 text-[11px] text-slate-400">
                        <span>Seconds</span>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          value={customSecs}
                          onChange={(e) => {
                            const s = Math.max(0, Math.min(59, Number(e.target.value) || 0));
                            setCustomSeconds(Math.max(5, Math.min(maxDuration, customMins * 60 + s)));
                          }}
                          className="w-12 bg-transparent text-right font-mono text-xs text-white focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-400 leading-snug">
                  Est. size: <span className="font-mono text-slate-200">~{formatBytes(estBytes)}</span> ·{' '}
                  {hasGallery
                    ? 'Saves directly to Phone Gallery (Movies/NewsCast-Studio/) with direct WhatsApp, YouTube, Instagram & Facebook share.'
                    : 'Any length supported. After export, save to phone or share directly to WhatsApp, YouTube, Instagram & Facebook.'}
                </p>
              </div>

              {/* Quality & FPS */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Resolution
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#171E2E] p-1">
                    {(['720p', '1080p'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => onUpdateProject({ exportResolution: r })}
                        className={`rounded-md py-1.5 font-mono text-xs font-medium transition-colors ${
                          project.exportResolution === r
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Frame Rate
                  </label>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#171E2E] p-1">
                    {([24, 30, 60] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => onUpdateProject({ exportFps: f })}
                        className={`rounded-md py-1.5 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
                          project.exportFps === f
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {f}fps
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Audio option */}
              <button
                type="button"
                onClick={() => setIncludeAudio(!includeAudio)}
                className="flex w-full items-center justify-between rounded-md border border-slate-800 bg-[#171E2E] px-3 py-2.5 text-left"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-100">
                    {audioTrack ? 'Include Uploaded Audio Track + SFX' : 'Include Broadcast Audio & SFX'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {audioTrack
                      ? `Syncs "${audioTrack.fileName}" directly inside the video`
                      : 'Records transition whooshes, chimes, and studio bed into video'}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    includeAudio ? 'bg-[#E11D48]' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                      includeAudio ? 'translate-x-[18px]' : 'translate-x-[3px]'
                    }`}
                  />
                </span>
              </button>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-800 bg-[#0F131C] px-4 sm:px-5 py-3 sm:py-3.5">
          {status === 'rendering' ? (
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-md border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors"
            >
              Cancel Export
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-md px-4 py-2 text-xs font-medium text-slate-300 hover:text-white transition-colors"
              >
                {status === 'done' ? 'Close' : 'Cancel'}
              </button>
              {status !== 'done' && (
                <button
                  type="button"
                  disabled={slides.length === 0}
                  onClick={handleStart}
                  className="flex items-center gap-2 rounded-md bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white hover:bg-[#BE123C] disabled:opacity-40 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Start Video Export
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
