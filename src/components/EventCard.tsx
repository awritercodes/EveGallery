import React, { useState } from 'react';
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  Download,
  MapPin,
  Monitor,
  Share2,
} from 'lucide-react';
import { CampusEvent, EventTracking } from '../types/evegallery';
import {
  buildGoogleCalendarUrl,
  buildShareableEventUrl,
  downloadEventIcs,
} from '../utils/calendarExport';
import { formatEventDateRange, formatShortDate } from '../utils/timezone';

interface EventCardProps {
  event: CampusEvent;
  completed: boolean;
  canTrack: boolean;
  tracking?: EventTracking;
  timezone?: string;
  onToggleTracking: (eventId: string, field: 'registered' | 'attended', nextValue: boolean) => void;
  onSelectEvent: (event: CampusEvent) => void;
  align?: 'left' | 'right';
}

const EVENT_TYPE_STYLES: Record<string, string> = {
  Hackathon: 'bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/35',
  Seminar: 'bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/35',
  Workshop: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  Competition: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
  Cultural: 'bg-[#10B981]/15 text-emerald-300 border-[#10B981]/35',
  Other: 'bg-[#71717A]/15 text-[#A1A1AA] border-[#71717A]/35',
};

export const EventCard: React.FC<EventCardProps> = ({
  event,
  completed,
  canTrack,
  tracking,
  timezone = 'Asia/Kathmandu',
  onToggleTracking,
  onSelectEvent,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const isInPerson = event.mode === 'In-Person';
  const typeBadgeClass = EVENT_TYPE_STYLES[event.eventType] ?? EVENT_TYPE_STYLES.Other;
  const dateRange = formatEventDateRange(event.date, event.endDate);
  const regDeadline = formatShortDate(event.registrationDeadline);

  const feeNormalized = event.fee.trim();
  const isFree = feeNormalized.toLowerCase() === 'free';
  const isDash = feeNormalized === '---' || feeNormalized === '';

  const handleCopyShareLink = async () => {
    const shareUrl = buildShareableEventUrl(event.id);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onSelectEvent(event);
    }
  };

  return (
    <article
      onClick={() => onSelectEvent(event)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectEvent(event);
        }
      }}
      className={`group relative bg-[#131318] border border-[#262630] hover:border-[#3F3F4E] rounded-2xl p-4 sm:p-5 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
        completed
          ? 'opacity-80 hover:opacity-100'
          : isInPerson
            ? 'hover:shadow-[0_0_28px_rgba(245,158,11,0.08)]'
            : 'hover:shadow-[0_0_28px_rgba(244,63,94,0.08)]'
      }`}
    >
      {/* Mobile-only Top Track Pill Badge (< 768px) */}
      <div className="md:hidden mb-2.5">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
            isInPerson
              ? 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
              : 'bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/35'
          }`}
        >
          {isInPerson ? (
            <MapPin className="w-3 h-3 shrink-0" />
          ) : (
            <Monitor className="w-3 h-3 shrink-0" />
          )}
          <span>{isInPerson ? 'Campus / In-Person' : 'Online / Virtual'}</span>
        </span>
      </div>

      {/* Top Row: Inter Dates/Time + Status/Type/Fee Pills */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3 mb-3">
        <div className="space-y-0.5">
          <div className="font-sans text-xs font-semibold text-[#F4F4F6] tabular-nums">
            {dateRange}
          </div>
          <div className="font-sans text-xs text-[#A1A1AA] tabular-nums">
            {event.time}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-medium border rounded-full ${typeBadgeClass}`}
          >
            {event.eventType}
          </span>
          <span
            className={`inline-flex items-center px-2.5 py-0.5 font-sans text-[11px] font-semibold border rounded-full tabular-nums ${
              isFree
                ? 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35'
                : isDash
                  ? 'bg-[#71717A]/15 text-[#A1A1AA] border-[#71717A]/35'
                  : 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
            }`}
          >
            {feeNormalized || '---'}
          </span>
        </div>
      </div>

      {/* Event Name in Bricolage Grotesque Title Case */}
      <h3 className="font-display text-lg sm:text-[22px] font-bold text-[#F4F4F6] leading-snug mb-1.5 group-hover:text-white transition-colors">
        {event.title}
      </h3>

      {/* Organizing Club + Mode/Venue */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A1A1AA] mb-4">
        <span className="font-medium text-[#E4E4E7]">{event.organizingClub}</span>
        {event.venue && (
          <>
            <span aria-hidden="true" className="text-[#71717A]">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-[#A1A1AA]">
              {isInPerson ? (
                <MapPin className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
              ) : (
                <Monitor className="w-3.5 h-3.5 text-[#F43F5E] shrink-0" />
              )}
              <span>{event.venue}</span>
            </span>
          </>
        )}
      </div>

      {/* Registration Deadline & External Pill Links */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 pt-3 border-t border-[#262630]/80">
        <div className="font-sans text-xs text-[#A1A1AA] tabular-nums">
          {regDeadline ? (
            <span>
              Reg Deadline: <strong className="text-[#F4F4F6] font-medium">{regDeadline}</strong>
            </span>
          ) : (
            <span>Reg Deadline: Open</span>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5 sm:gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          {event.registerUrl && (
            <a
              href={event.registerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 min-h-[34px] sm:min-h-0 px-3 py-1 rounded-full text-xs font-semibold text-white bg-[#F43F5E]/90 hover:bg-[#F43F5E] transition-colors whitespace-nowrap"
            >
              <span>Register</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          )}
          {event.guidelinesUrl && (
            <a
              href={event.guidelinesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 min-h-[34px] sm:min-h-0 px-3 py-1 rounded-full text-xs font-semibold text-[#FBBF24] bg-[#F59E0B]/10 border border-[#F59E0B]/35 hover:bg-[#F59E0B]/20 transition-colors whitespace-nowrap"
            >
              <span>Guidelines</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Calendar Export & Share Strip */}
      <div
        className="mt-2.5 pt-2.5 border-t border-[#262630]/50 flex flex-wrap items-center justify-between gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href={buildGoogleCalendarUrl(event, timezone)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-0.5 rounded-full bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors whitespace-nowrap"
          >
            <CalendarPlus className="w-3 h-3 text-[#F59E0B]" />
            <span>Google Calendar</span>
          </a>
          <button
            type="button"
            onClick={() => downloadEventIcs(event, timezone)}
            className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-0.5 rounded-full bg-[#0A0A0C] border border-[#262630] hover:border-[#3F3F4E] text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            <span>.ics</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyShareLink()}
          aria-label={`Copy shareable link for ${event.title}`}
          className={`inline-flex items-center gap-1 min-h-[30px] px-2.5 py-0.5 rounded-full border text-[11px] font-medium transition-colors whitespace-nowrap ${
            copiedLink
              ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#34D399]'
              : 'bg-[#0A0A0C] border-[#262630] hover:border-[#3F3F4E] text-[#A1A1AA] hover:text-[#F4F4F6]'
          }`}
        >
          {copiedLink ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
          <span>{copiedLink ? 'Copied Link' : 'Share'}</span>
        </button>
      </div>

      {/* Personal & Admin Tracking Checkboxes */}
      {canTrack && (
        <div
          className="mt-3.5 pt-3 border-t border-[#262630]/60 flex flex-wrap items-center gap-4"
          onClick={(e) => e.stopPropagation()}
        >
          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-[#F4F4F6] min-h-[36px] sm:min-h-0">
            <button
              type="button"
              role="checkbox"
              aria-checked={Boolean(tracking?.registered)}
              onClick={() =>
                onToggleTracking(event.id, 'registered', !tracking?.registered)
              }
              className={`w-5 h-5 sm:w-4 sm:h-4 rounded-full border flex items-center justify-center transition-colors ${
                tracking?.registered
                  ? 'bg-[#10B981] border-[#10B981] text-[#0A0A0C]'
                  : 'bg-[#0A0A0C] border-[#3F3F4E] hover:border-[#10B981]'
              }`}
            >
              {tracking?.registered && <Check className="w-3 h-3 stroke-[3]" />}
            </button>
            <span>Registered</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-[#F4F4F6] min-h-[36px] sm:min-h-0">
            <button
              type="button"
              role="checkbox"
              aria-checked={Boolean(tracking?.attended)}
              onClick={() =>
                onToggleTracking(event.id, 'attended', !tracking?.attended)
              }
              className={`w-5 h-5 sm:w-4 sm:h-4 rounded-full border flex items-center justify-center transition-colors ${
                tracking?.attended
                  ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0A0A0C]'
                  : 'bg-[#0A0A0C] border-[#3F3F4E] hover:border-[#F59E0B]'
              }`}
            >
              {tracking?.attended && <Check className="w-3 h-3 stroke-[3]" />}
            </button>
            <span>Attended</span>
          </label>
        </div>
      )}
    </article>
  );
};
