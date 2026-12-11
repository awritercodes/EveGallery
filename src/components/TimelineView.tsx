import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Clock,
  Globe,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  CampusEvent,
  EVENT_TYPES,
  EventMode,
  EventTracking,
  EventType,
} from '../types/evegallery';
import { getDeadlineStatus } from '../utils/calendarExport';
import { filterCampusEvents } from '../utils/eventUtils';
import {
  isEventCompleted,
  TIMEZONE_OPTIONS,
  ZonedNow,
} from '../utils/timezone';
import { EveGalleryEmblem } from './EveGalleryLogo';
import { EventCard } from './EventCard';

interface TimelineViewProps {
  events: CampusEvent[];
  loading: boolean;
  canTrack: boolean;
  showClosingSoonAlert?: boolean;
  trackingMap: Record<string, EventTracking>;
  timezone: string;
  zonedNow: ZonedNow;
  onTimezoneChange: (tz: string) => void;
  onOpenUploadModal: () => void;
  onOpenDeadlines?: () => void;
  onToggleTracking: (
    eventId: string,
    field: 'registered' | 'attended',
    nextValue: boolean
  ) => void;
  onSelectEvent: (event: CampusEvent) => void;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  events,
  loading,
  canTrack,
  showClosingSoonAlert = true,
  trackingMap,
  timezone,
  zonedNow,
  onTimezoneChange,
  onOpenUploadModal,
  onOpenDeadlines,
  onToggleTracking,
  onSelectEvent,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClub, setSelectedClub] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<EventType | 'ALL'>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | EventMode>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Upcoming' | 'Completed'>('ALL');
  const [onlyFree, setOnlyFree] = useState(false);
  const [onlyRegistered, setOnlyRegistered] = useState(false);
  const [onlyAttended, setOnlyAttended] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    if (!mobileFiltersOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileFiltersOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileFiltersOpen]);

  const closingSoonCount = useMemo(() => {
    return events.filter((evt) => {
      const st = getDeadlineStatus(evt.registrationDeadline, zonedNow.dateStr);
      return st.isValid && st.isUrgent72h;
    }).length;
  }, [events, zonedNow.dateStr]);

  const clubOptions = useMemo(() => {
    const set = new Set<string>();
    events.forEach((e) => {
      if (e.organizingClub) set.add(e.organizingClub);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [events]);

  const filteredEvents = useMemo(() => {
    return filterCampusEvents(
      events,
      {
        searchQuery,
        selectedClub,
        selectedType,
        modeFilter,
        statusFilter,
        onlyFree,
        onlyRegistered,
        onlyAttended,
      },
      zonedNow.dateStr,
      canTrack,
      trackingMap
    );
  }, [
    events,
    searchQuery,
    selectedClub,
    selectedType,
    modeFilter,
    statusFilter,
    onlyFree,
    zonedNow.dateStr,
    canTrack,
    trackingMap,
    onlyRegistered,
    onlyAttended,
  ]);

  const { upcomingEvents, completedEvents } = useMemo(() => {
    const up: CampusEvent[] = [];
    const comp: CampusEvent[] = [];
    for (const evt of filteredEvents) {
      if (isEventCompleted(evt.date, evt.endDate, zonedNow.dateStr)) {
        comp.push(evt);
      } else {
        up.push(evt);
      }
    }
    up.sort((a, b) => a.date.localeCompare(b.date));
    comp.sort((a, b) => b.date.localeCompare(a.date));
    return { upcomingEvents: up, completedEvents: comp };
  }, [filteredEvents, zonedNow.dateStr]);

  const hasActiveFilters =
    searchQuery !== '' ||
    selectedClub !== 'ALL' ||
    selectedType !== 'ALL' ||
    modeFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    onlyFree ||
    onlyRegistered ||
    onlyAttended;

  const sheetFilterCount =
    (selectedClub !== 'ALL' ? 1 : 0) +
    (selectedType !== 'ALL' ? 1 : 0) +
    (statusFilter === 'Completed' ? 1 : 0) +
    (onlyRegistered ? 1 : 0) +
    (onlyAttended ? 1 : 0);

  const isQuickAllActive =
    modeFilter === 'ALL' && statusFilter === 'ALL' && !onlyFree;

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedClub('ALL');
    setSelectedType('ALL');
    setModeFilter('ALL');
    setStatusFilter('ALL');
    setOnlyFree(false);
    setOnlyRegistered(false);
    setOnlyAttended(false);
  };

  const renderTrackRow = (evt: CampusEvent, completed: boolean) => {
    const isInPerson = evt.mode === 'In-Person';
    return (
      <div
        key={evt.id}
        className="relative pl-8 md:pl-0 md:grid md:grid-cols-[1fr_48px_1fr] items-start gap-4 md:gap-0"
      >
        {/* Mobile Left-Spine Node at left-3 */}
        <span
          aria-hidden="true"
          className={`md:hidden absolute left-3 -translate-x-1/2 top-6 w-3 h-3 rounded-full border-2 border-[#0A0A0C] z-10 ${
            completed
              ? 'bg-[#71717A]'
              : isInPerson
                ? 'bg-[#F59E0B] shadow-[0_0_12px_rgba(245,158,11,0.85)]'
                : 'bg-[#F43F5E] shadow-[0_0_12px_rgba(244,63,94,0.85)]'
          }`}
        />

        {/* Mobile Single-Column Card (All events render here < 768px) */}
        <div className="md:hidden">
          <EventCard
            event={evt}
            completed={completed}
            canTrack={canTrack}
            tracking={trackingMap[evt.id]}
            timezone={timezone}
            onToggleTracking={onToggleTracking}
            onSelectEvent={onSelectEvent}
            align="left"
          />
        </div>

        {/* Desktop Left Track: Campus / In-Person (Warm Amber #F59E0B) */}
        <div className={isInPerson ? 'hidden md:block md:pr-6' : 'hidden md:block'}>
          {isInPerson && (
            <EventCard
              event={evt}
              completed={completed}
              canTrack={canTrack}
              tracking={trackingMap[evt.id]}
              timezone={timezone}
              onToggleTracking={onToggleTracking}
              onSelectEvent={onSelectEvent}
              align="left"
            />
          )}
        </div>

        {/* Desktop Center Spine Node Marker */}
        <div className="hidden md:flex flex-col items-center pt-6 relative">
          <span
            className={`w-3.5 h-3.5 rounded-full border-2 border-[#0A0A0C] transition-transform ${
              completed
                ? 'bg-[#71717A]'
                : isInPerson
                  ? 'bg-[#F59E0B] shadow-[0_0_12px_rgba(245,158,11,0.85)]'
                  : 'bg-[#F43F5E] shadow-[0_0_12px_rgba(244,63,94,0.85)]'
            }`}
          />
          <span
            className={`mt-1.5 font-sans text-[10px] font-semibold tracking-tight ${
              isInPerson ? 'text-[#F59E0B]' : 'text-[#F43F5E]'
            }`}
          >
            {isInPerson ? 'Campus' : 'Online'}
          </span>
        </div>

        {/* Desktop Right Track: Online / Virtual (Sunset Coral #F43F5E) */}
        <div className={!isInPerson ? 'hidden md:block md:pl-6' : 'hidden md:block'}>
          {!isInPerson && (
            <EventCard
              event={evt}
              completed={completed}
              canTrack={canTrack}
              tracking={trackingMap[evt.id]}
              timezone={timezone}
              onToggleTracking={onToggleTracking}
              onSelectEvent={onSelectEvent}
              align="right"
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="pb-16 md:pb-20">
      {/* Compact Atmospheric Hero Banner */}
      <section className="relative overflow-hidden border-b border-[#262630] bg-gradient-to-b from-[#151118] via-[#0E0D12] to-[#0A0A0C]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/4 w-96 h-64 rounded-full bg-[#F59E0B]/10 blur-[110px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 right-1/4 w-96 h-64 rounded-full bg-[#F43F5E]/10 blur-[110px]"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4 sm:gap-6">
          <div className="space-y-1.5 sm:space-y-2">
            <div className="flex items-center gap-3">
              <EveGalleryEmblem width={40} height={27} className="shrink-0 sm:w-[44px] sm:h-[30px]" />
              <h1 className="font-mona text-3xl sm:text-5xl font-bold tracking-[-0.02em] text-[#F4F4F6] leading-none">
                EveGallery
              </h1>
            </div>
            <p className="font-sans text-xs sm:text-base font-medium text-[#A1A1AA]">
              All Campus Events at a Glance — Timeline
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {showClosingSoonAlert && closingSoonCount > 0 && onOpenDeadlines && (
              <button
                type="button"
                onClick={onOpenDeadlines}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold text-[#FDA4AF] bg-[#131318] border border-[#F43F5E]/45 hover:border-[#F43F5E] rounded-full transition-colors whitespace-nowrap"
              >
                <AlarmClock className="w-4 h-4 text-[#F43F5E] shrink-0" />
                <span className="tabular-nums">
                  Closing Soon ({closingSoonCount} in 72h)
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 sm:py-3 text-sm font-semibold text-white bg-gradient-to-r from-[#F43F5E] to-[#E11D48] hover:from-[#FB7185] hover:to-[#F43F5E] rounded-full transition-all shadow-[0_0_28px_rgba(244,63,94,0.28)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Event</span>
            </button>
          </div>
        </div>
      </section>

      {/* Filter & Timezone Panel */}
      <section className="md:sticky md:top-16 z-30 bg-[#0A0A0C]/95 backdrop-blur-md border-b border-[#262630]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 md:py-4">
          {/* Mobile Compact Filter Bar (< 768px) */}
          <div className="md:hidden space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search events or clubs..."
                  aria-label="Search events"
                  className="w-full h-11 pl-10 pr-9 bg-[#131318] border border-[#262630] rounded-full text-sm text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:border-[#F59E0B]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#71717A] hover:text-[#F4F4F6]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setMobileFiltersOpen(true)}
                aria-label="Open event filters"
                className={`inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  sheetFilterCount > 0
                    ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#FBBF24]'
                    : 'bg-[#131318] border-[#262630] text-[#F4F4F6] hover:border-[#3F3F4E]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>Filters</span>
                {sheetFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#F59E0B] text-[#0A0A0C] text-[10px] font-bold leading-none tabular-nums">
                    {sheetFilterCount}
                  </span>
                )}
              </button>
            </div>

            {/* Quick Horizontal Scrolling Filter Chips */}
            <div
              role="group"
              aria-label="Quick event filters"
              className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
            >
              <button
                type="button"
                onClick={() => {
                  setModeFilter('ALL');
                  setStatusFilter('ALL');
                  setOnlyFree(false);
                }}
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                  isQuickAllActive
                    ? 'bg-[#F4F4F6] border-[#F4F4F6] text-[#0A0A0C]'
                    : 'bg-[#131318] border-[#262630] text-[#A1A1AA]'
                }`}
              >
                All
              </button>

              <button
                type="button"
                onClick={() =>
                  setModeFilter((prev) => (prev === 'In-Person' ? 'ALL' : 'In-Person'))
                }
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                  modeFilter === 'In-Person'
                    ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                    : 'bg-[#131318] border-[#262630] text-[#A1A1AA]'
                }`}
              >
                In-Person
              </button>

              <button
                type="button"
                onClick={() =>
                  setModeFilter((prev) => (prev === 'Online' ? 'ALL' : 'Online'))
                }
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                  modeFilter === 'Online'
                    ? 'bg-[#F43F5E]/20 border-[#F43F5E] text-[#FDA4AF]'
                    : 'bg-[#131318] border-[#262630] text-[#A1A1AA]'
                }`}
              >
                Online
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'Upcoming' ? 'ALL' : 'Upcoming'))
                }
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                  statusFilter === 'Upcoming'
                    ? 'bg-[#262630] border-[#F4F4F6]/50 text-[#F4F4F6]'
                    : 'bg-[#131318] border-[#262630] text-[#A1A1AA]'
                }`}
              >
                Upcoming
              </button>

              <button
                type="button"
                onClick={() => setOnlyFree((prev) => !prev)}
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                  onlyFree
                    ? 'bg-[#10B981]/20 border-[#10B981] text-[#34D399]'
                    : 'bg-[#131318] border-[#262630] text-[#A1A1AA]'
                }`}
              >
                Free
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#A1A1AA] tabular-nums pt-0.5">
              <div className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#F43F5E]" />
                <span>
                  {zonedNow.dateStr} · {zonedNow.formattedClock} {zonedNow.shortCode}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span>
                  {filteredEvents.length} {filteredEvents.length === 1 ? 'Event' : 'Events'}
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[#FBBF24] font-semibold hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Desktop Multi-Dropdown Filter Bar (>= 768px) */}
          <div className="hidden md:block bg-[#131318] border border-[#262630] rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
              {/* Search Input */}
              <div className="relative lg:col-span-3">
                <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search event name or club..."
                  aria-label="Search events"
                  className="w-full h-9 pl-9 pr-8 bg-[#0A0A0C] border border-[#262630] rounded-full text-xs sm:text-sm text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:border-[#F59E0B]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#71717A] hover:text-[#F4F4F6]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Organizing Club Dropdown */}
              <div className="lg:col-span-3">
                <select
                  value={selectedClub}
                  onChange={(e) => setSelectedClub(e.target.value)}
                  aria-label="Filter by organizing club"
                  className="w-full h-9 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-full text-xs sm:text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                >
                  <option value="ALL">All Organizing Clubs</option>
                  {clubOptions.map((club) => (
                    <option key={club} value={club}>
                      {club}
                    </option>
                  ))}
                </select>
              </div>

              {/* Event Type Dropdown */}
              <div className="lg:col-span-2">
                <select
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value as EventType | 'ALL')}
                  aria-label="Filter by event type"
                  className="w-full h-9 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-full text-xs sm:text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                >
                  <option value="ALL">All Types</option>
                  {EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mode Toggle */}
              <div
                role="group"
                aria-label="Filter by event mode"
                className="lg:col-span-2 flex items-center p-0.5 bg-[#0A0A0C] border border-[#262630] rounded-full h-9"
              >
                {(['ALL', 'In-Person', 'Online'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModeFilter(m)}
                    className={`flex-1 h-full text-xs font-medium rounded-full transition-colors whitespace-nowrap px-2 ${
                      modeFilter === m
                        ? 'bg-[#262630] text-[#F4F4F6]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {m === 'ALL' ? 'All' : m}
                  </button>
                ))}
              </div>

              {/* Status Filter */}
              <div
                role="group"
                aria-label="Filter by event status"
                className="lg:col-span-2 flex items-center p-0.5 bg-[#0A0A0C] border border-[#262630] rounded-full h-9"
              >
                {(['ALL', 'Upcoming', 'Completed'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatusFilter(s)}
                    className={`flex-1 h-full text-xs font-medium rounded-full transition-colors whitespace-nowrap px-2 ${
                      statusFilter === s
                        ? 'bg-[#262630] text-[#F4F4F6]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {s === 'ALL' ? 'All' : s}
                  </button>
                ))}
              </div>
            </div>

            {/* Secondary Row: Timezone Rollover Config + Free/Admin Filters + Reset */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-2 bg-[#0A0A0C] border border-[#262630] rounded-full px-3 py-1">
                  <Globe className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                  <select
                    value={timezone}
                    onChange={(e) => onTimezoneChange(e.target.value)}
                    aria-label="Select rollover timezone"
                    className="bg-transparent text-xs text-[#F4F4F6] focus:outline-none"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.id} value={tz.id} className="bg-[#131318]">
                        {tz.label} ({tz.shortCode}, {tz.offsetLabel})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-[#F43F5E]" />
                  <span>
                    {zonedNow.dateStr} · {zonedNow.formattedClock} {zonedNow.shortCode}
                  </span>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-[#F4F4F6] cursor-pointer pl-2 border-l border-[#262630]">
                  <input
                    type="checkbox"
                    checked={onlyFree}
                    onChange={(e) => setOnlyFree(e.target.checked)}
                    className="accent-[#10B981] rounded"
                  />
                  <span>Free Only</span>
                </label>

                {canTrack && (
                  <div className="flex items-center gap-4 pl-2 border-l border-[#262630]">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#F4F4F6] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onlyRegistered}
                        onChange={(e) => setOnlyRegistered(e.target.checked)}
                        className="accent-[#10B981] rounded"
                      />
                      <span>Registered</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#F4F4F6] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onlyAttended}
                        onChange={(e) => setOnlyAttended(e.target.checked)}
                        className="accent-[#F59E0B] rounded"
                      />
                      <span>Attended</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-[#A1A1AA] tabular-nums">
                  {filteredEvents.length} {filteredEvents.length === 1 ? 'Event' : 'Events'}
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs font-medium text-[#FBBF24] hover:bg-[#F59E0B]/20 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dual-Track (Desktop) / Single-Column Left-Spine (Mobile) Timeline */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 md:pt-8">
        {/* Track Column Headers in Mona Sans Bold Title Case (Desktop) */}
        <div className="hidden md:grid grid-cols-[1fr_48px_1fr] items-center mb-8 pb-3 border-b border-[#262630]">
          <div className="flex items-center justify-between pr-6">
            <span className="font-mona text-lg font-bold tracking-[-0.02em] text-[#F59E0B]">
              Campus / In-Person
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs font-medium text-[#FBBF24] tabular-nums">
              {filteredEvents.filter((e) => e.mode === 'In-Person').length} Events
            </span>
          </div>
          <div className="flex justify-center">
            <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#F59E0B] to-[#F43F5E]" />
          </div>
          <div className="flex items-center justify-between pl-6">
            <span className="font-mona text-lg font-bold tracking-[-0.02em] text-[#F43F5E]">
              Online / Virtual
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs font-medium text-[#FDA4AF] tabular-nums">
              {filteredEvents.filter((e) => e.mode === 'Online').length} Events
            </span>
          </div>
        </div>

        {loading ? (
          <div className="space-y-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 bg-[#131318] border border-[#262630] rounded-2xl animate-pulse"
              />
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="bg-[#131318] border border-[#262630] rounded-2xl p-8 sm:p-10 text-center">
            <h3 className="font-mona text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6] mb-2">
              No Matching Campus Events
            </h3>
            <p className="text-sm text-[#A1A1AA] max-w-md mx-auto mb-5">
              Adjust your active filters or add a new campus event (manually or via poster).
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#F4F4F6] bg-[#1E1E26] hover:bg-[#262630] rounded-full transition-colors"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={onOpenUploadModal}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors"
              >
                + Add Event
              </button>
            </div>
          </div>
        ) : (
          <div className="relative">
            {/* Mobile Continuous 1px Vertical Left Spine */}
            <div
              aria-hidden="true"
              className="md:hidden absolute left-3 top-0 bottom-0 w-px bg-gradient-to-b from-[#F59E0B]/70 via-[#262630] to-[#262630]"
            />

            {/* Desktop Central Vertical 1px Spine */}
            <div
              aria-hidden="true"
              className="hidden md:block absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-px bg-gradient-to-b from-[#F59E0B]/60 via-[#262630] to-[#262630]"
            />

            {/* Upcoming / Approaching Events Above Rollover */}
            {upcomingEvents.length > 0 && (
              <div className="space-y-5 md:space-y-6 pb-6 md:pb-8">
                {upcomingEvents.map((evt) => renderTrackRow(evt, false))}
              </div>
            )}

            {/* Glowing Midnight Rollover Divider Pill (Full-width across single column on mobile) */}
            <div className="relative z-10 py-4 md:py-6 flex items-center justify-center bg-[#0A0A0C] md:bg-transparent">
              <div
                aria-hidden="true"
                className="hidden md:block absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-[#F59E0B]/70 to-transparent"
              />
              <div className="relative z-10 w-full md:w-auto inline-flex items-center justify-center gap-2.5 px-4 sm:px-5 py-2 md:py-1.5 bg-[#131318] border border-[#F59E0B]/60 rounded-full shadow-[0_0_24px_rgba(245,158,11,0.22)]">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B] shadow-[0_0_8px_#F59E0B] shrink-0" />
                <span className="font-sans text-xs font-semibold text-[#FBBF24] tabular-nums whitespace-nowrap">
                  12:00 AM {zonedNow.shortCode} — Midnight Rollover
                </span>
              </div>
            </div>

            {/* Completed Events Below Rollover */}
            {completedEvents.length > 0 && (
              <div className="space-y-5 md:space-y-6 pt-6 md:pt-8">
                {completedEvents.map((evt) => renderTrackRow(evt, true))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Mobile Filters Slide-Up Bottom Sheet (< 768px) */}
      {mobileFiltersOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/75 backdrop-blur-sm flex items-end"
          onClick={() => setMobileFiltersOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Filter Campus Events"
        >
          <div
            className="w-full bg-[#131318] border-t border-[#262630] rounded-t-3xl max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-3 pb-1 shrink-0">
              <span className="w-10 h-1.5 rounded-full bg-[#3F3F4E]" />
            </div>

            <div className="flex items-center justify-between px-5 py-3 border-b border-[#262630] shrink-0">
              <h2 className="font-mona text-lg font-bold tracking-[-0.02em] text-[#F4F4F6]">
                Filters & Timezone
              </h2>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filters"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#A1A1AA] hover:text-white rounded-full hover:bg-[#262630]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Organizing Club
                </label>
                <select
                  value={selectedClub}
                  onChange={(e) => setSelectedClub(e.target.value)}
                  className="w-full min-h-[44px] px-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                >
                  <option value="ALL">All Organizing Clubs</option>
                  {clubOptions.map((club) => (
                    <option key={club} value={club}>
                      {club}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Event Type
                </label>
                <select
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value as EventType | 'ALL')}
                  className="w-full min-h-[44px] px-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                >
                  <option value="ALL">All Types</option>
                  {EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Event Track
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['ALL', 'In-Person', 'Online'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setModeFilter(m)}
                      className={`min-h-[44px] px-3 rounded-full text-xs font-semibold border transition-colors ${
                        modeFilter === m
                          ? m === 'In-Person'
                            ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                            : m === 'Online'
                              ? 'bg-[#F43F5E]/20 border-[#F43F5E] text-[#FDA4AF]'
                              : 'bg-[#262630] border-[#3F3F4E] text-[#F4F4F6]'
                          : 'bg-[#0A0A0C] border-[#262630] text-[#A1A1AA]'
                      }`}
                    >
                      {m === 'ALL' ? 'All' : m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Timeline Status
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['ALL', 'Upcoming', 'Completed'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatusFilter(s)}
                      className={`min-h-[44px] px-3 rounded-full text-xs font-semibold border transition-colors ${
                        statusFilter === s
                          ? 'bg-[#262630] border-[#F4F4F6]/50 text-[#F4F4F6]'
                          : 'bg-[#0A0A0C] border-[#262630] text-[#A1A1AA]'
                      }`}
                    >
                      {s === 'ALL' ? 'All' : s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center justify-between min-h-[44px] px-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl text-sm text-[#F4F4F6] cursor-pointer">
                  <span>Free Entry Only</span>
                  <input
                    type="checkbox"
                    checked={onlyFree}
                    onChange={(e) => setOnlyFree(e.target.checked)}
                    className="w-4 h-4 accent-[#10B981]"
                  />
                </label>

                {canTrack && (
                  <>
                    <label className="flex items-center justify-between min-h-[44px] px-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl text-sm text-[#F4F4F6] cursor-pointer">
                      <span>Only Registered Events</span>
                      <input
                        type="checkbox"
                        checked={onlyRegistered}
                        onChange={(e) => setOnlyRegistered(e.target.checked)}
                        className="w-4 h-4 accent-[#10B981]"
                      />
                    </label>
                    <label className="flex items-center justify-between min-h-[44px] px-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl text-sm text-[#F4F4F6] cursor-pointer">
                      <span>Only Attended Events</span>
                      <input
                        type="checkbox"
                        checked={onlyAttended}
                        onChange={(e) => setOnlyAttended(e.target.checked)}
                        className="w-4 h-4 accent-[#F59E0B]"
                      />
                    </label>
                  </>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Rollover Timezone
                </label>
                <div className="flex items-center gap-2 min-h-[44px] px-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl">
                  <Globe className="w-4 h-4 text-[#F59E0B] shrink-0" />
                  <select
                    value={timezone}
                    onChange={(e) => onTimezoneChange(e.target.value)}
                    className="w-full bg-transparent text-sm text-[#F4F4F6] focus:outline-none"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.id} value={tz.id} className="bg-[#131318]">
                        {tz.label} ({tz.shortCode}, {tz.offsetLabel})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[#262630] bg-[#0E0E12] flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[44px] px-5 rounded-full bg-[#1E1E26] text-xs font-semibold text-[#F4F4F6]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="flex-1 min-h-[44px] px-5 rounded-full bg-[#F43F5E] hover:bg-[#E11D48] text-sm font-semibold text-white"
              >
                Show {filteredEvents.length} {filteredEvents.length === 1 ? 'Event' : 'Events'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
