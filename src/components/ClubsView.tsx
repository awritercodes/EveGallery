import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Calendar,
  ChevronRight,
  MapPin,
  Monitor,
  Search,
  Shapes,
  X,
} from 'lucide-react';
import { CampusEvent, ClubLogoRecord } from '../types/evegallery';
import { classifyFeeDisplay } from '../utils/eventUtils';
import {
  findClubLogosForOrganizerName,
  resolveClubLogoSrc,
} from '../utils/svgLogoUtils';
import { formatEventDateRange, isEventCompleted, ZonedNow } from '../utils/timezone';

interface ClubsViewProps {
  events: CampusEvent[];
  clubLogos?: ClubLogoRecord[];
  zonedNow: ZonedNow;
  onSelectEvent: (event: CampusEvent) => void;
  onOpenLogoManager?: () => void;
}

interface ClubGroup {
  name: string;
  events: CampusEvent[];
  logos: ClubLogoRecord[];
  upcomingCount: number;
  completedCount: number;
  inPersonCount: number;
  onlineCount: number;
}

export const ClubsView: React.FC<ClubsViewProps> = ({
  events,
  clubLogos = [],
  zonedNow,
  onSelectEvent,
  onOpenLogoManager,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClubName, setSelectedClubName] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [clubEventFilter, setClubEventFilter] = useState<'all' | 'upcoming' | 'completed'>(
    'all'
  );
  const desktopPanelListRef = useRef<HTMLDivElement | null>(null);

  const clubGroups = useMemo<ClubGroup[]>(() => {
    const map = new Map<string, CampusEvent[]>();
    for (const evt of events) {
      const clubName = evt.organizingClub.trim() || 'Campus Organizer';
      const arr = map.get(clubName) ?? [];
      arr.push(evt);
      map.set(clubName, arr);
    }

    const groups: ClubGroup[] = [];
    map.forEach((clubEvents, name) => {
      let upcomingCount = 0;
      let completedCount = 0;
      let inPersonCount = 0;
      let onlineCount = 0;

      for (const e of clubEvents) {
        if (isEventCompleted(e.date, e.endDate, zonedNow.dateStr)) {
          completedCount++;
        } else {
          upcomingCount++;
        }
        if (e.mode === 'In-Person') inPersonCount++;
        else onlineCount++;
      }

      const sortedEvents = [...clubEvents].sort((a, b) => b.date.localeCompare(a.date));
      groups.push({
        name,
        events: sortedEvents,
        logos: findClubLogosForOrganizerName(name, clubLogos),
        upcomingCount,
        completedCount,
        inPersonCount,
        onlineCount,
      });
    });

    return groups.sort((a, b) => {
      if (b.upcomingCount !== a.upcomingCount) return b.upcomingCount - a.upcomingCount;
      if (b.events.length !== a.events.length) return b.events.length - a.events.length;
      return a.name.localeCompare(b.name);
    });
  }, [events, clubLogos, zonedNow.dateStr]);

  const filteredClubs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clubGroups;
    return clubGroups.filter(
      (club) =>
        club.name.toLowerCase().includes(q) ||
        club.events.some((e) => e.title.toLowerCase().includes(q))
    );
  }, [clubGroups, searchQuery]);

  const activeClub = useMemo(() => {
    if (filteredClubs.length === 0) return null;
    if (selectedClubName) {
      const found = filteredClubs.find((c) => c.name === selectedClubName);
      if (found) return found;
    }
    return filteredClubs[0];
  }, [filteredClubs, selectedClubName]);

  const activeClubEvents = useMemo(() => {
    if (!activeClub) return [];
    return activeClub.events.filter((evt) => {
      const comp = isEventCompleted(evt.date, evt.endDate, zonedNow.dateStr);
      if (clubEventFilter === 'upcoming' && comp) return false;
      if (clubEventFilter === 'completed' && !comp) return false;
      return true;
    });
  }, [activeClub, clubEventFilter, zonedNow.dateStr]);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSheetOpen]);

  const handleSelectClub = (clubName: string) => {
    setSelectedClubName(clubName);
    setClubEventFilter('all');
    if (desktopPanelListRef.current) {
      desktopPanelListRef.current.scrollTop = 0;
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(true);
    }
  };

  const renderClubLogosStrip = (logos: ClubLogoRecord[], sizeClass = 'w-10 h-10') => {
    if (!logos || logos.length === 0) {
      return (
        <div
          className={`${sizeClass} rounded-xl bg-[#0A0A0C] border border-[#262630] flex items-center justify-center shrink-0`}
        >
          <Building2 className="w-4 h-4 text-[#71717A]" />
        </div>
      );
    }

    return (
      <div className="flex items-center -space-x-2 shrink-0">
        {logos.slice(0, 2).map((logo) => {
          const src = resolveClubLogoSrc(logo);
          return (
            <div
              key={logo.id}
              title={`Recognized logo: ${logo.clubName}`}
              className={`${sizeClass} rounded-xl bg-[#0A0A0C] border border-[#262630] p-1 flex items-center justify-center overflow-hidden shadow-sm`}
            >
              {src ? (
                <img
                  src={src}
                  alt={logo.clubName}
                  className="w-full h-full object-contain"
                />
              ) : (
                <Building2 className="w-4 h-4 text-[#71717A]" />
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderClubEventCards = (club: ClubGroup) => {
    if (activeClubEvents.length === 0) {
      return (
        <div className="py-8 text-center space-y-2">
          <p className="text-xs text-[#A1A1AA]">
            No {clubEventFilter} events recorded for {club.name}.
          </p>
          {clubEventFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setClubEventFilter('all')}
              className="px-3.5 py-1.5 rounded-full bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] text-xs font-medium text-[#F4F4F6]"
            >
              Show All Events ({club.events.length})
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {activeClubEvents.map((evt) => {
          const isInPerson = evt.mode === 'In-Person';
          const feeInfo = classifyFeeDisplay(evt.fee);
          const completed = isEventCompleted(evt.date, evt.endDate, zonedNow.dateStr);
          return (
            <div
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
              className="p-4 bg-[#0A0A0C] border border-[#262630] hover:border-[#3F3F4E] rounded-2xl cursor-pointer transition-colors space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <div className="inline-flex items-center gap-1.5 text-[#FBBF24] font-medium">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>{formatEventDateRange(evt.date, evt.endDate)}</span>
                  <span className="text-[#71717A]">·</span>
                  <span className="text-[#A1A1AA]">{evt.time}</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                      completed
                        ? 'bg-[#71717A]/15 text-[#A1A1AA] border-[#71717A]/35'
                        : 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                    }`}
                  >
                    {completed ? 'Completed' : 'Upcoming'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      feeInfo.kind === 'free'
                        ? 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35'
                        : feeInfo.kind === 'unspecified'
                          ? 'bg-[#71717A]/15 text-[#A1A1AA] border-[#71717A]/35'
                          : 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                    }`}
                  >
                    {feeInfo.label}
                  </span>
                </div>
              </div>

              <h3 className="font-display text-lg font-bold text-[#F4F4F6] leading-snug">
                {evt.title}
              </h3>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 truncate">
                    {isInPerson ? (
                      <MapPin className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                    ) : (
                      <Monitor className="w-3.5 h-3.5 text-[#F43F5E] shrink-0" />
                    )}
                    <span className="truncate">{evt.venue || evt.mode}</span>
                  </span>
                  <span className="text-[#71717A]">·</span>
                  <span className="shrink-0">{evt.eventType}</span>
                </div>

                {evt.registerUrl && !completed && (
                  <a
                    href={evt.registerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 min-h-[32px] px-3 py-1 rounded-full bg-[#F43F5E] hover:bg-[#E11D48] text-white font-semibold shrink-0"
                  >
                    <span>Register</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-20 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#262630] pb-6">
        <div>
          <h1 className="font-mona text-3xl sm:text-5xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            Clubs
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-2xl">
            Organizers directory automatically grouped from approved events, paired with registered
            club SVG logos for poster recognition.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
          {onOpenLogoManager && (
            <button
              type="button"
              onClick={onOpenLogoManager}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-[40px] px-4 py-2 rounded-full bg-[#131318] border border-[#262630] hover:border-[#F59E0B] text-xs font-semibold text-[#FBBF24] shrink-0 transition-colors"
            >
              <Shapes className="w-3.5 h-3.5" />
              <span>Club Logos ({clubLogos.length})</span>
            </button>
          )}

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search clubs or events..."
              aria-label="Search clubs"
              className="w-full h-11 md:h-10 pl-10 pr-9 bg-[#131318] border border-[#262630] rounded-full text-xs sm:text-sm text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:border-[#F59E0B]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear club search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#71717A] hover:text-[#F4F4F6]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {filteredClubs.length === 0 ? (
        <div className="bg-[#131318] border border-[#262630] rounded-2xl p-12 text-center space-y-3">
          <Building2 className="w-8 h-8 text-[#71717A] mx-auto" />
          <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            No Clubs Found
          </h2>
          <p className="text-xs text-[#A1A1AA]">
            No organizing club matches &ldquo;{searchQuery}&rdquo;.
          </p>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#1E1E26] hover:bg-[#262630] text-xs font-semibold text-[#F4F4F6]"
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Club Directory Cards */}
          <div className="lg:col-span-5 space-y-3">
            {filteredClubs.map((club) => {
              const isSelected = activeClub?.name === club.name;
              const nextEvent = club.events[0];
              return (
                <button
                  key={club.name}
                  type="button"
                  onClick={() => handleSelectClub(club.name)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'lg:bg-[#191620] lg:border-[#F59E0B]/70 lg:shadow-[0_0_24px_rgba(245,158,11,0.08)] bg-[#131318] border-[#262630] hover:border-[#F59E0B]/60'
                      : 'bg-[#131318] border-[#262630] hover:border-[#3F3F4E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {renderClubLogosStrip(club.logos, 'w-11 h-11')}

                    <div className="min-w-0 space-y-1.5">
                      <h2 className="font-display text-lg font-bold text-[#F4F4F6] truncate">
                        {club.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#0A0A0C] border border-[#262630] text-[#F4F4F6]">
                          {club.events.length} Hosted
                        </span>
                        {club.upcomingCount > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[#FBBF24] font-semibold">
                            {club.upcomingCount} Upcoming
                          </span>
                        )}
                        {club.completedCount > 0 && (
                          <span className="text-[#71717A]">{club.completedCount} Past</span>
                        )}
                      </div>
                      {nextEvent && (
                        <p className="lg:hidden text-[11px] text-[#71717A] truncate pt-0.5">
                          Latest: {nextEvent.title}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="lg:hidden text-[11px] font-medium text-[#FBBF24]">
                      View
                    </span>
                    <ChevronRight
                      className={`w-4 h-4 transition-colors ${
                        isSelected ? 'text-[#F59E0B]' : 'text-[#71717A]'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop Sticky Right Selected Club Events Panel (>= 1024px) */}
          {activeClub && (
            <section
              aria-label={`${activeClub.name} events`}
              className="hidden lg:flex lg:flex-col lg:col-span-7 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] bg-[#131318] border border-[#262630] rounded-2xl overflow-hidden"
            >
              <div className="p-6 pb-4 border-b border-[#262630] flex items-center justify-between gap-3 shrink-0 bg-[#131318]">
                <div className="flex items-center gap-3.5 min-w-0">
                  {renderClubLogosStrip(activeClub.logos, 'w-12 h-12')}
                  <div className="min-w-0">
                    <h2 className="font-mona text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6] truncate">
                      {activeClub.name}
                    </h2>
                    <p className="text-xs text-[#A1A1AA] mt-1 tabular-nums">
                      {activeClub.events.length} total events · {activeClub.inPersonCount}{' '}
                      In-Person · {activeClub.onlineCount} Online
                    </p>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label="Filter club events"
                  className="inline-flex items-center p-0.5 bg-[#0A0A0C] border border-[#262630] rounded-full shrink-0"
                >
                  {(['all', 'upcoming', 'completed'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setClubEventFilter(status)}
                      className={`px-3 py-1 text-xs font-medium rounded-full transition-colors capitalize ${
                        clubEventFilter === status
                          ? 'bg-[#262630] text-[#F4F4F6]'
                          : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              <div ref={desktopPanelListRef} className="p-6 overflow-y-auto flex-1">
                {renderClubEventCards(activeClub)}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Mobile / Tablet Slide-Up Sheet for Selected Club (< 1024px) */}
      {mobileSheetOpen && activeClub && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end"
          onClick={() => setMobileSheetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`${activeClub.name} events`}
        >
          <div
            className="w-full h-[90dvh] bg-[#131318] border-t border-[#262630] rounded-t-3xl flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2.5 pb-1 bg-[#0E0E12] shrink-0">
              <span className="w-10 h-1.5 rounded-full bg-[#3F3F4E]" />
            </div>

            <div className="px-4 py-3 border-b border-[#262630] bg-[#0E0E12] space-y-3 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {renderClubLogosStrip(activeClub.logos, 'w-11 h-11')}
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setMobileSheetOpen(false)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#F59E0B] mb-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>All Clubs</span>
                    </button>
                    <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6] leading-tight">
                      {activeClub.name}
                    </h2>
                    <p className="text-xs text-[#A1A1AA] mt-0.5 tabular-nums">
                      {activeClub.events.length} total · {activeClub.inPersonCount} In-Person ·{' '}
                      {activeClub.onlineCount} Online
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Close club events"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#A1A1AA] hover:text-white hover:bg-[#262630] shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div
                role="group"
                aria-label="Filter club events"
                className="inline-flex items-center p-0.5 bg-[#0A0A0C] border border-[#262630] rounded-full"
              >
                {(['all', 'upcoming', 'completed'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setClubEventFilter(status)}
                    className={`min-h-[34px] px-3.5 py-1 text-xs font-medium rounded-full transition-colors capitalize ${
                      clubEventFilter === status
                        ? 'bg-[#262630] text-[#F4F4F6]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 pb-8">
              {renderClubEventCards(activeClub)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
