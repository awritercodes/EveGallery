export interface TimezoneOption {
  id: string;
  label: string;
  shortCode: string;
  offsetLabel: string;
}

export const TIMEZONE_OPTIONS: TimezoneOption[] = [
  { id: 'Asia/Kathmandu', label: 'Nepal Time', shortCode: 'NPT', offsetLabel: 'UTC+5:45' },
  { id: 'Asia/Kolkata', label: 'India Standard Time', shortCode: 'IST', offsetLabel: 'UTC+5:30' },
  { id: 'UTC', label: 'Coordinated Universal Time', shortCode: 'UTC', offsetLabel: 'UTC+0:00' },
  { id: 'America/New_York', label: 'Eastern Time', shortCode: 'ET', offsetLabel: 'UTC-5:00' },
  { id: 'America/Los_Angeles', label: 'Pacific Time', shortCode: 'PT', offsetLabel: 'UTC-8:00' },
  { id: 'Europe/London', label: 'London', shortCode: 'GMT', offsetLabel: 'UTC+0:00' },
  { id: 'Asia/Tokyo', label: 'Japan Standard Time', shortCode: 'JST', offsetLabel: 'UTC+9:00' },
];

export const DEFAULT_TIMEZONE = 'Asia/Kathmandu';

export interface ZonedNow {
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:mm:ss
  formattedClock: string; // e.g., 08:30 PM
  shortCode: string;
  secondsUntilMidnight: number;
}

export function getTimezoneMeta(timeZone: string): TimezoneOption {
  return TIMEZONE_OPTIONS.find((tz) => tz.id === timeZone) ?? TIMEZONE_OPTIONS[0];
}

export function getNowInTimezone(timeZone: string, now: Date = new Date()): ZonedNow {
  const partsFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = partsFormatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const hourNum = Number(map.hour === '24' ? '0' : map.hour);
  const minuteNum = Number(map.minute);
  const secondNum = Number(map.second);
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeStr = `${String(hourNum).padStart(2, '0')}:${map.minute}:${map.second}`;

  const clockFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const secondsElapsedToday = hourNum * 3600 + minuteNum * 60 + secondNum;
  const secondsUntilMidnight = Math.max(1, 86400 - secondsElapsedToday);

  return {
    dateStr,
    timeStr,
    formattedClock: clockFormatter.format(now),
    shortCode: getTimezoneMeta(timeZone).shortCode,
    secondsUntilMidnight,
  };
}

export function isEventCompleted(
  eventDate: string,
  endDate: string | undefined,
  todayDateStr: string
): boolean {
  const effectiveEnd = endDate && endDate.trim().length === 10 ? endDate : eventDate;
  return effectiveEnd < todayDateStr;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatEventDateRange(dateStr: string, endDateStr?: string): string {
  const parse = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    if (!y || !m || !d) return null;
    return { y, m, d };
  };

  const start = parse(dateStr);
  if (!start) return dateStr;

  const startMonth = MONTH_SHORT[start.m - 1] ?? '';
  if (!endDateStr || endDateStr === dateStr) {
    return `${startMonth} ${start.d}, ${start.y}`;
  }

  const end = parse(endDateStr);
  if (!end) return `${startMonth} ${start.d}, ${start.y}`;

  const endMonth = MONTH_SHORT[end.m - 1] ?? '';
  if (start.y === end.y && start.m === end.m) {
    return `${startMonth} ${start.d}–${end.d}, ${start.y}`;
  }
  if (start.y === end.y) {
    return `${startMonth} ${start.d} – ${endMonth} ${end.d}, ${start.y}`;
  }
  return `${startMonth} ${start.d}, ${start.y} – ${endMonth} ${end.d}, ${end.y}`;
}

export function formatShortDate(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateStr;
  return `${MONTH_SHORT[parts[1] - 1] ?? ''} ${parts[2]}`;
}
