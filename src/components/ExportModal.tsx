import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, Loader2, X } from 'lucide-react';
import {
  ASPECT_RESOLUTIONS,
  BroadcastTheme,
  LoadedSlideImage,
  ProjectState,
  Slide,
} from '../types';
import { AnalyzedAudioTrack } from '../engine/audioAnalyzer';
import {
  ExportResult,
  exportBroadcastVideo,
  getSupportedExportLabel,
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

type ClipScope = 'full' | '15' | '30' | '60';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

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
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);
  const [status, setStatus] = useState<'idle' | 'rendering' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState({ elapsed: 0, total: 0, percent: 0, sizeBytes: 0, formatLabel: '' });
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<ExportResult | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const supportedFormat = useMemo(() => getSupportedExportLabel(), []);

  if (!open) return null;

  const durationToExport =
    scope === 'full' ? totalDuration : Math.min(totalDuration, Number(scope));

  const resSpec = ASPECT_RESOLUTIONS[project.aspectRatio][project.exportResolution];

  const handleStart = async () => {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }
    setResult(null);
    setErrorMsg('');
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

      const url = URL.createObjectURL(exported.blob);
      setResult(exported);
      setDownloadUrl(url);
      setStatus('done');

      // Automatically trigger browser download right when rendering completes
      const a = document.createElement('a');
      a.href = url;
      a.download = exported.filename;
      a.click();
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

  const handleClose = () => {
    if (status === 'rendering') {
      handleCancel();
    }
    onClose();
  };

  const scopeButtons: { id: ClipScope; label: string }[] = [
    { id: 'full', label: `Full (${formatTimecode(totalDuration)})` },
    { id: '15', label: '15s Test' },
    { id: '30', label: '30s Clip' },
    { id: '60', label: '1m Clip' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700/80 bg-[#121722] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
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
        <div className="p-5 space-y-5">
          {status === 'rendering' ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-[#E11D48] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white">
                    Recording video stream directly in browser…
                  </div>
                  <div className="text-xs text-slate-400">
                    Keep this tab open until recording finishes.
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
                </span>
                <span>{formatBytes(progress.sizeBytes)}</span>
              </div>
            </div>
          ) : status === 'done' && result && downloadUrl ? (
            <div className="space-y-4 py-2">
              <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-emerald-200">
                    Video Ready & Downloaded
                  </div>
                  <div className="text-xs text-emerald-100/75 mt-1 font-mono break-all">
                    {result.filename} · {formatBytes(result.blob.size)}
                  </div>
                </div>
              </div>
              <a
                href={downloadUrl}
                download={result.filename}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E11D48] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#BE123C] transition-colors"
              >
                <Download className="h-4 w-4" />
                Download Again
              </a>
            </div>
          ) : (
            <>
              {status === 'error' && errorMsg && (
                <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              {/* Export Scope */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  Duration to Export
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {scopeButtons.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setScope(b.id)}
                      className={`rounded-md border px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        scope === b.id
                          ? 'border-[#E11D48] bg-[#E11D48]/15 text-white'
                          : 'border-slate-800 bg-[#171E2E] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                {durationToExport >= 180 && (
                  <p className="mt-2 text-[11px] text-amber-300/90 leading-snug">
                    Browser recording runs in real time ({formatTimecode(durationToExport)} wall-clock time). You can test a 15s clip first or keep this tab open for the full 10-minute render.
                  </p>
                )}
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
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#171E2E] p-1">
                    {([30, 60] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => onUpdateProject({ exportFps: f })}
                        className={`rounded-md py-1.5 font-mono text-xs font-medium transition-colors ${
                          project.exportFps === f
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {f} fps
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
        <div className="flex items-center justify-end gap-2 border-t border-slate-800 bg-[#0F131C] px-5 py-3.5">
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
