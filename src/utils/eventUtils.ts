import {
  CampusEvent,
  EventMode,
  EventStatus,
  EventTracking,
  EventType,
  FeeType,
} from '../types/evegallery';
import { isEventCompleted } from './timezone';

export interface EventFilterCriteria {
  searchQuery?: string;
  selectedClub?: string;
  selectedType?: EventType | 'ALL';
  modeFilter?: EventMode | 'ALL';
  statusFilter?: 'ALL' | 'Upcoming' | 'Completed';
  onlyFree?: boolean;
  onlyRegistered?: boolean;
  onlyAttended?: boolean;
}

export function formatFeePill(feeType: FeeType, feeAmountNRs: number | null): string {
  if (feeType === 'free') return 'Free';
  if (feeType === 'paid') {
    if (feeAmountNRs !== null && Number.isFinite(feeAmountNRs) && feeAmountNRs >= 0) {
      return `NRs. ${Math.round(feeAmountNRs)}`;
    }
    return 'NRs. 0';
  }
  return '---';
}

export function classifyFeeDisplay(fee: string): {
  kind: FeeType;
  label: string;
} {
  const trimmed = (fee ?? '').trim();
  if (!trimmed || trimmed === '---') {
    return { kind: 'unspecified', label: '---' };
  }
  if (trimmed.toLowerCase() === 'free') {
    return { kind: 'free', label: 'Free' };
  }
  return { kind: 'paid', label: trimmed };
}

export function filterCampusEvents(
  events: CampusEvent[],
  criteria: EventFilterCriteria,
  todayDateStr: string,
  isAdmin = false,
  trackingMap: Record<string, EventTracking> = {}
): CampusEvent[] {
  const q = (criteria.searchQuery ?? '').trim().toLowerCase();
  const club = criteria.selectedClub ?? 'ALL';
  const type = criteria.selectedType ?? 'ALL';
  const mode = criteria.modeFilter ?? 'ALL';
  const status = criteria.statusFilter ?? 'ALL';

  return events.filter((evt) => {
    if (q) {
      const matchTitle = evt.title.toLowerCase().includes(q);
      const matchClub = evt.organizingClub.toLowerCase().includes(q);
      const matchVenue = (evt.venue ?? '').toLowerCase().includes(q);
      if (!matchTitle && !matchClub && !matchVenue) return false;
    }

    if (club !== 'ALL' && evt.organizingClub !== club) return false;
    if (type !== 'ALL' && evt.eventType !== type) return false;
    if (mode !== 'ALL' && evt.mode !== mode) return false;
    if (criteria.onlyFree && classifyFeeDisplay(evt.fee).kind !== 'free') return false;

    const completed = isEventCompleted(evt.date, evt.endDate, todayDateStr);
    if (status === 'Upcoming' && completed) return false;
    if (status === 'Completed' && !completed) return false;

    if (isAdmin) {
      const track = trackingMap[evt.id];
      if (criteria.onlyRegistered && !track?.registered) return false;
      if (criteria.onlyAttended && !track?.attended) return false;
    }

    return true;
  });
}

export function transitionEventStatus(
  events: CampusEvent[],
  eventId: string,
  nextStatus: EventStatus
): CampusEvent[] {
  if (nextStatus === 'rejected') {
    return events.filter((evt) => evt.id !== eventId);
  }
  return events.map((evt) =>
    evt.id === eventId ? { ...evt, status: nextStatus } : evt
  );
}
