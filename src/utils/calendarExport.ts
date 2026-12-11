import { CampusEvent } from '../types/evegallery';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function parseSingleClock(token: string): { hour: number; minute: number } | null {
  const match = token.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? '0');
  const meridiem = match[3]?.toUpperCase();
  if (Number.isNaN(hour) || Number.isNaN(minute) || minute > 59) return null;

  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  if (hour > 23) return null;
  return { hour, minute };
}

function parseEventTimeRange(timeStr: string): {
  hasTime: boolean;
  startHour: number;
  startMin: number;
  endHour: number;
  endMin: number;
} {
  const cleaned = (timeStr ?? '').trim();
  const parts = cleaned.split(/\s*[–—-]\s*|\s+to\s+/i).filter(Boolean);
  const startParsed = parts[0] ? parseSingleClock(parts[0]) : null;
  if (!startParsed) {
    return { hasTime: false, startHour: 9, startMin: 0, endHour: 17, endMin: 0 };
  }

  const endParsed = parts[1] ? parseSingleClock(parts[1]) : null;
  if (endParsed) {
    return {
      hasTime: true,
      startHour: startParsed.hour,
      startMin: startParsed.minute,
      endHour: endParsed.hour,
      endMin: endParsed.minute,
    };
  }

  const endHour = Math.min(23, startParsed.hour + 2);
  return {
    hasTime: true,
    startHour: startParsed.hour,
    startMin: startParsed.minute,
    endHour,
    endMin: startParsed.minute,
  };
}

function toCompactYmd(ymd: string): string {
  return ymd.replace(/-/g, '');
}

function buildEventDescriptionText(event: CampusEvent): string {
  const lines: string[] = [
    `Organizer: ${event.organizingClub}`,
    `Category: ${event.eventType} (${event.mode})`,
    `Fee: ${event.fee || '---'}`,
  ];
  if (event.venue) lines.push(`Venue: ${event.venue}`);
  if (event.registrationDeadline) {
    lines.push(`Registration Deadline: ${event.registrationDeadline}`);
  }
  if (event.registerUrl) lines.push(`Register: ${event.registerUrl}`);
  if (event.guidelinesUrl) lines.push(`Guidelines: ${event.guidelinesUrl}`);
  if (event.notes || event.description) {
    lines.push('', event.notes || event.description || '');
  }
  return lines.join('\n');
}

export function buildGoogleCalendarUrl(
  event: CampusEvent,
  timeZone = 'Asia/Kathmandu'
): string {
  const startYmd = /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? event.date : '2026-12-15';
  const endYmd =
    event.endDate && /^\d{4}-\d{2}-\d{2}$/.test(event.endDate)
      ? event.endDate
      : startYmd;

  const parsedTime = parseEventTimeRange(event.time);
  let datesParam: string;
  if (parsedTime.hasTime) {
    const startStamp = `${toCompactYmd(startYmd)}T${pad2(parsedTime.startHour)}${pad2(
      parsedTime.startMin
    )}00`;
    const effectiveEndYmd =
      endYmd === startYmd &&
      (parsedTime.endHour < parsedTime.startHour ||
        (parsedTime.endHour === parsedTime.startHour &&
          parsedTime.endMin <= parsedTime.startMin))
        ? addDaysYmd(endYmd, 1)
        : endYmd;
    const endStamp = `${toCompactYmd(effectiveEndYmd)}T${pad2(parsedTime.endHour)}${pad2(
      parsedTime.endMin
    )}00`;
    datesParam = `${startStamp}/${endStamp}`;
  } else {
    datesParam = `${toCompactYmd(startYmd)}/${toCompactYmd(addDaysYmd(endYmd, 1))}`;
  }

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: datesParam,
    ctz: timeZone,
    location: event.venue || event.mode,
    details: buildEventDescriptionText(event),
  });

  return `https://www.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function generateIcsContent(
  event: CampusEvent,
  timeZone = 'Asia/Kathmandu'
): string {
  const startYmd = /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? event.date : '2026-12-15';
  const endYmd =
    event.endDate && /^\d{4}-\d{2}-\d{2}$/.test(event.endDate)
      ? event.endDate
      : startYmd;
  const parsedTime = parseEventTimeRange(event.time);
  const dtStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  let dtStartLine: string;
  let dtEndLine: string;

  if (parsedTime.hasTime) {
    const startStamp = `${toCompactYmd(startYmd)}T${pad2(parsedTime.startHour)}${pad2(
      parsedTime.startMin
    )}00`;
    const effectiveEndYmd =
      endYmd === startYmd &&
      (parsedTime.endHour < parsedTime.startHour ||
        (parsedTime.endHour === parsedTime.startHour &&
          parsedTime.endMin <= parsedTime.startMin))
        ? addDaysYmd(endYmd, 1)
        : endYmd;
    const endStamp = `${toCompactYmd(effectiveEndYmd)}T${pad2(parsedTime.endHour)}${pad2(
      parsedTime.endMin
    )}00`;
    dtStartLine = `DTSTART;TZID=${timeZone}:${startStamp}`;
    dtEndLine = `DTEND;TZID=${timeZone}:${endStamp}`;
  } else {
    dtStartLine = `DTSTART;VALUE=DATE:${toCompactYmd(startYmd)}`;
    dtEndLine = `DTEND;VALUE=DATE:${toCompactYmd(addDaysYmd(endYmd, 1))}`;
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EveGallery//Campus Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@evegallery.app`,
    `DTSTAMP:${dtStamp}`,
    dtStartLine,
    dtEndLine,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `LOCATION:${escapeIcsText(event.venue || event.mode)}`,
    `DESCRIPTION:${escapeIcsText(buildEventDescriptionText(event))}`,
    ...(event.registerUrl ? [`URL:${event.registerUrl}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return lines.join('\r\n');
}

export function downloadEventIcs(event: CampusEvent, timeZone = 'Asia/Kathmandu'): void {
  const ics = generateIcsContent(event, timeZone);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug || 'event'}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildShareableEventUrl(eventId: string): string {
  if (typeof window === 'undefined') return `/event/${encodeURIComponent(eventId)}`;
  return `${window.location.origin}/event/${encodeURIComponent(eventId)}`;
}

export interface DeadlineStatusInfo {
  isValid: boolean;
  daysRemaining: number;
  isUrgent72h: boolean;
  isUpcoming: boolean;
  isPast: boolean;
  badgeLabel: string;
}

export function getDeadlineStatus(
  deadline: string | undefined,
  todayDateStr: string
): DeadlineStatusInfo {
  const trimmed = (deadline ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || !/^\d{4}-\d{2}-\d{2}$/.test(todayDateStr)) {
    return {
      isValid: false,
      daysRemaining: Number.POSITIVE_INFINITY,
      isUrgent72h: false,
      isUpcoming: false,
      isPast: false,
      badgeLabel: trimmed || 'Open',
    };
  }

  const [dy, dm, dd] = trimmed.split('-').map(Number);
  const [ty, tm, td] = todayDateStr.split('-').map(Number);
  const deadlineUtc = Date.UTC(dy, dm - 1, dd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const daysRemaining = Math.round((deadlineUtc - todayUtc) / 86_400_000);

  if (daysRemaining < 0) {
    return {
      isValid: true,
      daysRemaining,
      isUrgent72h: false,
      isUpcoming: false,
      isPast: true,
      badgeLabel: 'Closed',
    };
  }
  if (daysRemaining === 0) {
    return {
      isValid: true,
      daysRemaining,
      isUrgent72h: true,
      isUpcoming: true,
      isPast: false,
      badgeLabel: 'Closes Today (<= 24h)',
    };
  }
  if (daysRemaining === 1) {
    return {
      isValid: true,
      daysRemaining,
      isUrgent72h: true,
      isUpcoming: true,
      isPast: false,
      badgeLabel: 'Closes Tomorrow (<= 48h)',
    };
  }
  if (daysRemaining <= 3) {
    return {
      isValid: true,
      daysRemaining,
      isUrgent72h: true,
      isUpcoming: true,
      isPast: false,
      badgeLabel: `Closes in ${daysRemaining}d (<= 72h)`,
    };
  }
  return {
    isValid: true,
    daysRemaining,
    isUrgent72h: false,
    isUpcoming: true,
    isPast: false,
    badgeLabel: `Due in ${daysRemaining} days`,
  };
}
