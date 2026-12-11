import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  MapPin,
  Monitor,
} from 'lucide-react';
import { CampusEvent, EventTracking } from '../types/evegallery';
import { formatEventDateRange, isEventCompleted, ZonedNow } from '../utils/timezone';

interface CalendarViewProps {
  events: CampusEvent[];
  trackingMap: Record<string, EventTracking>;
  zonedNow: ZonedNow;
  onSelectEvent: (event: CampusEvent) => void;
}

type CalendarMode = 'month' | 'week' | 'day';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseIsoUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function toIsoUtc(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function addDaysIso(dateStr: string, delta: number): string {
  const dt = parseIsoUtc(dateStr);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return toIsoUtc(dt);
}

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getFeeBadgeClass(fee: string): string {
  const normalized = fee.trim().toLowerCase();
  if (normalized === 'free') {
    return 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35';
  }
  if (!normalized || normalized === '---') {
    return 'bg-[#71717A]/15 text-[#A1A1AA] border-[#71717A]/35';
  }
  return 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35';
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  events,
  trackingMap,
  zonedNow,
  onSelectEvent,
}) => {
  const [todayYear, todayMonth] = useMemo(() => {
    const [y, m] = zonedNow.dateStr.split('-').map(Number);
    return [y || 2026, (m || 12) - 1];
  }, [zonedNow.dateStr]);

  const [calendarMode, setCalendarMode] = useState<CalendarMode>('month');
  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth);
  const [selectedDate, setSelectedDate] = useState(zonedNow.dateStr);
  const [showWeekStrip, setShowWeekStrip] = useState(true);
  const selectedDayRef = useRef<HTMLElement | null>(null);

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: { dateStr: string; day: number; isCurrentMonth: boolean }[] = [];

    for (let i = firstDayOfMonth - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
      const prevY = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({
        dateStr: `${prevY}-${pad2(prevM + 1)}-${pad2(d)}`,
        day: d,
        isCurrentMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateStr: `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`,
        day: d,
        isCurrentMonth: true,
      });
    }

    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
      const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
      cells.push({
        dateStr: `${nextY}-${pad2(nextM + 1)}-${pad2(d)}`,
        day: d,
        isCurrentMonth: false,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const weekDays = useMemo(() => {
    const anchor = parseIsoUtc(selectedDate);
    const dayOfWeek = anchor.getUTCDay();
    const sunday = new Date(anchor);
    sunday.setUTCDate(anchor.getUTCDate() - dayOfWeek);

    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(sunday);
      dt.setUTCDate(sunday.getUTCDate() + i);
      const dateStr = toIsoUtc(dt);
      return {
        dateStr,
        day: dt.getUTCDate(),
        weekday: WEEKDAYS[i],
        monthShort: MONTH_NAMES[dt.getUTCMonth()].slice(0, 3),
      };
    });
  }, [selectedDate]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CampusEvent[]> = {};
    for (const evt of events) {
      const start = evt.date;
      const end = evt.endDate && evt.endDate >= evt.date ? evt.endDate : evt.date;
      const startDt = new Date(`${start}T00:00:00Z`);
      const endDt = new Date(`${end}T00:00:00Z`);
      const cursor = new Date(startDt);
      let guard = 0;
      while (cursor <= endDt && guard < 14) {
        const key = cursor.toISOString().slice(0, 10);
        if (!map[key]) map[key] = [];
        map[key].push(evt);
        cursor.setUTCDate(cursor.getUTCDate() + 1);
        guard++;
      }
    }
    return map;
  }, [events]);

  const deadlinesByDate = useMemo(() => {
    const map: Record<string, CampusEvent[]> = {};
    for (const evt of events) {
      if (evt.registrationDeadline && /^\d{4}-\d{2}-\d{2}$/.test(evt.registrationDeadline)) {
        const k = evt.registrationDeadline;
        if (!map[k]) map[k] = [];
        map[k].push(evt);
      }
    }
    return map;
  }, [events]);

  const syncMonthToIso = (iso: string) => {
    const [y, m] = iso.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  };

  const handleSelectDate = (dateStr: string, scrollMobilePanel = false) => {
    setSelectedDate(dateStr);
    syncMonthToIso(dateStr);
    if (
      scrollMobilePanel &&
      typeof window !== 'undefined' &&
      window.innerWidth < 1024 &&
      calendarMode === 'month'
    ) {
      window.setTimeout(() => {
        selectedDayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  };

  const goPrev = () => {
    if (calendarMode === 'month') {
      if (viewMonth === 0) {
        setViewYear((y) => y - 1);
        setViewMonth(11);
      } else {
        setViewMonth((m) => m - 1);
      }
      return;
    }
    const delta = calendarMode === 'week' ? -7 : -1;
    const next = addDaysIso(selectedDate, delta);
    handleSelectDate(next);
  };

  const goNext = () => {
    if (calendarMode === 'month') {
      if (viewMonth === 11) {
        setViewYear((y) => y + 1);
        setViewMonth(0);
      } else {
        setViewMonth((m) => m + 1);
      }
      return;
    }
    const delta = calendarMode === 'week' ? 7 : 1;
    const next = addDaysIso(selectedDate, delta);
    handleSelectDate(next);
  };

  const goToday = () => {
    setViewYear(todayYear);
    setViewMonth(todayMonth);
    setSelectedDate(zonedNow.dateStr);
  };

  const headerSubtitle = useMemo(() => {
    if (calendarMode === 'month') {
      return `${MONTH_NAMES[viewMonth]} ${viewYear}`;
    }
    if (calendarMode === 'week') {
      return `${formatEventDateRange(weekDays[0].dateStr, weekDays[6].dateStr)}`;
    }
    return formatEventDateRange(selectedDate);
  }, [calendarMode, viewMonth, viewYear, weekDays, selectedDate]);

  const selectedDayEvents = eventsByDate[selectedDate] ?? [];
  const selectedDayDeadlines = deadlinesByDate[selectedDate] ?? [];

  const getEventDotColorClass = (evt: CampusEvent): string => {
    if (trackingMap[evt.id]?.registered) return 'bg-[#10B981]';
    return evt.mode === 'In-Person' ? 'bg-[#F59E0B]' : 'bg-[#F43F5E]';
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 md:py-8 pb-20 space-y-5 md:space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-mona text-2xl sm:text-4xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            Calendar : {headerSubtitle}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-1.5 font-sans text-xs text-[#A1A1AA] tabular-nums">
            <span>
              Today ({zonedNow.shortCode}): {zonedNow.dateStr}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
              <span>In-Person</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F43F5E]" />
              <span>Online</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-[#10B981]" />
              <span>Registered</span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5 sm:gap-3">
          {/* Month / Week / Day View Switcher */}
          <div
            role="group"
            aria-label="Calendar view mode"
            className="inline-flex items-center p-1 bg-[#131318] border border-[#262630] rounded-full"
          >
            {(['month', 'week', 'day'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCalendarMode(mode)}
                className={`min-h-[36px] md:min-h-0 px-3 sm:px-3.5 py-1.5 text-xs font-semibold rounded-full capitalize transition-colors ${
                  calendarMode === mode
                    ? 'bg-[#F43F5E] text-white'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous period"
              className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 flex items-center justify-center p-2 bg-[#131318] border border-[#262630] hover:border-[#3F3F4E] rounded-full text-[#F4F4F6] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="min-h-[40px] md:min-h-0 px-3.5 sm:px-4 py-2 text-xs font-semibold bg-[#131318] border border-[#262630] hover:border-[#F43F5E] rounded-full text-[#F4F4F6] transition-colors"
            >
              Today
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next period"
              className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 flex items-center justify-center p-2 bg-[#131318] border border-[#262630] hover:border-[#3F3F4E] rounded-full text-[#F4F4F6] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Week Strip Toggle Button (< 768px) */}
          <button
            type="button"
            onClick={() => setShowWeekStrip((prev) => !prev)}
            aria-pressed={showWeekStrip}
            className={`md:hidden inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full text-xs font-semibold border transition-colors ${
              showWeekStrip
                ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#FBBF24]'
                : 'bg-[#131318] border-[#262630] text-[#A1A1AA]'
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            <span>Week Strip</span>
          </button>
        </div>
      </div>

      {/* Mobile Compact 7-Day Horizontal Week Strip (< 768px) */}
      {showWeekStrip && (
        <section
          aria-label="7-day thumb navigation strip"
          className="md:hidden bg-[#131318] border border-[#262630] rounded-2xl p-2.5"
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleSelectDate(addDaysIso(selectedDate, -7))}
              aria-label="Previous week"
              className="min-h-[44px] min-w-[32px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-white shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex-1 grid grid-cols-7 gap-1 overflow-x-auto no-scrollbar">
              {weekDays.map((dayCell) => {
                const dayEvents = eventsByDate[dayCell.dateStr] ?? [];
                const isToday = dayCell.dateStr === zonedNow.dateStr;
                const isSelected = dayCell.dateStr === selectedDate;
                return (
                  <button
                    key={`strip-${dayCell.dateStr}`}
                    type="button"
                    onClick={() => handleSelectDate(dayCell.dateStr)}
                    className={`min-h-[52px] min-w-[36px] py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors border ${
                      isSelected
                        ? 'bg-[#F43F5E]/15 border-[#F43F5E] text-white'
                        : isToday
                          ? 'bg-[#1C1822] border-[#F59E0B]/50 text-[#F4F4F6]'
                          : 'bg-[#0A0A0C] border-transparent text-[#A1A1AA] hover:text-[#F4F4F6]'
                    }`}
                  >
                    <span className="text-[10px] font-medium leading-none">
                      {dayCell.weekday.slice(0, 1)}
                    </span>
                    <span
                      className={`text-xs font-semibold tabular-nums leading-none ${
                        isSelected || isToday ? 'text-[#F4F4F6]' : 'text-[#E4E4E7]'
                      }`}
                    >
                      {dayCell.day}
                    </span>
                    <div className="flex items-center justify-center gap-0.5 h-1.5">
                      {dayEvents.slice(0, 3).map((evt) => (
                        <span
                          key={`sd-${evt.id}`}
                          className={`w-1.5 h-1.5 rounded-full ${getEventDotColorClass(evt)}`}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleSelectDate(addDaysIso(selectedDate, 7))}
              aria-label="Next week"
              className="min-h-[44px] min-w-[32px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-white shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Main Grid + Selected Day Events Sidebar (Stacks Full-Width on Mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-6 items-start">
        <div className="lg:col-span-8 bg-[#131318] border border-[#262630] rounded-2xl overflow-hidden">
          {calendarMode === 'month' && (
            <>
              <div className="grid grid-cols-7 border-b border-[#262630] bg-[#0E0E12]">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className="py-2.5 md:py-3 px-1 md:px-2 text-center font-sans text-[11px] md:text-xs font-medium text-[#A1A1AA]"
                  >
                    <span className="sm:hidden">{day.slice(0, 1)}</span>
                    <span className="hidden sm:inline">{day}</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7">
                {calendarDays.map((cell) => {
                  const dayEvents = eventsByDate[cell.dateStr] ?? [];
                  const dayDeadlines = deadlinesByDate[cell.dateStr] ?? [];
                  const isToday = cell.dateStr === zonedNow.dateStr;
                  const isSelected = cell.dateStr === selectedDate;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => handleSelectDate(cell.dateStr, true)}
                      className={`min-h-[44px] h-12 md:h-auto md:min-h-[110px] p-1 md:p-2 border-r border-b border-[#262630]/70 text-left align-top flex flex-col items-center justify-center md:items-stretch md:justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F59E0B] ${
                        isSelected
                          ? 'bg-[#1D1A22]'
                          : cell.isCurrentMonth
                            ? 'bg-[#131318] hover:bg-[#181820]'
                            : 'bg-[#0C0C0F] text-[#71717A] hover:bg-[#121217]'
                      }`}
                    >
                      {/* Mobile Compact 44px Cell: Date Number + Up to 3 Color-Coded Dots (< 768px) */}
                      <div className="md:hidden flex flex-col items-center justify-center gap-1 w-full">
                        <span
                          className={`font-sans text-xs tabular-nums w-6 h-6 flex items-center justify-center rounded-full ${
                            isToday
                              ? 'bg-[#F43F5E] text-white font-semibold'
                              : isSelected
                                ? 'ring-1 ring-[#F59E0B] text-[#F4F4F6] font-semibold'
                                : cell.isCurrentMonth
                                  ? 'text-[#F4F4F6]'
                                  : 'text-[#71717A]'
                          }`}
                        >
                          {cell.day}
                        </span>
                        <div className="flex items-center justify-center gap-1 h-2">
                          {dayEvents.slice(0, 3).map((evt) => (
                            <span
                              key={`dot-${evt.id}`}
                              className={`w-1.5 h-1.5 rounded-full ${getEventDotColorClass(evt)}`}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Desktop Month Cell (>= 768px): Full Date + Due + Event Title Pills */}
                      <div className="hidden md:flex md:flex-col md:justify-between md:h-full md:w-full">
                        <div className="flex items-center justify-between w-full">
                          <span
                            className={`font-sans text-xs tabular-nums px-2 py-0.5 rounded-full ${
                              isToday
                                ? 'bg-[#F43F5E] text-white font-semibold'
                                : cell.isCurrentMonth
                                  ? 'text-[#F4F4F6]'
                                  : 'text-[#71717A]'
                            }`}
                          >
                            {cell.day}
                          </span>
                          {dayDeadlines.length > 0 && (
                            <span
                              title={`${dayDeadlines.length} registration deadline(s)`}
                              className="font-sans text-[10px] font-medium text-[#F59E0B]"
                            >
                              Due
                            </span>
                          )}
                        </div>

                        <div className="w-full space-y-1.5 mt-1.5">
                          {dayEvents.slice(0, 2).map((evt) => {
                            const isRegistered = Boolean(trackingMap[evt.id]?.registered);
                            return (
                              <div
                                key={evt.id}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-medium truncate border ${
                                  evt.mode === 'In-Person'
                                    ? 'bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/35'
                                    : 'bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/35'
                                } ${
                                  isRegistered
                                    ? 'ring-2 ring-[#10B981] ring-offset-1 ring-offset-[#131318]'
                                    : ''
                                }`}
                              >
                                {evt.title}
                              </div>
                            );
                          })}
                          {dayEvents.length > 2 && (
                            <div className="font-sans text-[10px] text-[#A1A1AA] pl-1">
                              +{dayEvents.length - 2} more
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {calendarMode === 'week' && (
            <div className="divide-y md:divide-y-0 md:divide-x divide-[#262630] grid grid-cols-1 md:grid-cols-7">
              {weekDays.map((dayCell) => {
                const dayEvents = eventsByDate[dayCell.dateStr] ?? [];
                const dayDeadlines = deadlinesByDate[dayCell.dateStr] ?? [];
                const isToday = dayCell.dateStr === zonedNow.dateStr;
                const isSelected = dayCell.dateStr === selectedDate;

                return (
                  <div
                    key={dayCell.dateStr}
                    onClick={() => setSelectedDate(dayCell.dateStr)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDate(dayCell.dateStr);
                      }
                    }}
                    className={`min-h-[88px] md:min-h-[260px] p-3 flex flex-col gap-2.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#1D1A22]' : 'bg-[#131318] hover:bg-[#181820]'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-[#262630] pb-2">
                      <div>
                        <div className="text-[11px] font-medium text-[#A1A1AA]">
                          {dayCell.weekday}
                        </div>
                        <div className="text-xs font-semibold text-[#F4F4F6] tabular-nums">
                          {dayCell.monthShort} {dayCell.day}
                        </div>
                      </div>
                      {isToday && (
                        <span className="px-2 py-0.5 rounded-full bg-[#F43F5E] text-white text-[10px] font-semibold">
                          Today
                        </span>
                      )}
                    </div>

                    <div className="space-y-2 flex-1">
                      {dayEvents.length === 0 ? (
                        <p className="text-[11px] text-[#71717A]">No events</p>
                      ) : (
                        dayEvents.map((evt) => {
                          const isRegistered = Boolean(trackingMap[evt.id]?.registered);
                          return (
                            <button
                              key={evt.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDate(dayCell.dateStr);
                                onSelectEvent(evt);
                              }}
                              className={`w-full text-left p-2 rounded-2xl border transition-colors ${
                                evt.mode === 'In-Person'
                                  ? 'bg-[#F59E0B]/12 text-[#FCD34D] border-[#F59E0B]/35 hover:border-[#F59E0B]'
                                  : 'bg-[#F43F5E]/12 text-[#FDA4AF] border-[#F43F5E]/35 hover:border-[#F43F5E]'
                              } ${
                                isRegistered
                                  ? 'ring-2 ring-[#10B981] ring-offset-1 ring-offset-[#131318]'
                                  : ''
                              }`}
                            >
                              <div className="text-[10px] opacity-85 tabular-nums truncate">
                                {evt.time}
                              </div>
                              <div className="font-display text-xs font-bold text-[#F4F4F6] leading-snug mt-0.5 line-clamp-2">
                                {evt.title}
                              </div>
                              <div className="text-[10px] text-[#A1A1AA] mt-1 truncate">
                                {evt.fee}
                              </div>
                            </button>
                          );
                        })
                      )}

                      {dayDeadlines.length > 0 && (
                        <div className="pt-1 text-[10px] font-medium text-[#F59E0B]">
                          {dayDeadlines.length} deadline due
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {calendarMode === 'day' && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#262630] pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#F43F5E]/15 border border-[#F43F5E]/35 flex items-center justify-center">
                    <CalendarIcon className="w-5 h-5 text-[#F43F5E]" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[#A1A1AA]">Daily Schedule</div>
                    <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6] tabular-nums">
                      {formatEventDateRange(selectedDate)}
                    </h2>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#1C1C24] border border-[#262630] text-xs font-medium text-[#F4F4F6] tabular-nums">
                  {selectedDayEvents.length} Event{selectedDayEvents.length === 1 ? '' : 's'}
                </span>
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm text-[#A1A1AA]">
                    No events scheduled on {formatEventDateRange(selectedDate)}.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedDayEvents.map((evt) => {
                    const isRegistered = Boolean(trackingMap[evt.id]?.registered);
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
                        className={`p-5 bg-[#0A0A0C] border rounded-2xl cursor-pointer transition-colors space-y-2.5 ${
                          evt.mode === 'In-Person'
                            ? 'border-[#F59E0B]/35 hover:border-[#F59E0B]'
                            : 'border-[#F43F5E]/35 hover:border-[#F43F5E]'
                        } ${
                          isRegistered
                            ? 'ring-2 ring-[#10B981] ring-offset-1 ring-offset-[#131318]'
                            : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-3 py-1 rounded-full text-xs font-medium border ${
                                evt.mode === 'In-Person'
                                  ? 'bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/35'
                                  : 'bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/35'
                              }`}
                            >
                              {evt.mode} · {evt.eventType}
                            </span>
                            {isRegistered && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/35 text-xs font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Registered</span>
                              </span>
                            )}
                          </div>
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-semibold border tabular-nums ${getFeeBadgeClass(evt.fee)}`}
                          >
                            {evt.fee}
                          </span>
                        </div>

                        <h3 className="font-display text-xl font-bold text-[#F4F4F6]">
                          {evt.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-[#A1A1AA]">
                          <span>{evt.organizingClub}</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-[#F59E0B]" />
                            {evt.time}
                          </span>
                          {evt.venue && <span>{evt.venue}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right-Hand Selected Day Events Card */}
        <aside
          ref={selectedDayRef}
          className="lg:col-span-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto bg-[#131318] border border-[#262630] rounded-2xl p-5 space-y-5"
        >
          <div className="border-b border-[#262630] pb-3 flex items-start justify-between gap-2">
            <div>
              <div className="font-sans text-xs font-medium text-[#F59E0B]">
                Selected Day Events
              </div>
              <h2 className="font-mona text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6] mt-0.5 tabular-nums">
                {formatEventDateRange(selectedDate)}
              </h2>
            </div>
            {calendarMode !== 'day' && (
              <button
                type="button"
                onClick={() => setCalendarMode('day')}
                className="px-2.5 py-1 rounded-full bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] shrink-0"
              >
                Day View
              </button>
            )}
          </div>

          {selectedDayEvents.length === 0 && selectedDayDeadlines.length === 0 ? (
            <p className="text-sm text-[#A1A1AA] py-4">
              No scheduled events or registration deadlines on this date.
            </p>
          ) : (
            <div className="space-y-4">
              {selectedDayEvents.map((evt) => {
                const completed = isEventCompleted(
                  evt.date,
                  evt.endDate,
                  zonedNow.dateStr
                );
                const isRegistered = Boolean(trackingMap[evt.id]?.registered);
                const canRegister = isSafeExternalUrl(evt.registerUrl);
                const canGuidelines = isSafeExternalUrl(evt.guidelinesUrl);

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
                    className={`p-4 bg-[#0A0A0C] border border-[#262630] hover:border-[#3F3F4E] rounded-2xl cursor-pointer transition-colors space-y-2.5 ${
                      isRegistered
                        ? 'ring-2 ring-[#10B981] ring-offset-1 ring-offset-[#131318]'
                        : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${
                          completed
                            ? 'bg-[#71717A]/15 text-[#A1A1AA] border-[#71717A]/35'
                            : 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                        }`}
                      >
                        {completed ? 'Completed' : 'Approaching'} · {evt.eventType}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold tabular-nums ${getFeeBadgeClass(evt.fee)}`}
                      >
                        {evt.fee}
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-[#F4F4F6] leading-snug">
                      {evt.title}
                    </h3>

                    <div className="space-y-1 text-xs text-[#A1A1AA]">
                      <div className="flex items-center gap-1.5">
                        {evt.mode === 'In-Person' ? (
                          <MapPin className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                        ) : (
                          <Monitor className="w-3.5 h-3.5 text-[#F43F5E] shrink-0" />
                        )}
                        <span className="truncate">{evt.organizingClub}</span>
                      </div>
                      <div className="flex items-center gap-1.5 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                        <span>
                          {formatEventDateRange(evt.date, evt.endDate)} · {evt.time}
                        </span>
                      </div>
                      {evt.registrationDeadline && (
                        <div className="text-[11px] text-[#F59E0B] tabular-nums">
                          Registration Deadline: {evt.registrationDeadline}
                        </div>
                      )}
                    </div>

                    {(canRegister || canGuidelines) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {canRegister && (
                          <a
                            href={evt.registerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-3.5 py-1 rounded-full text-xs font-semibold text-white bg-[#F43F5E]/90 hover:bg-[#F43F5E] transition-colors"
                          >
                            <span>Register</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {canGuidelines && (
                          <a
                            href={evt.guidelinesUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-3.5 py-1 rounded-full text-xs font-medium text-[#F4F4F6] bg-[#131318] border border-[#262630] hover:border-[#F59E0B] transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#F59E0B]" />
                            <span>Guidelines</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {selectedDayDeadlines.length > 0 && (
                <div className="pt-3 border-t border-[#262630] space-y-2">
                  <div className="font-sans text-xs font-medium text-[#F59E0B]">
                    Registration Deadlines Due
                  </div>
                  {selectedDayDeadlines.map((evt) => (
                    <button
                      key={`dl-${evt.id}`}
                      type="button"
                      onClick={() => onSelectEvent(evt)}
                      className="w-full text-left p-3 bg-[#0A0A0C] border border-[#F59E0B]/30 rounded-2xl text-xs text-[#F4F4F6] hover:border-[#F59E0B] transition-colors"
                    >
                      <span className="font-display font-semibold text-sm text-[#F4F4F6]">
                        {evt.title}
                      </span>
                      <span className="block text-xs text-[#A1A1AA] mt-0.5">
                        {evt.organizingClub} · Fee: {evt.fee}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
