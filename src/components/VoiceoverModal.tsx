import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Play,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { AnimationMode } from '../types';
import { formatTimecode } from '../engine/parser';
import {
  GeneratedVoiceoverResult,
  TTS_VOICE_PRESETS,
  TtsEngineMode,
  TtsLanguageCode,
  countWords,
  detectScriptLanguage,
  estimateSpeechDurationSec,
  generateVoiceoverFromScript,
  hasNativeTtsEngine,
  saveGeneratedAudioToAndroidMusic,
} from '../engine/ttsGenerator';
import { triggerBlobDownload } from '../engine/exporter';

interface VoiceoverModalProps {
  open: boolean;
  initialScript: string;
  animationMode: AnimationMode;
  onApplyVoiceover: (result: GeneratedVoiceoverResult, scriptUsed: string) => Promise<void>;
  onClose: () => void;
}

const SPEED_OPTIONS = [
  { label: '0.9x Slow', value: 0.9 },
  { label: '1.0x Normal', value: 1.0 },
  { label: '1.1x Fast', value: 1.1 },
];

export const VoiceoverModal: React.FC<VoiceoverModalProps> = ({
  open,
  initialScript,
  animationMode,
  onApplyVoiceover,
  onClose,
}) => {
  const [scriptText, setScriptText] = useState(initialScript);
  const [engineMode, setEngineMode] = useState<TtsEngineMode>('free-unlimited');
  const [voiceId, setVoiceId] = useState(TTS_VOICE_PRESETS[0].id);
  const [language, setLanguage] = useState<TtsLanguageCode>(() =>
    detectScriptLanguage(initialScript),
  );
  const [speed, setSpeed] = useState(1.0);
  const [generating, setGenerating] = useState(false);
  const [percent, setPercent] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<GeneratedVoiceoverResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const lastOpenRef = useRef(false);

  // Sync latest editor script whenever modal opens fresh
  if (open && !lastOpenRef.current) {
    lastOpenRef.current = true;
    setScriptText(initialScript);
    setLanguage(detectScriptLanguage(initialScript));
    setErrorMsg('');
    setSaveNotice('');
  } else if (!open && lastOpenRef.current) {
    lastOpenRef.current = false;
  }

  const isNative = hasNativeTtsEngine();
  const wordCount = useMemo(() => countWords(scriptText), [scriptText]);
  const selectedPreset = useMemo(
    () => TTS_VOICE_PRESETS.find((v) => v.id === voiceId) ?? TTS_VOICE_PRESETS[0],
    [voiceId],
  );
  const estDurationSec = useMemo(
    () => estimateSpeechDurationSec(scriptText, selectedPreset.androidRate * speed),
    [scriptText, selectedPreset, speed],
  );

  if (!open) return null;

  const cleanupPreviewUrl = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
    }
  };

  const handleGenerate = async (overrideMode?: TtsEngineMode) => {
    if (generating) return;
    const chosenMode = overrideMode ?? engineMode;
    if (overrideMode) setEngineMode(overrideMode);
    setErrorMsg('');
    setSaveNotice('');
    if (wordCount === 0) {
      setErrorMsg('Pehle box mein apni script likhein ya paste karein.');
      return;
    }

    cleanupPreviewUrl();
    setResult(null);
    setGenerating(true);
    setPercent(2);
    setStatusText('Voiceover shuru kar raha hoon…');

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await generateVoiceoverFromScript({
        script: scriptText,
        voicePreset: selectedPreset,
        language,
        speedMultiplier: speed,
        animationMode,
        engineMode: chosenMode,
        signal: ctrl.signal,
        onProgress: (p) => {
          setPercent(p.percent);
          setStatusText(p.statusText);
        },
      });
      const url = URL.createObjectURL(res.file);
      setPreviewUrl(url);
      setResult(res);
      setPercent(100);
      setStatusText(`Audio ready — ${formatTimecode(res.durationSec)} (${res.slides.length} synced slides)`);
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') {
        setStatusText('Cancelled.');
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Voice audio generate nahi ho saka.',
        );
      }
    } finally {
      abortRef.current = null;
      setGenerating(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleUseInVideo = async () => {
    if (!result) return;
    setErrorMsg('');
    await onApplyVoiceover(result, scriptText);
    onClose();
  };

  const handleDownloadWav = () => {
    if (!result) return;
    setErrorMsg('');
    setSaveNotice('');
    if (result.nativeCacheFilename) {
      try {
        const savedPath = saveGeneratedAudioToAndroidMusic(
          result.nativeCacheFilename,
          result.file.name,
        );
        if (savedPath) {
          setSaveNotice(`Phone mein save ho gaya: ${savedPath}`);
          return;
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Audio save failed.');
        return;
      }
    }
    const url = previewUrl || URL.createObjectURL(result.file);
    triggerBlobDownload(url, result.file.name);
    setSaveNotice(`Downloaded: ${result.file.name}`);
  };

  const handleClose = () => {
    if (generating) {
      abortRef.current?.abort();
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voiceover-modal-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-700/80 bg-[#121722] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Volume2 className="h-4 w-4 text-[#F59E0B] shrink-0" />
            <div className="min-w-0">
              <h2 id="voiceover-modal-title" className="text-sm font-bold text-white truncate">
                Text-to-Audio Generator (Free)
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {isNative
                  ? 'Free Unlimited Phone Voice Active (8–15+ min, offline ready)'
                  : 'Studio HD AI Voice Active (8–10+ min broadcast quality)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close voiceover generator"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="studio-scroll flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* Voice Engine Selector on Web / Info badge on APK */}
          {isNative ? (
            <div className="rounded-md border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200 leading-snug">
              APK mein unlimited free offline phone voice active hai (8–15+ min, zero limit).
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0E14] p-1 border border-slate-800">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => {
                    setEngineMode('free-unlimited');
                    setErrorMsg('');
                  }}
                  className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                    engineMode === 'free-unlimited'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Free Unlimited (No Limit)
                </button>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => {
                    setEngineMode('studio-hd');
                    setErrorMsg('');
                  }}
                  className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                    engineMode === 'studio-hd'
                      ? 'bg-[#E11D48] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Studio HD AI Voice
                </button>
              </div>
              <p className="text-[10px] text-slate-400 leading-snug">
                {engineMode === 'free-unlimited'
                  ? 'Free Unlimited: 8–15+ minute Hindi/English audio bina kisi rate limit ke turant banega (MP3).'
                  : 'Studio HD AI Voice: 5 anchor voices — agar rate limit aaye to upar Free Unlimited mode chunein.'}
              </p>
            </div>
          )}

          {/* Script Box */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="tts-script-box" className="text-xs font-semibold text-slate-200">
                Script Text (Hindi / Hinglish / English)
              </label>
              <span className="font-mono text-[11px] text-[#F59E0B] tabular-nums">
                {wordCount} words · ~{formatTimecode(estDurationSec)}
              </span>
            </div>
            <textarea
              id="tts-script-box"
              rows={6}
              disabled={generating}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder="Yahan apni 1 minute se 10+ minute tak ki script paste karein…"
              className="w-full resize-y rounded-md border border-slate-700 bg-[#0B0E14] px-3 py-2 text-xs sm:text-[13px] leading-relaxed text-slate-100 placeholder-slate-500 focus:border-[#E11D48] focus:outline-none disabled:opacity-60"
            />
            <p className="mt-1 text-[10px] text-slate-400">
              Tip: 8–10 minute audio ke liye lagbhag 1,000–1,300 words paste karein. Voice banne ke baad slides exact time par auto-sync ho jayengi.
            </p>
          </div>

          {/* Language & Speed */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                Language
              </label>
              <select
                value={language}
                disabled={generating}
                onChange={(e) => setLanguage(e.target.value as TtsLanguageCode)}
                className="w-full rounded-md border border-slate-700 bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              >
                <option value="hi-IN">Hindi (India)</option>
                <option value="en-IN">English (India)</option>
                <option value="en-US">English (Global)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                Speaking Speed
              </label>
              <select
                value={speed}
                disabled={generating}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              >
                {SPEED_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Voice Preset Picker */}
          {(isNative || engineMode === 'studio-hd') && (
            <div>
              <div className="text-[11px] font-medium text-slate-400 mb-1.5">
                Voice Style chunein
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {TTS_VOICE_PRESETS.map((v) => {
                  const active = v.id === voiceId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={generating}
                      onClick={() => setVoiceId(v.id)}
                      className={`rounded-md border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-[#E11D48] bg-[#E11D48]/15'
                          : 'border-slate-800 bg-[#171E2E] hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{v.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{v.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Progress bar */}
          {generating && (
            <div className="rounded-lg border border-slate-700 bg-[#0B0E14] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-200 min-w-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F59E0B] shrink-0" />
                  <span className="truncate">{statusText || 'Generating audio…'}</span>
                </div>
                <span className="font-mono text-[#F59E0B] tabular-nums shrink-0">
                  {percent}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-[#E11D48] transition-all duration-300"
                  style={{ width: `${Math.max(4, percent)}%` }}
                />
              </div>
            </div>
          )}

          {/* Error banner */}
          {errorMsg && (
            <div className="rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200 space-y-2">
              <p>{errorMsg}</p>
              {!isNative && engineMode === 'studio-hd' && (
                <button
                  type="button"
                  onClick={() => void handleGenerate('free-unlimited')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 transition-colors"
                >
                  <Sparkles className="h-3 w-3" />
                  Abhi Free Unlimited Voice se Banayein
                </button>
              )}
            </div>
          )}

          {/* Result Preview */}
          {result && !generating && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Voiceover Ready — {formatTimecode(result.durationSec)} ({result.slides.length} synced slides)
                </span>
              </div>
              {previewUrl && (
                <audio src={previewUrl} controls className="w-full h-9" />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleUseInVideo()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
                >
                  <Play className="h-3.5 w-3.5" />
                  Video mein Lagayein (Auto-Sync)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadWav}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-slate-600 bg-[#0B0E14] px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-800 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  {result.file.name.endsWith('.mp3') ? 'Save MP3' : 'Save WAV'}
                </button>
              </div>
              {saveNotice && (
                <p className="text-[11px] text-emerald-300">{saveNotice}</p>
              )}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-800 bg-[#0F131C] px-4 py-3">
          {generating ? (
            <button
              type="button"
              onClick={handleCancel}
              className="flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGenerate()}
              className="flex items-center gap-2 rounded-md bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white hover:bg-[#BE123C] transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {result ? 'Dobara Generate Karein' : 'Generate Free Audio'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
