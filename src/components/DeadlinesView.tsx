import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  ArrowUpRight,
  CalendarPlus,
  Download,
  MapPin,
  Monitor,
} from 'lucide-react';
import { CampusEvent } from '../types/evegallery';
import {
  buildGoogleCalendarUrl,
  downloadEventIcs,
  getDeadlineStatus,
} from '../utils/calendarExport';
import { classifyFeeDisplay } from '../utils/eventUtils';
import { formatEventDateRange, formatShortDate, ZonedNow } from '../utils/timezone';

interface DeadlinesViewProps {
  events: CampusEvent[];
  zonedNow: ZonedNow;
  timezone: string;
  onSelectEvent: (event: CampusEvent) => void;
}

export const DeadlinesView: React.FC<DeadlinesViewProps> = ({
  events,
  zonedNow,
  timezone,
  onSelectEvent,
}) => {
  const [onlyWithin72h, setOnlyWithin72h] = useState(false);

  const deadlineEntries = useMemo(() => {
    return events
      .filter((evt) => Boolean(evt.registrationDeadline))
      .map((evt) => ({
        event: evt,
        status: getDeadlineStatus(evt.registrationDeadline, zonedNow.dateStr),
      }))
      .filter((item) => item.status.isValid && item.status.isUpcoming)
      .sort((a, b) => {
        const cmp = (a.event.registrationDeadline ?? '').localeCompare(
          b.event.registrationDeadline ?? ''
        );
        return cmp !== 0 ? cmp : a.event.date.localeCompare(b.event.date);
      });
  }, [events, zonedNow.dateStr]);

  const urgentCount = useMemo(
    () => deadlineEntries.filter((item) => item.status.isUrgent72h).length,
    [deadlineEntries]
  );

  const visibleEntries = useMemo(() => {
    if (!onlyWithin72h) return deadlineEntries;
    return deadlineEntries.filter((item) => item.status.isUrgent72h);
  }, [deadlineEntries, onlyWithin72h]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-20 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#262630] pb-6">
        <div>
          <h1 className="font-mona text-3xl sm:text-5xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            Deadlines
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-2xl">
            Closing Soon Radar tracking upcoming registration cutoffs sorted earliest first, with
            urgent alerts for deadlines within 72 hours.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyWithin72h(false)}
            className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              !onlyWithin72h
                ? 'bg-[#F4F4F6] border-[#F4F4F6] text-[#0A0A0C]'
                : 'bg-[#131318] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6]'
            }`}
          >
            All Upcoming ({deadlineEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setOnlyWithin72h(true)}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              onlyWithin72h
                ? 'bg-[#F43F5E] border-[#F43F5E] text-white'
                : 'bg-[#131318] border-[#F43F5E]/40 text-[#FDA4AF] hover:border-[#F43F5E]'
            }`}
          >
            <AlarmClock className="w-3.5 h-3.5" />
            <span>Within 72 Hours ({urgentCount})</span>
          </button>
        </div>
      </div>

      {visibleEntries.length === 0 ? (
        <div className="bg-[#131318] border border-[#262630] rounded-2xl p-12 text-center space-y-3">
          <AlarmClock className="w-8 h-8 text-[#71717A] mx-auto" />
          <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            No Closing Deadlines Found
          </h2>
          <p className="text-xs text-[#A1A1AA]">
            {onlyWithin72h
              ? 'No event registration deadlines close within the next 72 hours.'
              : 'All upcoming events either have open registration or have passed their cutoff date.'}
          </p>
          {onlyWithin72h && deadlineEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setOnlyWithin72h(false)}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#1E1E26] hover:bg-[#262630] text-xs font-semibold text-[#F4F4F6]"
            >
              Show All Upcoming ({deadlineEntries.length})
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleEntries.map(({ event, status }) => {
            const isInPerson = event.mode === 'In-Person';
            const feeInfo = classifyFeeDisplay(event.fee);

            return (
              <article
                key={event.id}
                onClick={() => onSelectEvent(event)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectEvent(event);
                  }
                }}
                className={`bg-[#131318] rounded-2xl p-5 border cursor-pointer transition-all flex flex-col justify-between gap-4 ${
                  status.isUrgent72h
                    ? 'border-[#F43F5E]/55 hover:border-[#F43F5E] shadow-[0_0_24px_rgba(244,63,94,0.08)]'
                    : 'border-[#262630] hover:border-[#3F3F4E]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full font-semibold border ${
                        status.isUrgent72h
                          ? 'bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/40'
                          : 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                      }`}
                    >
                      <AlarmClock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {status.badgeLabel} · {formatShortDate(event.registrationDeadline)}
                      </span>
                    </span>

                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold border ${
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

                  <h2 className="font-display text-xl font-bold text-[#F4F4F6] leading-snug">
                    {event.title}
                  </h2>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A1A1AA] tabular-nums">
                    <span className="font-medium text-[#E4E4E7]">{event.organizingClub}</span>
                    <span aria-hidden="true">·</span>
                    <span>Event: {formatEventDateRange(event.date, event.endDate)}</span>
                    {event.venue && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          {isInPerson ? (
                            <MapPin className="w-3.5 h-3.5 text-[#F59E0B]" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5 text-[#F43F5E]" />
                          )}
                          <span>{event.venue}</span>
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#262630]/80"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={buildGoogleCalendarUrl(event, timezone)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1 rounded-full bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] text-xs font-medium text-[#F4F4F6]"
                    >
                      <CalendarPlus className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Google Cal</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => downloadEventIcs(event, timezone)}
                      className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1 rounded-full bg-[#0A0A0C] border border-[#262630] hover:border-[#3F3F4E] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.ics</span>
                    </button>
                  </div>

                  {event.registerUrl && (
                    <a
                      href={event.registerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 min-h-[34px] px-3.5 py-1 rounded-full bg-[#F43F5E] hover:bg-[#E11D48] text-xs font-semibold text-white"
                    >
                      <span>Register</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
