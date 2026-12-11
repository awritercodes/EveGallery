export type EventType =
  | 'Hackathon'
  | 'Seminar'
  | 'Workshop'
  | 'Competition'
  | 'Cultural'
  | 'Other';

export type EventMode = 'In-Person' | 'Online';

export type EventStatus = 'approved' | 'pending_approval' | 'rejected';

export type FeeType = 'free' | 'paid' | 'unspecified';

export type MemoryVisibility = 'public' | 'private';

export type UserRole = 'visitor' | 'user' | 'admin' | 'superadmin';

export type AdminAssignableRole = 'admin' | 'superadmin';

export type OptionalTabKey =
  | 'posters'
  | 'clubs'
  | 'deadlines'
  | 'calendar'
  | 'memories';

export type ViewTab =
  | 'timeline'
  | 'posters'
  | 'clubs'
  | 'deadlines'
  | 'calendar'
  | 'memories'
  | 'settings'
  | 'profile';

export interface UserViewPreferences {
  visibleTabs: Record<OptionalTabKey, boolean>;
  showClosingSoonAlert: boolean;
  defaultTimezone: string;
  memoriesDarkCards: boolean;
  autoExtractPosters?: boolean;
}

export interface AppUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName?: string | null;
}

export interface CampusEvent {
  id: string;
  title: string;
  organizingClub: string;
  eventType: EventType;
  mode: EventMode;
  date: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  time: string;
  registrationDeadline?: string; // YYYY-MM-DD or short string
  fee: string;
  venue?: string;
  registerUrl?: string;
  guidelinesUrl?: string;
  posterUrl?: string;
  description?: string;
  notes?: string;
  status: EventStatus;
  createdBy: string;
  isDemoSeed?: boolean;
}

export interface EventTracking {
  eventId: string;
  registered: boolean;
  attended: boolean;
  notes?: string;
}

export interface MemoryItem {
  id: string;
  eventId?: string;
  eventTitle: string;
  organizingClub: string;
  eventType: EventType;
  eventDate: string;
  caption: string;
  imageUrl: string;
  imageUrls?: string[];
  visibility: MemoryVisibility;
  highlightMetric?: string;
  photographer?: string;
  createdBy: string;
  isDemoSeed?: boolean;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  displayName?: string;
  role: AdminAssignableRole;
  addedBy: string;
}

export interface ClubLogoRecord {
  id: string;
  clubName: string;
  aliases: string[];
  svgMarkup?: string;
  logoUrl?: string;
  visualDescription: string;
  isPreconfigured?: boolean;
  createdBy: string;
}

export interface LogoMatchCandidate {
  logoId: string;
  clubName: string;
  confidence: 'high' | 'medium' | 'low';
  score: number;
  matchedVia: 'vision' | 'visual-signature' | 'ocr-alias';
}

export interface ExtractedPosterResult {
  title: string;
  organizer: string;
  eventType: EventType;
  mode: EventMode;
  startDate: string;
  endDate: string;
  timeString: string;
  registrationDeadline: string;
  venue: string;
  feeType: FeeType;
  feeAmountNRs: number | null;
  registrationLink: string;
  guidelinesLink: string;
  notes: string;
  matchedLogoIds?: string[];
  matchedClubNames?: string[];
  logoConfidence?: 'high' | 'medium' | 'low';
  logoMatchCandidates?: LogoMatchCandidate[];
}

export const EVENT_TYPES: EventType[] = [
  'Hackathon',
  'Seminar',
  'Workshop',
  'Competition',
  'Cultural',
  'Other',
];

export const PRIMARY_ADMIN_EMAIL = 'lets.get.rusty.3@gmail.com';
