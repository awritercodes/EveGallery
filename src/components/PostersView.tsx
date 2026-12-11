import React, { useMemo, useState } from 'react';
import { Calendar, ImageIcon, MapPin, Monitor, Plus, Search, X } from 'lucide-react';
import { CampusEvent } from '../types/evegallery';
import { classifyFeeDisplay } from '../utils/eventUtils';
import { formatEventDateRange, isEventCompleted, ZonedNow } from '../utils/timezone';

interface PostersViewProps {
  events: CampusEvent[];
  zonedNow: ZonedNow;
  onSelectEvent: (event: CampusEvent) => void;
  onOpenUploadModal: () => void;
}

type PosterFilter = 'all' | 'upcoming' | 'completed' | 'free' | 'paid';

export const PostersView: React.FC<PostersViewProps> = ({
  events,
  zonedNow,
  onSelectEvent,
  onOpenUploadModal,
}) => {
  const [filter, setFilter] = useState<PosterFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...events]
      .sort((a, b) => {
        const aComp = isEventCompleted(a.date, a.endDate, zonedNow.dateStr);
        const bComp = isEventCompleted(b.date, b.endDate, zonedNow.dateStr);
        if (aComp !== bComp) return aComp ? 1 : -1;
        return aComp ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
      })
      .filter((evt) => {
        if (q) {
          const matches =
            evt.title.toLowerCase().includes(q) ||
            evt.organizingClub.toLowerCase().includes(q) ||
            evt.eventType.toLowerCase().includes(q);
          if (!matches) return false;
        }
        const completed = isEventCompleted(evt.date, evt.endDate, zonedNow.dateStr);
        const feeKind = classifyFeeDisplay(evt.fee).kind;
        if (filter === 'upcoming' && completed) return false;
        if (filter === 'completed' && !completed) return false;
        if (filter === 'free' && feeKind !== 'free') return false;
        if (filter === 'paid' && feeKind !== 'paid') return false;
        return true;
      });
  }, [events, filter, searchQuery, zonedNow.dateStr]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-20 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#262630] pb-6">
        <div>
          <h1 className="font-mona text-3xl sm:text-5xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            Posters
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-2xl">
            Visual poster wall showcasing every campus flyer and virtual announcement. Tap any
            poster for extracted deadlines, fees, calendar exports, and links.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenUploadModal}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Add Poster / Event</span>
        </button>
      </div>

      {/* Filter Pills + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter posters"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
        >
          {(
            [
              { id: 'all', label: 'All Posters' },
              { id: 'upcoming', label: 'Upcoming' },
              { id: 'completed', label: 'Completed' },
              { id: 'free', label: 'Free' },
              { id: 'paid', label: 'Paid (NRs)' },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                filter === chip.id
                  ? chip.id === 'free'
                    ? 'bg-[#10B981]/20 border-[#10B981] text-[#34D399]'
                    : chip.id === 'paid'
                      ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                      : 'bg-[#F43F5E] border-[#F43F5E] text-white'
                  : 'bg-[#131318] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-[#3F3F4E]'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search poster title or club..."
            aria-label="Search posters"
            className="w-full h-11 md:h-10 pl-10 pr-9 bg-[#131318] border border-[#262630] rounded-full text-xs sm:text-sm text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:border-[#F59E0B]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear poster search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#71717A] hover:text-[#F4F4F6]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Poster Grid */}
      {filteredEvents.length === 0 ? (
        <div className="bg-[#131318] border border-[#262630] rounded-2xl p-12 text-center space-y-3">
          <ImageIcon className="w-8 h-8 text-[#71717A] mx-auto" />
          <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            No Matching Posters
          </h2>
          <p className="text-xs text-[#A1A1AA]">
            Adjust your filter chips or search query, or upload a new campus poster.
          </p>
          {(filter !== 'all' || searchQuery !== '') && (
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setSearchQuery('');
              }}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#1E1E26] hover:bg-[#262630] text-xs font-semibold text-[#F4F4F6]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredEvents.map((evt) => {
            const isInPerson = evt.mode === 'In-Person';
            const completed = isEventCompleted(evt.date, evt.endDate, zonedNow.dateStr);
            const feeInfo = classifyFeeDisplay(evt.fee);
            const showImage = Boolean(evt.posterUrl) && !failedImages[evt.id];

            return (
              <article
                key={evt.id}
                onClick={() => onSelectEvent(evt)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectEvent(evt);
                  }
                }}
                className="group bg-[#131318] border border-[#262630] hover:border-[#3F3F4E] rounded-2xl overflow-hidden cursor-pointer flex flex-col transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
              >
                <div className="relative aspect-[3/4] bg-[#0E0E13] overflow-hidden">
                  {showImage ? (
                    <img
                      src={evt.posterUrl}
                      alt={`${evt.title} poster`}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [evt.id]: true }))
                      }
                      className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                        completed ? 'opacity-75' : ''
                      }`}
                    />
                  ) : (
                    <div
                      className={`w-full h-full p-6 flex flex-col justify-between bg-gradient-to-br ${
                        isInPerson
                          ? 'from-[#23190D] via-[#141218] to-[#0A0A0C]'
                          : 'from-[#24111A] via-[#141218] to-[#0A0A0C]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#A1A1AA]">
                        <span>{evt.eventType}</span>
                        <span>{evt.mode}</span>
                      </div>
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#F59E0B]">
                          {evt.organizingClub}
                        </div>
                        <h3 className="font-display text-xl font-bold text-[#F4F4F6] leading-snug">
                          {evt.title}
                        </h3>
                      </div>
                      <div className="text-xs text-[#A1A1AA] tabular-nums">
                        {formatEventDateRange(evt.date, evt.endDate)}
                      </div>
                    </div>
                  )}

                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent"
                  />

                  {/* Top Badges */}
                  <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border backdrop-blur-md ${
                        isInPerson
                          ? 'bg-[#0A0A0C]/80 text-[#FBBF24] border-[#F59E0B]/40'
                          : 'bg-[#0A0A0C]/80 text-[#FDA4AF] border-[#F43F5E]/40'
                      }`}
                    >
                      {isInPerson ? (
                        <MapPin className="w-3 h-3 shrink-0" />
                      ) : (
                        <Monitor className="w-3 h-3 shrink-0" />
                      )}
                      <span>{evt.mode}</span>
                    </span>

                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border backdrop-blur-md tabular-nums ${
                        feeInfo.kind === 'free'
                          ? 'bg-[#0A0A0C]/80 text-[#34D399] border-[#10B981]/40'
                          : feeInfo.kind === 'unspecified'
                            ? 'bg-[#0A0A0C]/80 text-[#A1A1AA] border-[#71717A]/40'
                            : 'bg-[#0A0A0C]/80 text-[#FBBF24] border-[#F59E0B]/40'
                      }`}
                    >
                      {feeInfo.label}
                    </span>
                  </div>

                  {/* Bottom Title Overlay */}
                  <div className="absolute bottom-0 inset-x-0 p-4 space-y-1">
                    <div className="flex items-center gap-2 text-[11px] text-[#E4E4E7] tabular-nums">
                      <Calendar className="w-3 h-3 text-[#F59E0B] shrink-0" />
                      <span>{formatEventDateRange(evt.date, evt.endDate)}</span>
                      {completed && (
                        <span className="ml-auto px-2 py-0.5 rounded-full bg-black/60 text-[#A1A1AA] border border-white/15">
                          Completed
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-lg font-bold text-white leading-snug line-clamp-2">
                      {evt.title}
                    </h2>
                  </div>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs border-t border-[#262630]/80">
                  <span className="text-[#A1A1AA] truncate font-medium">
                    {evt.organizingClub}
                  </span>
                  <span className="text-[#71717A] shrink-0">{evt.eventType}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
