import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Images,
  Moon,
  Pencil,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  CampusEvent,
  EVENT_TYPES,
  EventTracking,
  EventType,
  MemoryItem,
} from '../types/evegallery';
import { CampusStatsStrip } from './CampusStatsStrip';

interface MemoriesViewProps {
  memories: MemoryItem[];
  events?: CampusEvent[];
  trackingMap?: Record<string, EventTracking>;
  isAdmin: boolean;
  darkCards?: boolean;
  onDarkCardsChange?: (dark: boolean) => void;
  onAddMemoryClick?: () => void;
  onEditMemoryClick?: (memory: MemoryItem) => void;
  onDeleteMemoryClick?: (memoryId: string) => Promise<void>;
}

type CardTheme = 'dark' | 'paper';
type VisibilityFilter = 'all' | 'public' | 'private';

const CARD_THEME_STORAGE_KEY = 'evegallery_memories_card_theme';

export const MemoriesView: React.FC<MemoriesViewProps> = ({
  memories,
  events = [],
  trackingMap = {},
  isAdmin,
  darkCards,
  onDarkCardsChange,
  onAddMemoryClick,
  onEditMemoryClick,
  onDeleteMemoryClick,
}) => {
  const [selectedType, setSelectedType] = useState<'ALL' | EventType>('ALL');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('all');
  const [lightboxMemory, setLightboxMemory] = useState<MemoryItem | null>(null);
  const [lightboxPhotoIdx, setLightboxPhotoIdx] = useState(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [localCardTheme, setLocalCardTheme] = useState<CardTheme>(() => {
    try {
      const saved = localStorage.getItem(CARD_THEME_STORAGE_KEY);
      return saved === 'paper' ? 'paper' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const effectiveIsDarkCards =
    typeof darkCards === 'boolean' ? darkCards : localCardTheme === 'dark';

  const handleToggleCardTheme = () => {
    const nextDark = !effectiveIsDarkCards;
    if (onDarkCardsChange) {
      onDarkCardsChange(nextDark);
    }
    const next: CardTheme = nextDark ? 'dark' : 'paper';
    setLocalCardTheme(next);
    try {
      localStorage.setItem(CARD_THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const visibleMemories = useMemo(() => {
    return memories.filter((m) => {
      if (!isAdmin && m.visibility === 'private') return false;
      if (isAdmin) {
        if (visibilityFilter === 'public' && m.visibility !== 'public') return false;
        if (visibilityFilter === 'private' && m.visibility !== 'private') return false;
      }
      if (selectedType !== 'ALL' && m.eventType !== selectedType) return false;
      return true;
    });
  }, [memories, isAdmin, visibilityFilter, selectedType]);

  const counts = useMemo(() => {
    let pub = 0;
    let priv = 0;
    for (const m of memories) {
      if (m.visibility === 'private') priv++;
      else pub++;
    }
    return { all: memories.length, pub, priv };
  }, [memories]);

  const isDarkCards = effectiveIsDarkCards;

  const openLightbox = (mem: MemoryItem) => {
    setLightboxMemory(mem);
    setLightboxPhotoIdx(0);
  };

  useEffect(() => {
    if (!lightboxMemory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxMemory(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxMemory]);

  const getMemoryPhotos = (mem: MemoryItem): string[] => {
    if (mem.imageUrls && mem.imageUrls.length > 0) return mem.imageUrls;
    return mem.imageUrl ? [mem.imageUrl] : [];
  };

  const lightboxPhotos = lightboxMemory ? getMemoryPhotos(lightboxMemory) : [];
  const activeLightboxUrl =
    lightboxPhotos[lightboxPhotoIdx] || lightboxMemory?.imageUrl || '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-20 space-y-7">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#262630] pb-6">
        <div>
          <h1 className="font-mona text-3xl sm:text-5xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            Hall of Memories
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-2xl">
            Personal campus journal and curated photography archive capturing hackathons, robotics
            trials, workshops, and cultural milestones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Dark Mode Cards: ON / OFF Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={isDarkCards}
            onClick={handleToggleCardTheme}
            className="inline-flex items-center gap-2.5 px-4 py-2 bg-[#131318] border border-[#262630] hover:border-[#3F3F4E] rounded-full text-xs font-medium text-[#F4F4F6] transition-colors whitespace-nowrap"
          >
            {isDarkCards ? (
              <Moon className="w-3.5 h-3.5 text-[#F59E0B]" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-[#F43F5E]" />
            )}
            <span>Dark Mode Cards:</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                isDarkCards
                  ? 'bg-[#262630] text-[#F4F4F6]'
                  : 'bg-[#F7F5F0] text-[#18181B]'
              }`}
            >
              {isDarkCards ? 'ON' : 'OFF'}
            </span>
          </button>

          {isAdmin && onAddMemoryClick && (
            <button
              type="button"
              onClick={onAddMemoryClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add New Memory</span>
            </button>
          )}
        </div>
      </div>

      {/* Personal Campus Stats */}
      <CampusStatsStrip
        events={events}
        trackingMap={trackingMap}
        title="Personal Campus Stats"
      />

      {/* Filters Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Admin Visibility Filter Pills */}
        {isAdmin && (
          <div
            role="group"
            aria-label="Filter memories by visibility"
            className="inline-flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              onClick={() => setVisibilityFilter('all')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                visibilityFilter === 'all'
                  ? 'bg-[#F43F5E] border-[#F43F5E] text-white'
                  : 'bg-[#131318] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              Show All ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setVisibilityFilter('public')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                visibilityFilter === 'public'
                  ? 'bg-[#10B981]/20 border-[#10B981] text-[#34D399]'
                  : 'bg-[#131318] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Public Memories ({counts.pub})</span>
            </button>
            <button
              type="button"
              onClick={() => setVisibilityFilter('private')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                visibilityFilter === 'private'
                  ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                  : 'bg-[#131318] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Private Drafts ({counts.priv})</span>
            </button>
          </div>
        )}

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', ...EVENT_TYPES] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setSelectedType(type)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap ${
                selectedType === type
                  ? 'bg-[#262630] border-[#3F3F4E] text-[#F4F4F6]'
                  : 'bg-[#131318] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-[#3F3F4E]'
              }`}
            >
              {type === 'ALL' ? 'All Categories' : type}
            </button>
          ))}
        </div>
      </div>

      {/* Editorial Bento Photo Grid */}
      {visibleMemories.length === 0 ? (
        <div className="bg-[#131318] border border-[#262630] rounded-2xl p-12 text-center space-y-3">
          <Camera className="w-8 h-8 text-[#71717A] mx-auto" />
          <h2 className="font-mona text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            No Memories Match This Filter
          </h2>
          <p className="text-sm text-[#A1A1AA]">
            Try switching category or visibility filters, or log a new attended event.
          </p>
          {(selectedType !== 'ALL' || visibilityFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSelectedType('ALL');
                setVisibilityFilter('all');
              }}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#1E1E26] hover:bg-[#262630] text-xs font-semibold text-[#F4F4F6]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleMemories.map((mem, index) => {
            const isFeatured = index === 0 && visibleMemories.length >= 3;
            const imgFailed = Boolean(failedImages[mem.id]);
            const photos = getMemoryPhotos(mem);
            const coverPhoto = photos[0] || mem.imageUrl;

            return (
              <article
                key={mem.id}
                onClick={() => openLightbox(mem)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openLightbox(mem);
                  }
                }}
                className={`group relative rounded-2xl overflow-hidden cursor-pointer transition-all duration-200 flex flex-col border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                  isDarkCards
                    ? 'bg-[#131318] border-[#262630] hover:border-[#3F3F4E] text-[#F4F4F6]'
                    : 'bg-[#F7F5F0] border-[#E4DFD3] hover:border-[#C8C0AE] text-[#18181B]'
                } ${isFeatured ? 'md:col-span-2' : ''}`}
              >
                <div
                  className={`relative overflow-hidden ${
                    isDarkCards ? 'bg-[#0E0E13]' : 'bg-[#EAE5D9]'
                  } ${isFeatured ? 'aspect-[16/9]' : 'aspect-[4/3]'}`}
                >
                  {!imgFailed && coverPhoto ? (
                    <img
                      src={coverPhoto}
                      alt={mem.eventTitle}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [mem.id]: true }))
                      }
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-[#1C1620] to-[#0E0E13] text-center">
                      <Camera className="w-8 h-8 text-[#F59E0B]/60 mb-2" />
                      <span className="font-display text-lg font-bold text-[#F4F4F6]">
                        {mem.eventTitle}
                      </span>
                    </div>
                  )}

                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
                  />

                  {/* Top Badges: Multi-photo count + Admin Visibility Pill */}
                  <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {isAdmin && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold backdrop-blur-md border ${
                            mem.visibility === 'private'
                              ? 'bg-[#0A0A0C]/80 text-[#FBBF24] border-[#F59E0B]/40'
                              : 'bg-[#0A0A0C]/80 text-[#34D399] border-[#10B981]/40'
                          }`}
                        >
                          {mem.visibility === 'private' ? (
                            <EyeOff className="w-3 h-3" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                          <span>{mem.visibility === 'private' ? 'Private Draft' : 'Public'}</span>
                        </span>
                      )}
                    </div>

                    {photos.length > 1 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/75 border border-white/15 text-[11px] font-medium text-white">
                        <Images className="w-3 h-3 text-[#F59E0B]" />
                        <span>{photos.length} Photos</span>
                      </span>
                    )}
                  </div>

                  <div className="absolute bottom-0 inset-x-0 p-5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#F4F4F6]/90 mb-1.5 tabular-nums">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F59E0B]/20 text-[#FCD34D] border border-[#F59E0B]/35 font-medium">
                        {mem.eventDate}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-black/50 text-[#F4F4F6] border border-white/15">
                        {mem.eventType}
                      </span>
                      {mem.highlightMetric && (
                        <span className="text-xs text-[#E4E4E7]">
                          {mem.highlightMetric}
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">
                      {mem.eventTitle}
                    </h2>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <p
                    className={`text-sm leading-relaxed ${
                      isDarkCards ? 'text-[#A1A1AA]' : 'text-[#27272A]'
                    }`}
                  >
                    {mem.caption}
                  </p>

                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 text-xs pt-3 border-t ${
                      isDarkCards
                        ? 'border-[#262630]/80 text-[#71717A]'
                        : 'border-[#E4DFD3] text-[#52525B]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span
                        className={
                          isDarkCards
                            ? 'font-medium text-[#A1A1AA]'
                            : 'font-medium text-[#18181B]'
                        }
                      >
                        {mem.organizingClub}
                      </span>
                      {mem.photographer && (
                        <span className="ml-2">· {mem.photographer}</span>
                      )}
                    </div>

                    {isAdmin && (
                      <div
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {onEditMemoryClick && !mem.isDemoSeed && (
                          <button
                            type="button"
                            onClick={() => onEditMemoryClick(mem)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
                              isDarkCards
                                ? 'bg-[#0A0A0C] border-[#262630] text-[#F4F4F6] hover:border-[#F59E0B]'
                                : 'bg-white border-[#D6D0C4] text-[#18181B] hover:border-[#F59E0B]'
                            }`}
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {onDeleteMemoryClick && !mem.isDemoSeed && (
                          confirmDeleteId === mem.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeleteMemoryClick(mem.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2.5 py-1 rounded-full bg-[#F43F5E] text-white text-[11px] font-semibold"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] text-[#71717A]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(mem.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
                                isDarkCards
                                  ? 'bg-[#0A0A0C] border-[#262630] text-[#FDA4AF] hover:border-[#F43F5E]'
                                  : 'bg-white border-[#D6D0C4] text-[#BE123C] hover:border-[#F43F5E]'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Fullscreen Multi-Photo Lightbox Modal */}
      {lightboxMemory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm"
          onClick={() => setLightboxMemory(null)}
          role="dialog"
          aria-modal="true"
          aria-label={lightboxMemory.eventTitle}
        >
          <div
            className={`relative w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl shadow-2xl border ${
              isDarkCards
                ? 'bg-[#131318] border-[#262630] text-[#F4F4F6]'
                : 'bg-[#F7F5F0] border-[#E4DFD3] text-[#18181B]'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxMemory(null)}
              aria-label="Close lightbox"
              className="absolute top-4 right-4 z-10 p-2 bg-black/75 hover:bg-black text-white rounded-full border border-[#262630] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative aspect-[16/10] bg-[#0A0A0C] overflow-hidden">
              <img
                src={activeLightboxUrl}
                alt={lightboxMemory.eventTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
              {lightboxPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() =>
                      setLightboxPhotoIdx(
                        (i) => (i - 1 + lightboxPhotos.length) % lightboxPhotos.length
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/70 hover:bg-black text-white border border-white/15"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() =>
                      setLightboxPhotoIdx((i) => (i + 1) % lightboxPhotos.length)
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/70 hover:bg-black text-white border border-white/15"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {lightboxPhotos.length > 1 && (
              <div className="flex items-center gap-2 px-6 pt-3 overflow-x-auto">
                {lightboxPhotos.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setLightboxPhotoIdx(idx)}
                    className={`w-16 h-12 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                      idx === lightboxPhotoIdx
                        ? 'border-[#F43F5E]'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={url}
                      alt={`Thumbnail ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            <div
              className={`p-6 space-y-2 border-t ${
                isDarkCards ? 'border-[#262630]' : 'border-[#E4DFD3]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="px-2.5 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/30 font-medium">
                  {lightboxMemory.eventDate}
                </span>
                <span className={isDarkCards ? 'text-[#A1A1AA]' : 'text-[#52525B]'}>
                  {lightboxMemory.organizingClub}
                </span>
                {lightboxMemory.highlightMetric && (
                  <>
                    <span aria-hidden="true" className="text-[#71717A]">
                      ·
                    </span>
                    <span className={isDarkCards ? 'text-[#F4F4F6]' : 'text-[#18181B]'}>
                      {lightboxMemory.highlightMetric}
                    </span>
                  </>
                )}
              </div>
              <h3
                className={`font-display text-2xl sm:text-3xl font-bold ${
                  isDarkCards ? 'text-[#F4F4F6]' : 'text-[#18181B]'
                }`}
              >
                {lightboxMemory.eventTitle}
              </h3>
              <p
                className={`text-sm leading-relaxed ${
                  isDarkCards ? 'text-[#A1A1AA]' : 'text-[#27272A]'
                }`}
              >
                {lightboxMemory.caption}
              </p>
              {lightboxMemory.photographer && (
                <p className="text-xs text-[#71717A] pt-1">
                  Archived by {lightboxMemory.photographer}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
