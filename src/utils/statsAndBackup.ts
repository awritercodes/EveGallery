import { CampusEvent, EventTracking, MemoryItem } from '../types/evegallery';
import { classifyFeeDisplay } from './eventUtils';

export interface CampusStatsSummary {
  attendedCount: number;
  registeredCount: number;
  totalFeesNRs: number;
  topClub: string | null;
  topClubCount: number;
}

export function parseFeeAmountNRs(fee: string): number {
  const classified = classifyFeeDisplay(fee);
  if (classified.kind !== 'paid') return 0;
  const match = fee.match(/(\d[\d,]*)/);
  if (!match) return 0;
  const parsed = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function computeCampusStats(
  events: CampusEvent[],
  trackingMap: Record<string, EventTracking>
): CampusStatsSummary {
  let attendedCount = 0;
  let registeredCount = 0;
  let totalFeesNRs = 0;

  const trackedClubCounts = new Map<string, number>();
  const allClubCounts = new Map<string, number>();

  for (const evt of events) {
    const club = evt.organizingClub.trim();
    if (club) {
      allClubCounts.set(club, (allClubCounts.get(club) ?? 0) + 1);
    }

    const track = trackingMap[evt.id];
    const isRegistered = Boolean(track?.registered);
    const isAttended = Boolean(track?.attended);

    if (isRegistered) registeredCount++;
    if (isAttended) attendedCount++;

    if (isRegistered || isAttended) {
      totalFeesNRs += parseFeeAmountNRs(evt.fee);
      if (club) {
        trackedClubCounts.set(club, (trackedClubCounts.get(club) ?? 0) + 1);
      }
    }
  }

  const targetClubMap = trackedClubCounts.size > 0 ? trackedClubCounts : allClubCounts;
  let topClub: string | null = null;
  let topClubCount = 0;
  targetClubMap.forEach((count, club) => {
    if (count > topClubCount) {
      topClub = club;
      topClubCount = count;
    }
  });

  return {
    attendedCount,
    registeredCount,
    totalFeesNRs,
    topClub,
    topClubCount,
  };
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildEventsCsv(events: CampusEvent[]): string {
  const headers = [
    'id',
    'title',
    'organizingClub',
    'eventType',
    'mode',
    'date',
    'endDate',
    'time',
    'registrationDeadline',
    'fee',
    'venue',
    'status',
    'registerUrl',
    'guidelinesUrl',
    'posterUrl',
    'notes',
  ];

  const rows = events.map((evt) =>
    [
      evt.id,
      evt.title,
      evt.organizingClub,
      evt.eventType,
      evt.mode,
      evt.date,
      evt.endDate ?? '',
      evt.time,
      evt.registrationDeadline ?? '',
      evt.fee,
      evt.venue ?? '',
      evt.status,
      evt.registerUrl ?? '',
      evt.guidelinesUrl ?? '',
      evt.posterUrl ?? '',
      evt.notes ?? evt.description ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\r\n');
}

export function buildMemoriesCsv(memories: MemoryItem[]): string {
  const headers = [
    'id',
    'eventId',
    'eventTitle',
    'organizingClub',
    'eventType',
    'eventDate',
    'visibility',
    'highlightMetric',
    'photographer',
    'caption',
    'imageUrls',
  ];

  const rows = memories.map((mem) =>
    [
      mem.id,
      mem.eventId ?? '',
      mem.eventTitle,
      mem.organizingClub,
      mem.eventType,
      mem.eventDate,
      mem.visibility,
      mem.highlightMetric ?? '',
      mem.photographer ?? '',
      mem.caption,
      (mem.imageUrls && mem.imageUrls.length > 0 ? mem.imageUrls : [mem.imageUrl])
        .filter(Boolean)
        .join(' | '),
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\r\n');
}

export function buildBackupJson(events: CampusEvent[], memories: MemoryItem[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      platform: 'EveGallery',
      counts: {
        events: events.length,
        memories: memories.length,
      },
      events,
      memories,
    },
    null,
    2
  );
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
