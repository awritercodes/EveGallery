import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Download,
  Link2,
  MapPin,
  Maximize2,
  Monitor,
  X,
} from 'lucide-react';
import { CampusEvent, ClubLogoRecord } from '../types/evegallery';
import {
  buildGoogleCalendarUrl,
  buildShareableEventUrl,
  downloadEventIcs,
} from '../utils/calendarExport';
import {
  findClubLogosForOrganizerName,
  resolveClubLogoSrc,
} from '../utils/svgLogoUtils';
import { formatEventDateRange, formatShortDate } from '../utils/timezone';

interface EventDetailModalProps {
  event: CampusEvent | null;
  completed: boolean;
  timezone?: string;
  clubLogos?: ClubLogoRecord[];
  onClose: () => void;
}

export const EventDetailModal: React.FC<EventDetailModalProps> = ({
  event,
  completed,
  timezone = 'Asia/Kathmandu',
  clubLogos = [],
  onClose,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [posterZoomed, setPosterZoomed] = useState(false);

  useEffect(() => {
    setPosterZoomed(false);
    setCopiedLink(false);
  }, [event?.id]);

  useEffect(() => {
    if (!event) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (posterZoomed) {
          setPosterZoomed(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [event, posterZoomed, onClose]);

  if (!event) return null;

  const isInPerson = event.mode === 'In-Person';
  const isFree = event.fee.trim().toLowerCase() === 'free';
  const isDash = event.fee.trim() === '---' || event.fee.trim() === '';
  const shareUrl = buildShareableEventUrl(event.id);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={event.title}
    >
      <div
        className="relative w-full max-w-2xl bg-[#131318] border border-[#262630] rounded-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[#262630]">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#A1A1AA]">
            <span
              className={`px-2.5 py-0.5 rounded-full border ${
                completed
                  ? 'bg-[#71717A]/15 text-[#A1A1AA] border-[#71717A]/35'
                  : 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
              }`}
            >
              {completed ? 'Completed' : 'Approaching'}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#0A0A0C] border border-[#262630] text-[#F4F4F6]">
              {event.eventType}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full border ${
                isInPerson
                  ? 'bg-[#F59E0B]/10 text-[#FBBF24] border-[#F59E0B]/30'
                  : 'bg-[#F43F5E]/10 text-[#FDA4AF] border-[#F43F5E]/30'
              }`}
            >
              {event.mode}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event details"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center p-2 text-[#A1A1AA] hover:text-white rounded-full hover:bg-[#262630] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          <div className="flex flex-col sm:flex-row gap-6">
            {event.posterUrl && (
              <div className="sm:w-48 shrink-0">
                <button
                  type="button"
                  onClick={() => setPosterZoomed(true)}
                  aria-label="View full-resolution poster"
                  className="group relative w-full block rounded-2xl overflow-hidden border border-[#262630] hover:border-[#F59E0B] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
                >
                  <img
                    src={event.posterUrl}
                    alt={`${event.title} poster`}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[3/4] object-cover"
                  />
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/75 border border-white/15 text-[10px] font-medium text-white opacity-90 group-hover:opacity-100">
                    <Maximize2 className="w-3 h-3 text-[#F59E0B]" />
                    <span>Zoom</span>
                  </span>
                </button>
              </div>
            )}

            <div className="flex-1 space-y-3">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F4F6] leading-tight">
                {event.title}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {findClubLogosForOrganizerName(event.organizingClub, clubLogos).map(
                  (logo) => {
                    const src = resolveClubLogoSrc(logo);
                    return src ? (
                      <span
                        key={logo.id}
                        className="w-7 h-7 rounded-lg bg-[#0A0A0C] border border-[#262630] p-0.5 inline-flex items-center justify-center shrink-0 overflow-hidden"
                        title={logo.clubName}
                      >
                        <img
                          src={src}
                          alt={logo.clubName}
                          className="w-full h-full object-contain"
                        />
                      </span>
                    ) : null;
                  }
                )}
                <p className="text-sm font-medium text-[#F59E0B]">
                  {event.organizingClub}
                </p>
              </div>

              <div className="space-y-2 pt-1 text-xs text-[#F4F4F6] tabular-nums">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#F59E0B] shrink-0" />
                  <span>{formatEventDateRange(event.date, event.endDate)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#F43F5E] shrink-0" />
                  <span>{event.time}</span>
                </div>
                {event.venue && (
                  <div className="flex items-center gap-2 text-[#A1A1AA]">
                    {isInPerson ? (
                      <MapPin className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    ) : (
                      <Monitor className="w-4 h-4 text-[#F43F5E] shrink-0" />
                    )}
                    <span>{event.venue}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 text-xs tabular-nums">
                <span
                  className={`px-3 py-1 rounded-full border font-semibold ${
                    isFree
                      ? 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35'
                      : isDash
                        ? 'bg-[#71717A]/15 text-[#A1A1AA] border-[#71717A]/35'
                        : 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                  }`}
                >
                  Fee: {event.fee || '---'}
                </span>
                {event.registrationDeadline && (
                  <span className="px-3 py-1 bg-[#0A0A0C] border border-[#262630] rounded-full text-[#F4F4F6]">
                    Reg Deadline: {formatShortDate(event.registrationDeadline)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {(event.description || event.notes) && (
            <div className="pt-4 border-t border-[#262630] space-y-2">
              <h3 className="font-mona text-sm font-bold tracking-[-0.02em] text-[#F4F4F6]">
                Event Overview & Notes
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed whitespace-pre-wrap">
                {event.notes || event.description}
              </p>
            </div>
          )}

          {/* Action Bar: Register / Guidelines + Google Calendar / .ics / Copy Link */}
          <div className="pt-4 border-t border-[#262630] space-y-3">
            {(event.registerUrl || event.guidelinesUrl) && (
              <div className="flex flex-wrap items-center gap-2.5">
                {event.registerUrl && (
                  <a
                    href={event.registerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors"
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
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-[#FBBF24] bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors"
                  >
                    <span>Guidelines</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={buildGoogleCalendarUrl(event, timezone)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-[#F4F4F6] bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors"
              >
                <CalendarPlus className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Google Calendar</span>
              </a>

              <button
                type="button"
                onClick={() => downloadEventIcs(event, timezone)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-[#F4F4F6] bg-[#0A0A0C] border border-[#262630] hover:border-[#3F3F4E] rounded-full transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#A1A1AA]" />
                <span>Download .ics</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                  copiedLink
                    ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#34D399]'
                    : 'bg-[#0A0A0C] border-[#262630] hover:border-[#F43F5E] text-[#F4F4F6]'
                }`}
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Link2 className="w-3.5 h-3.5 text-[#F43F5E]" />
                )}
                <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Poster Zoom Overlay */}
      {posterZoomed && event.posterUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/95 flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setPosterZoomed(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label={`${event.title} full poster`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPosterZoomed(false);
            }}
            aria-label="Close full poster"
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-[#131318] border border-[#262630] text-white hover:border-[#F59E0B]"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={event.posterUrl}
            alt={`${event.title} full poster`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[90vh] object-contain rounded-2xl border border-[#262630] shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
