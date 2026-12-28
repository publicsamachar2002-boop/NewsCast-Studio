import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  ImagePlus,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import {
  CRICKET_QUICK_SEARCHES,
  ImageSearchItem,
  fetchProxiedImageFile,
  getProxiedImageUrl,
  hasNativeImageSearch,
  saveImageFileToAndroidGallery,
  searchOnlineImages,
} from '../engine/imageSearch';
import { triggerBlobDownload } from '../engine/exporter';

interface ImageSearchModalProps {
  open: boolean;
  targetSlideIndex: number | null;
  totalSlides: number;
  onAddImageFileAsSlide: (file: File, label?: string) => Promise<void>;
  onAttachImageFileToSlide: (slideIndex: number, file: File) => Promise<void>;
  onClose: () => void;
}

const ThumbCard: React.FC<{
  item: ImageSearchItem;
  selected: boolean;
  onSelect: () => void;
}> = ({ item, selected, onSelect }) => {
  const [src, setSrc] = useState(item.thumbnailUrl || item.imageUrl);
  const [triedProxy, setTriedProxy] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleError = () => {
    if (!triedProxy) {
      setTriedProxy(true);
      const fallback = hasNativeImageSearch()
        ? item.imageUrl
        : getProxiedImageUrl(item.imageUrl);
      if (fallback && fallback !== src) {
        setSrc(fallback);
        return;
      }
    }
    setFailed(true);
  };

  if (failed) return null;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative overflow-hidden rounded-lg border bg-[#0B0E14] text-left transition-all ${
        selected
          ? 'border-[#E11D48] ring-2 ring-[#E11D48]/40'
          : 'border-slate-800 hover:border-slate-500'
      }`}
    >
      <div className="aspect-[16/10] w-full overflow-hidden bg-slate-900">
        <img
          src={src}
          alt={item.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={handleError}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
      </div>
      <div className="flex items-center justify-between gap-1.5 px-2 py-1.5">
        <span className="truncate text-[10px] text-slate-300 font-medium">
          {item.domain}
        </span>
        {item.width > 0 && item.height > 0 && (
          <span className="shrink-0 font-mono text-[9px] text-slate-500 tabular-nums">
            {item.width}×{item.height}
          </span>
        )}
      </div>
    </button>
  );
};

export const ImageSearchModal: React.FC<ImageSearchModalProps> = ({
  open,
  targetSlideIndex,
  totalSlides,
  onAddImageFileAsSlide,
  onAttachImageFileToSlide,
  onClose,
}) => {
  const [query, setQuery] = useState('Virat Kohli cricket');
  const [activeQuery, setActiveQuery] = useState('');
  const [results, setResults] = useState<ImageSearchItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [selected, setSelected] = useState<ImageSearchItem | null>(null);
  const [busyAction, setBusyAction] = useState<'add' | 'attach' | 'download' | null>(null);
  const [notice, setNotice] = useState('');
  const [previewSrc, setPreviewSrc] = useState('');
  const didAutoSearchRef = useRef(false);

  const runSearch = useCallback(async (searchText: string, pageNum = 1, append = false) => {
    const cleaned = searchText.trim();
    if (cleaned.length < 2) {
      setErrorMsg('Search box mein kuch likhein (e.g. Virat Kohli, IPL, Cricket).');
      return;
    }
    setErrorMsg('');
    setNotice('');
    if (append) setLoadingMore(true);
    else {
      setLoading(true);
      setSelected(null);
    }

    try {
      const data = await searchOnlineImages(cleaned, pageNum);
      setActiveQuery(cleaned);
      setPage(pageNum);
      setHasMore(data.hasMore);
      if (append) {
        setResults((prev) => {
          const seen = new Set(prev.map((p) => p.imageUrl));
          const merged = [...prev];
          for (const item of data.results) {
            if (!seen.has(item.imageUrl)) {
              seen.add(item.imageUrl);
              merged.push(item);
            }
          }
          return merged;
        });
      } else {
        setResults(data.results);
      }
      if (!append && data.results.length === 0) {
        setErrorMsg('Is search ke liye koi photo nahi mili. Doosra naam try karein.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image search failed.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    if (open && !didAutoSearchRef.current) {
      didAutoSearchRef.current = true;
      void runSearch('Virat Kohli cricket', 1, false);
    }
  }, [open, runSearch]);

  useEffect(() => {
    if (selected) {
      setPreviewSrc(getProxiedImageUrl(selected.imageUrl));
      setNotice('');
      setErrorMsg('');
    }
  }, [selected]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query, 1, false);
  };

  const handleChipClick = (chip: string) => {
    setQuery(chip);
    void runSearch(chip, 1, false);
  };

  const handleUseAction = async (kind: 'add' | 'attach' | 'download') => {
    if (!selected || busyAction) return;
    setErrorMsg('');
    setNotice('');
    setBusyAction(kind);
    try {
      const file = await fetchProxiedImageFile(selected);
      if (kind === 'download') {
        const galleryPath = await saveImageFileToAndroidGallery(file);
        if (galleryPath) {
          setNotice(`Saved: ${galleryPath}`);
        } else {
          const url = URL.createObjectURL(file);
          triggerBlobDownload(url, file.name);
          window.setTimeout(() => URL.revokeObjectURL(url), 10000);
          setNotice(`Photo downloaded: ${file.name}`);
        }
      } else if (kind === 'attach' && targetSlideIndex !== null) {
        await onAttachImageFileToSlide(targetSlideIndex, file);
        setNotice(`Slide #${targetSlideIndex + 1} par photo lag gayi!`);
        window.setTimeout(() => onClose(), 450);
      } else {
        await onAddImageFileAsSlide(file, selected.title);
        setNotice('Photo nayi slide ke roop mein video mein add ho gayi!');
        window.setTimeout(() => onClose(), 450);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Yeh photo download nahi ho saki — koi doosri photo chunein.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const attachLabel =
    targetSlideIndex !== null && targetSlideIndex < totalSlides
      ? `Slide #${targetSlideIndex + 1} par lagayein`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-search-title"
    >
      <div className="flex h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-700/80 bg-[#121722] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-3.5 sm:px-5 py-3">
          <div>
            <h2 id="image-search-title" className="text-sm sm:text-base font-bold text-white">
              Online Image Search
            </h2>
            <p className="text-[11px] text-slate-400">
              Cricket &amp; news photos search karein, download karein ya seedha slide mein lagayein
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image search"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search bar + quick cricket chips */}
        <div className="shrink-0 space-y-2.5 border-b border-slate-800 bg-[#0F131C] px-3.5 sm:px-5 py-3">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search e.g. Virat Kohli, IPL, Cricket match…"
                className="w-full rounded-md border border-slate-700 bg-[#0B0E14] py-2 pl-9 pr-3 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-[#E11D48] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="shrink-0 rounded-md bg-[#E11D48] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#BE123C] disabled:opacity-60 transition-colors"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Search'}
            </button>
          </form>

          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CRICKET_QUICK_SEARCHES.map((chip) => {
              const isAct = activeQuery.toLowerCase() === chip.toLowerCase();
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleChipClick(chip)}
                  className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    isAct
                      ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FDE68A]'
                      : 'border-slate-700 bg-[#141A26] text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  {chip.replace(' cricket', '')}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected image action bar */}
        {selected && (
          <div className="shrink-0 border-b border-slate-800 bg-[#171E2E] px-3.5 sm:px-5 py-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <img
                  src={previewSrc}
                  alt={selected.title}
                  onError={() => setPreviewSrc(getProxiedImageUrl(selected.thumbnailUrl))}
                  className="h-14 w-20 sm:h-16 sm:w-24 rounded-md border border-slate-700 object-cover bg-black shrink-0"
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">
                    {selected.title}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-400">
                    <span className="truncate">{selected.domain}</span>
                    {selected.width > 0 && selected.height > 0 && (
                      <span className="font-mono shrink-0">
                        {selected.width}×{selected.height}
                      </span>
                    )}
                    <a
                      href={selected.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-sky-300 hover:underline shrink-0"
                    >
                      Source <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {attachLabel && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleUseAction('attach')}
                    className="flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60 transition-colors"
                  >
                    {busyAction === 'attach' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5" />
                    )}
                    {attachLabel}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleUseAction('add')}
                  className="flex items-center gap-1.5 rounded-md bg-[#E11D48] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#BE123C] disabled:opacity-60 transition-colors"
                >
                  {busyAction === 'add' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" />
                  )}
                  Add Slide
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleUseAction('download')}
                  className="flex items-center gap-1.5 rounded-md border border-slate-600 bg-[#0B0E14] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-60 transition-colors"
                >
                  {busyAction === 'download' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download
                </button>
              </div>
            </div>

            {notice && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{notice}</span>
              </div>
            )}
          </div>
        )}

        {/* Status / error banner */}
        {errorMsg && (
          <div className="shrink-0 border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Results Grid */}
        <div className="studio-scroll flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5">
          {loading ? (
            <div className="flex h-48 flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-[#E11D48]" />
              <span className="text-xs">Online photos search ho rahi hain…</span>
            </div>
          ) : results.length > 0 ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {results.map((item) => (
                  <ThumbCard
                    key={item.id}
                    item={item}
                    selected={selected?.id === item.id}
                    onSelect={() => setSelected(item)}
                  />
                ))}
              </div>

              {hasMore && (
                <div className="flex justify-center pt-1 pb-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void runSearch(activeQuery || query, page + 1, true)}
                    className="flex items-center gap-2 rounded-md border border-slate-700 bg-[#171E2E] px-5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-60 transition-colors"
                  >
                    {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Load More Photos
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-48 flex-col items-center justify-center text-center px-4">
              <Search className="h-8 w-8 text-slate-600 mb-2" />
              <p className="text-xs text-slate-400">
                Upar player ya topic ka naam likh kar Search dabayein — jaise <span className="text-slate-200">Virat Kohli</span>, <span className="text-slate-200">Rohit Sharma</span>, <span className="text-slate-200">IPL</span>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
