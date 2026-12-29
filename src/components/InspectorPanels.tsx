import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Mic,
  Music,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Target,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  AnimationDirection,
  AnimationMode,
  AudioSettings,
  BackgroundCategory,
  BrandingSettings,
  DIRECTION_LIST,
  FxSettings,
  LoadedSlideImage,
  ProjectState,
  Slide,
  SlideImageFit,
  SlideLayout,
  SlideMediaMode,
  SplitMode,
  ThemeId,
} from '../types';
import {
  BACKGROUND_CATEGORIES,
  SAMPLE_TEMPLATES,
  THEME_LIST,
  resolveSlideTheme,
} from '../data/presets';
import {
  AnalyzedAudioTrack,
  AudioSensitivity,
  AudioSyncMode,
} from '../engine/audioAnalyzer';
import { formatTimecode } from '../engine/parser';

export type StudioTab = 'editor' | 'styles' | 'fx' | 'slides';

interface InspectorPanelsProps {
  activeTab: StudioTab;
  project: ProjectState;
  slides: Slide[];
  totalDuration: number;
  activeSlideIndex: number;
  onUpdateProject: (patch: Partial<ProjectState>) => void;
  onUpdateFx: (patch: Partial<FxSettings>) => void;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onUpdateBranding: (patch: Partial<BrandingSettings>) => void;
  onLoadTemplate: (templateId: string) => void;
  onUpdateSlide: (index: number, patch: Partial<Slide>) => void;
  onMoveSlide: (index: number, dir: -1 | 1) => void;
  onDuplicateSlide: (index: number) => void;
  onDeleteSlide: (index: number) => void;
  onAddSlide: () => void;
  onResetSlidesToScript: () => void;
  onJumpToSlide: (index: number) => void;
  onTestSfx: (kind: 'whoosh' | 'impact') => void;
  audioTrack: AnalyzedAudioTrack | null;
  audioAnalyzing: boolean;
  audioError: string;
  onUploadAudio: (file: File) => void;
  onRemoveAudio: () => void;
  onTranscribeHindi: () => void;
  transcribing: boolean;
  transcribeStatus: string;
  onAlignScript: () => void;
  aligning: boolean;
  alignStatus: string;
  slideImages: Record<string, LoadedSlideImage>;
  onAttachSlideImage: (index: number, file: File) => void;
  onRemoveSlideImage: (index: number) => void;
  onAddImageSlides: (files: FileList) => void;
  onOpenImageSearch: (targetSlideIndex: number | null) => void;
  onOpenVoiceover: () => void;
  onAutoMatchImages: () => void;
  autoImaging: boolean;
  autoImageStatus: string;
  autoImageError: string;
}

const DURATION_PRESETS = [
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '3m', seconds: 180 },
  { label: '5m', seconds: 300 },
  { label: '10m', seconds: 600 },
];

const SPLIT_MODES: { id: SplitMode; label: string }[] = [
  { id: 'paragraph', label: 'Paragraph' },
  { id: 'line', label: 'Line' },
  { id: 'sentence', label: 'Sentence' },
  { id: 'smart', label: 'Auto' },
];

const LAYOUT_OPTIONS: { id: SlideLayout; label: string }[] = [
  { id: 'breaking', label: 'Breaking' },
  { id: 'headline', label: 'Headline' },
  { id: 'lower-third', label: 'Lower-Third' },
  { id: 'split-band', label: 'Split Band' },
  { id: 'quote', label: 'Quote' },
];

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 py-2 text-left border-b border-slate-800/60 last:border-b-0 hover:bg-slate-800/20 px-1 rounded transition-colors"
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-200">{label}</div>
        {hint && <div className="text-[11px] text-slate-500 mt-0.5">{hint}</div>}
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[#E11D48]' : 'bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </span>
    </button>
  );
}

export const InspectorPanels: React.FC<InspectorPanelsProps> = ({
  activeTab,
  project,
  slides,
  totalDuration,
  activeSlideIndex,
  onUpdateProject,
  onUpdateFx,
  onUpdateAudio,
  onUpdateBranding,
  onLoadTemplate,
  onUpdateSlide,
  onMoveSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onAddSlide,
  onResetSlidesToScript,
  onJumpToSlide,
  onTestSfx,
  audioTrack,
  audioAnalyzing,
  audioError,
  onUploadAudio,
  onRemoveAudio,
  onTranscribeHindi,
  transcribing,
  transcribeStatus,
  onAlignScript,
  aligning,
  alignStatus,
  slideImages,
  onAttachSlideImage,
  onRemoveSlideImage,
  onAddImageSlides,
  onOpenImageSearch,
  onOpenVoiceover,
  onAutoMatchImages,
  autoImaging,
  autoImageStatus,
  autoImageError,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const multiImageInputRef = React.useRef<HTMLInputElement | null>(null);
  const [uploadTargetIdx, setUploadTargetIdx] = React.useState<number | null>(null);
  const [bgFilter, setBgFilter] = React.useState<'all' | BackgroundCategory>('all');
  const singleImageInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadAudio(file);
    }
    e.target.value = '';
  };

  const handleMultiImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAddImageSlides(e.target.files);
    }
    e.target.value = '';
  };

  const handleSingleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && uploadTargetIdx !== null) {
      onAttachSlideImage(uploadTargetIdx, file);
    }
    setUploadTargetIdx(null);
    e.target.value = '';
  };

  if (activeTab === 'editor') {
    return (
      <div className="space-y-6">
        {/* Audio Track & Automatic Text Sync */}
        <section className="rounded-lg border border-slate-800 bg-[#141A26] p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Music className="h-4 w-4 text-[#F59E0B] shrink-0" />
              <h2 className="text-xs font-semibold text-slate-100 truncate">
                Audio Track Auto-Sync
              </h2>
            </div>
            {audioTrack && (
              <span className="font-mono text-[11px] text-[#F59E0B] tabular-nums shrink-0">
                {formatTimecode(audioTrack.duration)}
              </span>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.webm"
            onChange={handleFileChange}
            className="hidden"
          />

          {!audioTrack ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled={audioAnalyzing}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-slate-600 bg-[#0B0E14]/80 px-3 py-3 text-xs font-medium text-slate-200 hover:border-[#E11D48] hover:text-white transition-colors disabled:opacity-60"
              >
                {audioAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#E11D48]" />
                    <span>Analyzing audio rhythm & pauses…</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4 text-[#E11D48]" />
                    <span>Upload Audio (MP3 / WAV / M4A)</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenVoiceover}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-3 py-2.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#F59E0B]/25 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                <span>Script se Free Audio Banayein (8–10 min)</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 rounded-md bg-[#0B0E14] px-2.5 py-2 border border-slate-800">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-100 truncate">
                    {audioTrack.fileName}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {audioTrack.pauseCandidates.length} pauses · {audioTrack.beatCandidates.length} beats
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Replace audio file"
                    className="rounded px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    onClick={onRemoveAudio}
                    title="Remove audio track"
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-400 transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={aligning || transcribing}
                onClick={onAlignScript}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-emerald-500/45 bg-emerald-600/20 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-600/30 disabled:opacity-60 transition-colors"
              >
                {aligning ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-emerald-300" />
                    <span className="truncate">{alignStatus || 'Audio se script mila raha hoon…'}</span>
                  </>
                ) : (
                  <>
                    <Target className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    <span>Exact Script Match (Sensor Sync)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={transcribing || aligning}
                onClick={onTranscribeHindi}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E11D48] px-3 py-2 text-xs font-semibold text-white hover:bg-[#BE123C] disabled:opacity-65 transition-colors"
              >
                {transcribing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span className="truncate">{transcribeStatus || 'Audio sun raha hoon…'}</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 shrink-0" />
                    <span>Audio se Hindi Text Banayein</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={transcribing || aligning}
                onClick={onOpenVoiceover}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-3 py-2 text-xs font-semibold text-[#FDE68A] hover:bg-[#F59E0B]/25 disabled:opacity-60 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                <span>Voice Banayein (HD Studio &amp; Free Audio)</span>
              </button>

              {(alignStatus || transcribeStatus) && !transcribing && !aligning && (
                <p className="text-[11px] text-emerald-300 leading-snug">
                  {alignStatus || transcribeStatus}
                </p>
              )}

              <ToggleRow
                label="Auto-sync text changes to audio"
                hint="Locks total length and shifts headlines on audio cues"
                checked={project.audio.autoSyncToAudio}
                onChange={(next) =>
                  onUpdateAudio({ autoSyncToAudio: next })
                }
              />

              {project.audio.autoSyncToAudio && (
                <>
                  <div>
                    <div className="text-[11px] text-slate-400 mb-1">Tracking Mode</div>
                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0E14] p-1">
                      {(
                        [
                          { id: 'pauses', label: 'Voice Pauses' },
                          { id: 'beats', label: 'Music Beats' },
                          { id: 'even', label: 'Even Fit' },
                        ] as { id: AudioSyncMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onUpdateAudio({ syncMode: m.id })}
                          className={`rounded py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            project.audio.syncMode === m.id
                              ? 'bg-[#E11D48] text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {project.audio.syncMode !== 'even' && (
                    <div>
                      <div className="text-[11px] text-slate-400 mb-1">Snap Sensitivity</div>
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0E14] p-1">
                        {(['low', 'medium', 'high'] as AudioSensitivity[]).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => onUpdateAudio({ syncSensitivity: lvl })}
                            className={`rounded py-1 text-[11px] font-medium capitalize transition-colors ${
                              project.audio.syncSensitivity === lvl
                                ? 'bg-slate-700 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Audio Track Volume</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(project.audio.trackVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={project.audio.trackVolume}
                  onChange={(e) => onUpdateAudio({ trackVolume: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>
          )}

          {audioError && (
            <p className="text-[11px] text-rose-300 leading-snug">{audioError}</p>
          )}
          {!audioTrack && !audioError && (
            <p className="text-[11px] text-slate-400 leading-snug">
              Audio daalte hi waveform track hoga aur aapka text audio ke pauses ya beats ke saath automatic badlega.
            </p>
          )}
        </section>

        {/* Sample Templates */}
        <section>
          <h2 className="text-xs font-semibold text-slate-300 mb-2">Quick Templates</h2>
          <div className="grid grid-cols-1 gap-1.5">
            {SAMPLE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onLoadTemplate(tpl.id)}
                className="flex items-center justify-between rounded-md border border-slate-800 bg-[#151B27] px-3 py-2 text-left hover:border-slate-600 hover:bg-[#1B2232] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 truncate">{tpl.title}</div>
                  <div className="text-[11px] text-slate-400 truncate">{tpl.subtitle}</div>
                </div>
                <span className="ml-2 shrink-0 font-mono text-[11px] text-slate-400">
                  {tpl.aspectRatio} · {formatTimecode(tpl.targetDuration)}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Raw Script Input */}
        <section>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="script-editor" className="text-xs font-semibold text-slate-300">
              Your Script Text
            </label>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {slides.length} slides
            </span>
          </div>
          <textarea
            id="script-editor"
            value={project.script}
            onChange={(e) =>
              onUpdateProject({ script: e.target.value, customSlides: null })
            }
            rows={10}
            placeholder="Paste Hindi, Hinglish, or English news text here. Use Headline | Body format for two-line cards."
            className="w-full resize-y rounded-md border border-slate-700/80 bg-[#0B0E14] px-3 py-2.5 text-[13px] leading-relaxed text-slate-100 placeholder-slate-500 focus:border-[#E11D48] focus:outline-none focus:ring-1 focus:ring-[#E11D48]"
          />
          <p className="mt-1.5 text-[11px] text-slate-400 leading-snug">
            Tip: Separate slides with blank lines. Use <span className="font-mono text-slate-300">Headline | Details</span> to create bold TV news banners.
          </p>

          <button
            type="button"
            disabled={autoImaging || slides.length < 2}
            onClick={onAutoMatchImages}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-sky-500/45 bg-sky-600/20 px-3 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-600/30 disabled:opacity-60 transition-colors"
          >
            {autoImaging ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-sky-300" />
                <span className="truncate">{autoImageStatus || 'Auto photos laga raha hoon…'}</span>
              </>
            ) : (
              <>
                <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span>Auto 1 Text + 1 Photo Lagayein</span>
              </>
            )}
          </button>
          {autoImageStatus && !autoImaging && (
            <p className="mt-1.5 text-[11px] text-emerald-300 leading-snug">{autoImageStatus}</p>
          )}
          {autoImageError && !autoImaging && (
            <p className="mt-1.5 text-[11px] text-rose-300 leading-snug">{autoImageError}</p>
          )}
        </section>

        {/* Split Mode */}
        <section>
          <h2 className="text-xs font-semibold text-slate-300 mb-2">Split Text By</h2>
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#151B27] p-1">
            {SPLIT_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdateProject({ splitMode: m.id, customSlides: null })}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  project.splitMode === m.id
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </section>

        {/* Duration Target up to 10 Minutes */}
        <section className="space-y-3 border-t border-slate-800/80 pt-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-300">Video Length</h2>
            <span className="font-mono text-xs tabular-nums text-[#F59E0B]">
              {formatTimecode(totalDuration)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#151B27] p-1">
            <button
              type="button"
              onClick={() => onUpdateProject({ durationMode: 'auto-fit', customSlides: null })}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                project.durationMode === 'auto-fit'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Target Length
            </button>
            <button
              type="button"
              onClick={() => onUpdateProject({ durationMode: 'fixed-per-slide', customSlides: null })}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                project.durationMode === 'fixed-per-slide'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Per Slide
            </button>
          </div>

          {project.durationMode === 'auto-fit' ? (
            <>
              <div className="grid grid-cols-5 gap-1">
                {DURATION_PRESETS.map((p) => (
                  <button
                    key={p.seconds}
                    type="button"
                    onClick={() =>
                      onUpdateProject({ targetDuration: p.seconds, customSlides: null })
                    }
                    className={`rounded-md border py-1.5 font-mono text-xs font-medium transition-colors ${
                      project.targetDuration === p.seconds
                        ? 'border-[#E11D48] bg-[#E11D48]/15 text-white'
                        : 'border-slate-800 bg-[#151B27] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Exact Duration</span>
                  <span className="font-mono tabular-nums">{formatTimecode(project.targetDuration)}</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={900}
                  step={5}
                  value={project.targetDuration}
                  onChange={(e) =>
                    onUpdateProject({
                      targetDuration: Number(e.target.value),
                      customSlides: null,
                    })
                  }
                  className="w-full"
                />
              </div>
              <ToggleRow
                label="Repeat script to fill 10 min pace"
                hint="Keeps each slide 6–12 seconds with rotating directions"
                checked={project.loopToFill}
                onChange={(next) => onUpdateProject({ loopToFill: next, customSlides: null })}
              />
            </>
          ) : (
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>Seconds per slide</span>
                <span className="font-mono tabular-nums">{project.fixedSlideDuration}s</span>
              </div>
              <input
                type="range"
                min={3}
                max={30}
                step={1}
                value={project.fixedSlideDuration}
                onChange={(e) =>
                  onUpdateProject({
                    fixedSlideDuration: Number(e.target.value),
                    customSlides: null,
                  })
                }
                className="w-full"
              />
            </div>
          )}
        </section>

        {/* Channel Branding */}
        <section className="space-y-3 border-t border-slate-800/80 pt-5">
          <h2 className="text-xs font-semibold text-slate-300">Channel Branding</h2>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Channel Name</label>
              <input
                type="text"
                value={project.branding.channelName}
                onChange={(e) => onUpdateBranding({ channelName: e.target.value })}
                placeholder="Optional (none)"
                className="w-full rounded-md border border-slate-700/80 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Badge Text</label>
              <input
                type="text"
                value={project.branding.liveLabel}
                onChange={(e) => onUpdateBranding({ liveLabel: e.target.value })}
                placeholder="LIVE"
                className="w-full rounded-md border border-slate-700/80 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">City / Desk</label>
              <input
                type="text"
                value={project.branding.locationLabel}
                onChange={(e) => onUpdateBranding({ locationLabel: e.target.value })}
                placeholder="NEW DELHI"
                className="w-full rounded-md border border-slate-700/80 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Ticker Prefix</label>
              <input
                type="text"
                value={project.branding.tickerPrefix}
                onChange={(e) => onUpdateBranding({ tickerPrefix: e.target.value })}
                placeholder="BREAKING"
                className="w-full rounded-md border border-slate-700/80 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              />
            </div>
          </div>
          <ToggleRow
            label="Feed bottom ticker from script"
            checked={project.branding.useScriptAsTicker}
            onChange={(next) => onUpdateBranding({ useScriptAsTicker: next })}
          />
          {!project.branding.useScriptAsTicker && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Custom Ticker Line</label>
              <input
                type="text"
                value={project.branding.customTicker}
                onChange={(e) => onUpdateBranding({ customTicker: e.target.value })}
                placeholder="Enter scrolling bottom news ticker text..."
                className="w-full rounded-md border border-slate-700/80 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Top Scroll Label</label>
              <input
                type="text"
                value={project.branding.topTickerPrefix}
                onChange={(e) => onUpdateBranding({ topTickerPrefix: e.target.value })}
                placeholder="Optional (none)"
                className="w-full rounded-md border border-slate-700/80 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Top Scroll Text</label>
              <input
                type="text"
                value={project.branding.topTickerText}
                onChange={(e) => onUpdateBranding({ topTickerText: e.target.value })}
                placeholder="Auto from script"
                className="w-full rounded-md border border-slate-700/80 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#E11D48] focus:outline-none"
              />
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (activeTab === 'styles') {
    const modeOptions: { id: AnimationMode; label: string; desc: string }[] = [
      { id: 'auto-mix', label: 'All 8 Broadcast FX', desc: 'Rotates Left, Right, Top, Bottom, Zoom, Sweep, Split & Type' },
      { id: 'four-way', label: '4-Way News Cycle', desc: 'Strictly rotates Top ↓, Right ←, Bottom ↑, Left →' },
    ];

    return (
      <div className="space-y-6">
        {/* 56 Video Backgrounds with Auto-Rotate */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-200">
                Video Backgrounds ({THEME_LIST.length})
              </h2>
              <p className="text-[11px] text-slate-400">
                {project.backgroundMode === 'rotate'
                  ? 'Har slide par naya background auto-change hoga'
                  : 'Ek hi selected background poori video par'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const pool =
                  bgFilter === 'all'
                    ? THEME_LIST
                    : THEME_LIST.filter((t) => t.category === bgFilter);
                const pick = pool[Math.floor(Math.random() * pool.length)] ?? THEME_LIST[0];
                onUpdateProject({
                  themeId: pick.id,
                  backgroundSeed: (project.backgroundSeed || 0) + 1 + Math.floor(Math.random() * 19),
                });
              }}
              className="flex items-center gap-1 rounded-md border border-slate-700 bg-[#151B27] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-[#E11D48] hover:text-white transition-colors shrink-0"
              title="Shuffle background order"
            >
              <Shuffle className="h-3 w-3" />
              Shuffle
            </button>
          </div>

          {/* Mode Toggle: Auto-Rotate vs Single */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#151B27] p-1">
            <button
              type="button"
              onClick={() => onUpdateProject({ backgroundMode: 'rotate' })}
              className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                project.backgroundMode === 'rotate'
                  ? 'bg-[#E11D48] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Auto-Rotate (All)
            </button>
            <button
              type="button"
              onClick={() => onUpdateProject({ backgroundMode: 'single' })}
              className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                project.backgroundMode === 'single'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Single Background
            </button>
          </div>

          {/* Category Filter + Auto-Rotate Pool */}
          <div className="flex flex-wrap gap-1">
            {BACKGROUND_CATEGORIES.map((cat) => {
              const selected = bgFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setBgFilter(cat.id);
                    if (project.backgroundMode === 'rotate') {
                      onUpdateProject({ backgroundCategory: cat.id });
                    }
                  }}
                  className={`rounded px-2 py-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-slate-200 text-slate-900 font-semibold'
                      : 'bg-[#151B27] text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {project.backgroundMode === 'rotate' && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#0B0E14] px-2.5 py-1.5 text-[11px]">
              <span className="text-slate-400">Rotate Pool:</span>
              <select
                value={project.backgroundCategory}
                onChange={(e) =>
                  onUpdateProject({
                    backgroundCategory: e.target.value as 'all' | BackgroundCategory,
                  })
                }
                className="bg-transparent text-slate-200 font-medium focus:outline-none"
              >
                {BACKGROUND_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#0B0E14] text-slate-100">
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Scrollable 2-column Swatch Grid of all 56 Backgrounds */}
          <div className="studio-scroll grid max-h-[340px] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
            {THEME_LIST.filter((t) => bgFilter === 'all' || t.category === bgFilter).map((theme) => {
              const active = project.themeId === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() =>
                    onUpdateProject({
                      themeId: theme.id as ThemeId,
                      backgroundMode: 'single',
                    })
                  }
                  className={`group overflow-hidden rounded-md border text-left transition-colors ${
                    active
                      ? 'border-[#E11D48] ring-1 ring-[#E11D48]/60 bg-[#E11D48]/10'
                      : 'border-slate-800 bg-[#151B27] hover:border-slate-600'
                  }`}
                >
                  <div
                    className="relative h-11 w-full overflow-hidden"
                    style={{
                      background: `radial-gradient(circle at 22% 28%, ${theme.bgAccentGlow}, transparent 62%), linear-gradient(135deg, ${theme.bgPrimary}, ${theme.bgSecondary})`,
                    }}
                  >
                    <div
                      className="absolute bottom-0 left-0 right-0 h-1.5"
                      style={{ backgroundColor: theme.accent }}
                    />
                    <span
                      className="absolute top-1 right-1 h-2 w-2 rounded-full border border-white/25"
                      style={{ backgroundColor: theme.accentSecondary }}
                    />
                  </div>
                  <div className="px-2 py-1.5">
                    <div className="truncate text-[11px] font-semibold text-slate-100">
                      {theme.name}
                    </div>
                    <div className="truncate text-[9px] text-slate-400">
                      {theme.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Animation Direction Mode */}
        <section className="space-y-2.5 border-t border-slate-800/80 pt-5">
          <h2 className="text-xs font-semibold text-slate-300">Text Entrance Directions</h2>
          <div className="space-y-1.5">
            {modeOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateProject({ animationMode: opt.id, customSlides: null })}
                className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                  project.animationMode === opt.id
                    ? 'border-[#E11D48] bg-[#E11D48]/10'
                    : 'border-slate-800 bg-[#151B27] hover:border-slate-600'
                }`}
              >
                <div className="text-xs font-semibold text-slate-100">{opt.label}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>

          <div className="pt-1">
            <div className="text-[11px] text-slate-400 mb-1.5">Or lock all slides to one style</div>
            <div className="grid grid-cols-2 gap-1.5">
              {DIRECTION_LIST.map((dir) => (
                <button
                  key={dir.id}
                  type="button"
                  onClick={() =>
                    onUpdateProject({ animationMode: dir.id, customSlides: null })
                  }
                  className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                    project.animationMode === dir.id
                      ? 'border-[#E11D48] bg-[#E11D48]/15 text-white font-semibold'
                      : 'border-slate-800 bg-[#151B27] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span className="font-mono text-sm leading-none">{dir.arrow}</span>
                  <span className="truncate">{dir.shortLabel}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Typography & Speed Sliders */}
        <section className="space-y-4 border-t border-slate-800/80 pt-5">
          <h2 className="text-xs font-semibold text-slate-300">Sizing & Timing</h2>
          <div>
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Headline & Body Scale</span>
              <span className="font-mono tabular-nums">{Math.round(project.fx.fontScale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.3}
              step={0.05}
              value={project.fx.fontScale}
              onChange={(e) => onUpdateFx({ fontScale: Number(e.target.value) })}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Entrance Animation Speed</span>
              <span className="font-mono tabular-nums">{project.fx.transitionSpeed.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              min={0.35}
              max={1.5}
              step={0.05}
              value={project.fx.transitionSpeed}
              onChange={(e) => onUpdateFx({ transitionSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Bottom Ticker Speed</span>
              <span className="font-mono tabular-nums">{project.fx.tickerSpeed} px/s</span>
            </div>
            <input
              type="range"
              min={60}
              max={240}
              step={10}
              value={project.fx.tickerSpeed}
              onChange={(e) => onUpdateFx({ tickerSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Top Scroll Text Size</span>
              <span className="font-mono tabular-nums">{Math.round((project.fx.topTickerScale ?? 1.25) * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.9}
              max={1.65}
              step={0.05}
              value={project.fx.topTickerScale ?? 1.25}
              onChange={(e) => onUpdateFx({ topTickerScale: Number(e.target.value) })}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Panel Shadow Depth</span>
              <span className="font-mono tabular-nums">{Math.round(project.fx.textShadowGlow * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={project.fx.textShadowGlow}
              onChange={(e) => onUpdateFx({ textShadowGlow: Number(e.target.value) })}
              className="w-full"
            />
          </div>
        </section>
      </div>
    );
  }

  if (activeTab === 'fx') {
    return (
      <div className="space-y-6">
        <section>
          <h2 className="text-xs font-semibold text-slate-300 mb-1.5">Motion & Visual FX</h2>
          <div>
            <ToggleRow
              label="Breaking Impact Flash"
              hint="Subtle light burst when a headline arrives"
              checked={project.fx.flashImpact}
              onChange={(next) => onUpdateFx({ flashImpact: next })}
            />
            <ToggleRow
              label="Kinetic Light Sweep"
              hint="Glossy sheen passes across cards on entrance"
              checked={project.fx.lightSweep}
              onChange={(next) => onUpdateFx({ lightSweep: next })}
            />
            <ToggleRow
              label="Newsroom Grid & Globe"
              hint="Animated broadcast meridian lines behind text"
              checked={project.fx.gridMotion}
              onChange={(next) => onUpdateFx({ gridMotion: next })}
            />
            <ToggleRow
              label="Drifting Studio Particles"
              checked={project.fx.particles}
              onChange={(next) => onUpdateFx({ particles: next })}
            />
            <ToggleRow
              label="Background Camera Drift"
              checked={project.fx.cameraDrift}
              onChange={(next) => onUpdateFx({ cameraDrift: next })}
            />
            <ToggleRow
              label="Broadcast Scanlines"
              checked={project.fx.scanlines}
              onChange={(next) => onUpdateFx({ scanlines: next })}
            />
            <ToggleRow
              label="Studio Vignette"
              checked={project.fx.vignette}
              onChange={(next) => onUpdateFx({ vignette: next })}
            />
            <ToggleRow
              label="Audio-Reactive Equalizer & Pulse"
              hint="Broadcast bars and glow react live to your uploaded audio"
              checked={project.fx.audioReactive}
              onChange={(next) => onUpdateFx({ audioReactive: next })}
            />
          </div>
        </section>

        <section className="border-t border-slate-800/80 pt-5">
          <h2 className="text-xs font-semibold text-slate-300 mb-1.5">Broadcast Overlays</h2>
          <div>
            <ToggleRow
              label="Top Channel Bug & Live Tag"
              checked={project.fx.showTopBug}
              onChange={(next) => onUpdateFx({ showTopBug: next })}
            />
            <ToggleRow
              label="Studio Timecode Clock"
              checked={project.fx.showClock}
              onChange={(next) => onUpdateFx({ showClock: next })}
            />
            <ToggleRow
              label="Top Big Scrolling Text"
              hint="Large bold scrolling headline strip across the top"
              checked={project.fx.showTopTicker}
              onChange={(next) => onUpdateFx({ showTopTicker: next })}
            />
            <ToggleRow
              label="Bottom Scrolling Ticker"
              checked={project.fx.showTicker}
              onChange={(next) => onUpdateFx({ showTicker: next })}
            />
            <ToggleRow
              label="Video Progress Bar"
              checked={project.fx.showProgressBar}
              onChange={(next) => onUpdateFx({ showProgressBar: next })}
            />
          </div>
        </section>

        <section className="space-y-3 border-t border-slate-800/80 pt-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-300">Sound FX Synthesizer</h2>
            <span className="text-[11px] text-slate-500">Built-in Web Audio</span>
          </div>

          <ToggleRow
            label="Enable Audio & Export Soundtrack"
            checked={project.audio.enabled}
            onChange={(next) => onUpdateAudio({ enabled: next })}
          />
          <ToggleRow
            label="Transition Whoosh SFX"
            hint="Plays when slides slide from left, right, top or bottom"
            checked={project.audio.whooshSfx}
            onChange={(next) => onUpdateAudio({ whooshSfx: next })}
          />
          <ToggleRow
            label="Breaking Impact Chime"
            checked={project.audio.impactSfx}
            onChange={(next) => onUpdateAudio({ impactSfx: next })}
          />
          <ToggleRow
            label="Newsroom Ambient Bed"
            hint="Subtle low pulsing broadcast underscore"
            checked={project.audio.ambientBed}
            onChange={(next) => onUpdateAudio({ ambientBed: next })}
          />
          <ToggleRow
            label="Typewriter Key Ticks"
            checked={project.audio.typewriterTick}
            onChange={(next) => onUpdateAudio({ typewriterTick: next })}
          />

          <div className="space-y-3 pt-2">
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>Master Volume</span>
                <span className="font-mono tabular-nums">{Math.round(project.audio.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={project.audio.masterVolume}
                onChange={(e) => onUpdateAudio({ masterVolume: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>Ambient Bed Level</span>
                <span className="font-mono tabular-nums">{Math.round(project.audio.bedVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={project.audio.bedVolume}
                onChange={(e) => onUpdateAudio({ bedVolume: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onTestSfx('whoosh')}
              className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#151B27] py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Test Whoosh
            </button>
            <button
              type="button"
              onClick={() => onTestSfx('impact')}
              className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#151B27] py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Test Impact
            </button>
          </div>
        </section>
      </div>
    );
  }

  // Slides Tab — fine-grained per-slide Text / Image / Mixed editing
  return (
    <div className="space-y-4">
      <input
        ref={multiImageInputRef}
        type="file"
        multiple
        accept="image/*"
        onChange={handleMultiImageChange}
        className="hidden"
      />
      <input
        ref={singleImageInputRef}
        type="file"
        accept="image/*"
        onChange={handleSingleImageChange}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold text-slate-200">
            Slides ({slides.length})
          </h2>
          <p className="text-[11px] text-slate-400">
            Total {formatTimecode(totalDuration)}
            {project.customSlides ? ' · Custom edited' : ' · Synced with script'}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {project.customSlides && (
            <button
              type="button"
              onClick={onResetSlidesToScript}
              title="Reset slides from script text"
              className="flex items-center gap-1 rounded-md border border-slate-700 bg-[#151B27] px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Sync
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenImageSearch(null)}
            className="flex items-center gap-1 rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2 py-1 text-[11px] font-semibold text-[#FDE68A] hover:bg-[#F59E0B]/25 transition-colors whitespace-nowrap"
          >
            <Search className="h-3 w-3" />
            Search
          </button>
          <button
            type="button"
            onClick={() => multiImageInputRef.current?.click()}
            className="flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap"
          >
            <ImagePlus className="h-3 w-3" />
            Image
          </button>
          <button
            type="button"
            onClick={onAddSlide}
            className="flex items-center gap-1 rounded-md bg-[#E11D48] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#BE123C] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3 w-3" />
            Text
          </button>
        </div>
      </div>

      <p className="text-[11px] text-slate-400 leading-snug">
        Har slide par khud chunein: <span className="text-slate-200">Text Only</span>, <span className="text-slate-200">Image + Text</span>, ya <span className="text-slate-200">Image Only</span>. Cricket/news photos ke liye <span className="text-[#FDE68A]">Search</span> dabayein.
      </p>

      <button
        type="button"
        disabled={autoImaging || slides.length < 2}
        onClick={onAutoMatchImages}
        className="flex w-full items-center justify-center gap-2 rounded-md border border-sky-500/45 bg-sky-600/20 px-3 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-600/30 disabled:opacity-60 transition-colors"
      >
        {autoImaging ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-sky-300" />
            <span className="truncate">{autoImageStatus || 'Auto photos laga raha hoon…'}</span>
          </>
        ) : (
          <>
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-300" />
            <span>Auto 1 Text + 1 Photo Lagayein</span>
          </>
        )}
      </button>
      {autoImageStatus && !autoImaging && (
        <p className="text-[11px] text-emerald-300 leading-snug">{autoImageStatus}</p>
      )}
      {autoImageError && !autoImaging && (
        <p className="text-[11px] text-rose-300 leading-snug">{autoImageError}</p>
      )}

      {slides.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-700 p-6 text-center space-y-3">
          <p className="text-xs text-slate-400">
            No slides yet. Paste text in the Editor tab or search/add an image or text slide.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onOpenImageSearch(null)}
              className="rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-3 py-1.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#F59E0B]/25"
            >
              Search Photos
            </button>
            <button
              type="button"
              onClick={() => multiImageInputRef.current?.click()}
              className="rounded-md border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              Add Image Slide
            </button>
            <button
              type="button"
              onClick={onAddSlide}
              className="rounded-md bg-[#E11D48] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#BE123C]"
            >
              Add Text Slide
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {slides.map((slide, idx) => {
            const isActive = idx === activeSlideIndex;
            const imgEntry = slide.imageId ? slideImages[slide.imageId] : undefined;
            const mode: SlideMediaMode = slide.mediaMode ?? (imgEntry ? 'both' : 'text');
            const fit: SlideImageFit = slide.imageFit ?? 'cover';
            const kenBurns = slide.imageKenBurns !== false;

            return (
              <div
                key={slide.id}
                className={`rounded-md border p-3 space-y-2.5 transition-colors ${
                  isActive
                    ? 'border-[#E11D48]/80 bg-[#171E2E]'
                    : 'border-slate-800 bg-[#131823]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onJumpToSlide(idx)}
                    className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-300 hover:text-white tabular-nums"
                  >
                    <span>#{String(idx + 1).padStart(2, '0')} · {Math.round(slide.duration)}s</span>
                    {imgEntry && (
                      <span className="text-[10px] font-sans text-sky-300">
                        · {mode === 'image' ? 'Image' : mode === 'both' ? 'Mixed' : 'Text'}
                      </span>
                    )}
                  </button>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveSlide(idx, -1)}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === slides.length - 1}
                      onClick={() => onMoveSlide(idx, 1)}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateSlide(idx)}
                      className="p-1 text-slate-400 hover:text-white"
                      title="Duplicate slide"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSlide(idx)}
                      className="p-1 text-slate-400 hover:text-rose-400"
                      title="Delete slide"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Slide Media Mode Switch */}
                <div className="grid grid-cols-3 gap-1 rounded-md bg-[#0B0E14] p-0.5">
                  {(
                    [
                      { id: 'text', label: 'Text Only' },
                      { id: 'both', label: 'Img + Text' },
                      { id: 'image', label: 'Image Only' },
                    ] as { id: SlideMediaMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSlide(idx, { mediaMode: opt.id })}
                      className={`rounded py-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
                        mode === opt.id
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Slide Image Picker & Controls */}
                {(mode === 'image' || mode === 'both' || imgEntry) && (
                  <div className="space-y-2 rounded border border-slate-800/80 bg-[#0B0E14]/70 p-2">
                    {imgEntry ? (
                      <div className="flex items-center gap-2.5">
                        <img
                          src={imgEntry.url}
                          alt={imgEntry.name}
                          className="h-11 w-16 shrink-0 rounded object-cover border border-slate-700"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-[11px] font-medium text-slate-200 truncate">
                            {imgEntry.name}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setUploadTargetIdx(idx);
                                singleImageInputRef.current?.click();
                              }}
                              className="text-[10px] text-sky-300 hover:text-sky-200"
                            >
                              Replace
                            </button>
                            <span className="text-slate-600 text-[10px]">·</span>
                            <button
                              type="button"
                              onClick={() => onUpdateSlide(idx, { imageFit: fit === 'cover' ? 'contain' : 'cover' })}
                              className="text-[10px] text-slate-300 hover:text-white"
                            >
                              {fit === 'cover' ? 'Fill' : 'Fit Whole'}
                            </button>
                            <span className="text-slate-600 text-[10px]">·</span>
                            <button
                              type="button"
                              onClick={() => onUpdateSlide(idx, { imageKenBurns: !kenBurns })}
                              className={`text-[10px] ${kenBurns ? 'text-[#F59E0B]' : 'text-slate-400 hover:text-slate-200'}`}
                            >
                              {kenBurns ? 'Zoom On' : 'Static'}
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveSlideImage(idx)}
                          title="Remove photo"
                          className="p-1 text-slate-400 hover:text-rose-400 shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setUploadTargetIdx(idx);
                            singleImageInputRef.current?.click();
                          }}
                          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-slate-700 py-2 text-[11px] font-medium text-sky-300 hover:border-sky-500/60 hover:bg-sky-500/10 transition-colors"
                        >
                          <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">Upload Photo</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenImageSearch(idx)}
                          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-[#F59E0B]/40 py-2 text-[11px] font-medium text-[#FDE68A] hover:border-[#F59E0B] hover:bg-[#F59E0B]/10 transition-colors"
                        >
                          <Search className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">Search Online</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {mode !== 'image' && (
                  <>
                    <input
                      type="text"
                      value={slide.headline}
                      onChange={(e) => onUpdateSlide(idx, { headline: e.target.value })}
                      placeholder="Headline"
                      className="w-full rounded border border-slate-700/80 bg-[#0B0E14] px-2 py-1 text-xs font-medium text-white focus:border-[#E11D48] focus:outline-none"
                    />

                    <textarea
                      value={slide.body}
                      onChange={(e) => onUpdateSlide(idx, { body: e.target.value })}
                      placeholder="Optional details / subtext"
                      rows={2}
                      className="w-full resize-none rounded border border-slate-700/80 bg-[#0B0E14] px-2 py-1 text-[11px] text-slate-300 focus:border-[#E11D48] focus:outline-none"
                    />
                  </>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  <select
                    value={slide.animation}
                    onChange={(e) =>
                      onUpdateSlide(idx, {
                        animation: e.target.value as AnimationDirection,
                      })
                    }
                    className="rounded border border-slate-700/80 bg-[#0B0E14] px-1.5 py-1 text-[11px] text-slate-200 focus:border-[#E11D48] focus:outline-none"
                  >
                    {DIRECTION_LIST.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.arrow} {d.shortLabel}
                      </option>
                    ))}
                  </select>

                  <select
                    value={slide.layout}
                    onChange={(e) =>
                      onUpdateSlide(idx, {
                        layout: e.target.value as SlideLayout,
                      })
                    }
                    className="rounded border border-slate-700/80 bg-[#0B0E14] px-1.5 py-1 text-[11px] text-slate-200 focus:border-[#E11D48] focus:outline-none"
                  >
                    {LAYOUT_OPTIONS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="number"
                    min={2}
                    max={120}
                    step={1}
                    value={Math.round(slide.duration)}
                    onChange={(e) =>
                      onUpdateSlide(idx, {
                        duration: Math.max(2, Math.min(120, Number(e.target.value) || 4)),
                      })
                    }
                    aria-label="Slide duration seconds"
                    className="rounded border border-slate-700/80 bg-[#0B0E14] px-1.5 py-1 font-mono text-[11px] text-slate-200 focus:border-[#E11D48] focus:outline-none"
                  />
                </div>

                {/* Optional Per-Slide Background Override */}
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 rounded-sm border border-white/15"
                    style={{
                      background: `linear-gradient(135deg, ${resolveSlideTheme(project, slide, idx).bgPrimary}, ${resolveSlideTheme(project, slide, idx).accent})`,
                    }}
                  />
                  <select
                    value={slide.themeId ?? ''}
                    onChange={(e) =>
                      onUpdateSlide(idx, {
                        themeId: e.target.value ? e.target.value : undefined,
                      })
                    }
                    aria-label="Slide background style"
                    className="w-full rounded border border-slate-700/80 bg-[#0B0E14] px-1.5 py-1 text-[11px] text-slate-300 focus:border-[#E11D48] focus:outline-none"
                  >
                    <option value="">
                      BG: Auto ({resolveSlideTheme(project, { themeId: undefined }, idx).name})
                    </option>
                    {THEME_LIST.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.category})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
