import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_CLUB_LOGOS } from '../data/seedClubLogos';
import { SEED_EVENTS, SEED_MEMORIES } from '../data/seedData';
import {
  CampusEvent,
  ClubLogoRecord,
  EVENT_TYPES,
  EventStatus,
  EventTracking,
  MemoryItem,
  PRIMARY_ADMIN_EMAIL,
  UserRole,
} from '../types/evegallery';
import { sanitizeSafeHttpUrl } from '../utils/linkExtractor';
import { sanitizeSvgMarkup } from '../utils/svgLogoUtils';

export interface MobileAuthContext {
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  role: UserRole;
  bearerToken: string | null;
}

export interface MobileSyncSnapshot {
  serverTime: string;
  timezone: 'Asia/Kathmandu';
  provider: 'supabase' | 'firebase' | 'local-sandbox';
  role: UserRole;
  uid: string | null;
  events: CampusEvent[];
  memories: MemoryItem[];
  clubLogos: ClubLogoRecord[];
  tracking: Record<string, EventTracking>;
}

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>;
    const projectId = String(raw.projectId ?? '').trim();
    const apiKey = String(raw.apiKey ?? '').trim();
    const firestoreDatabaseId = String(raw.firestoreDatabaseId ?? '(default)').trim();
    if (!projectId || !apiKey) return null;
    return { projectId, apiKey, firestoreDatabaseId };
  } catch {
    return null;
  }
}

function getSupabaseServerConfig(): { url: string; anonKey: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return null;
  return { url: url.replace(/\/+$/, ''), anonKey };
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() || null : null;
}

function trimToMax(val: unknown, max: number): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

export function validateMobileEventInput(
  raw: Record<string, unknown>,
  role: UserRole,
  uid: string | null
): {
  title: string;
  organizingClub: string;
  eventType: CampusEvent['eventType'];
  mode: CampusEvent['mode'];
  date: string;
  endDate?: string;
  time: string;
  registrationDeadline?: string;
  fee: string;
  venue?: string;
  registerUrl?: string;
  guidelinesUrl?: string;
  posterUrl?: string;
  description?: string;
  notes?: string;
  status: EventStatus;
  createdBy: string;
} {
  const title = trimToMax(raw.title, 140);
  if (title.length < 2) {
    throw new Error('Event title must be at least 2 characters.');
  }

  const organizingClub = trimToMax(raw.organizingClub, 100);
  if (organizingClub.length < 2) {
    throw new Error('Organizing club must be at least 2 characters.');
  }

  const rawType = String(raw.eventType ?? 'Other');
  const eventType = EVENT_TYPES.includes(rawType as CampusEvent['eventType'])
    ? (rawType as CampusEvent['eventType'])
    : 'Other';
  const mode: CampusEvent['mode'] = raw.mode === 'Online' ? 'Online' : 'In-Person';

  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const date = trimToMax(raw.date, 10);
  if (!datePattern.test(date)) {
    throw new Error('Start date must be formatted as YYYY-MM-DD.');
  }

  const rawEndDate = trimToMax(raw.endDate, 10);
  const endDate = rawEndDate && datePattern.test(rawEndDate) ? rawEndDate : undefined;

  const time = trimToMax(raw.time, 60) || 'TBD';
  const rawDeadline = trimToMax(raw.registrationDeadline, 20);
  const registrationDeadline =
    rawDeadline && datePattern.test(rawDeadline) ? rawDeadline : undefined;

  const fee = trimToMax(raw.fee, 40) || '---';
  const venue = trimToMax(raw.venue, 140) || undefined;
  const description = trimToMax(raw.description, 1200) || undefined;
  const notes = trimToMax(raw.notes, 2500) || undefined;

  const registerUrl = sanitizeSafeHttpUrl(String(raw.registerUrl ?? '')) ?? undefined;
  const guidelinesUrl = sanitizeSafeHttpUrl(String(raw.guidelinesUrl ?? '')) ?? undefined;

  const rawPoster = trimToMax(raw.posterUrl, 500);
  const posterUrl =
    rawPoster.startsWith('/uploads/') ||
    rawPoster.startsWith('/assets/') ||
    sanitizeSafeHttpUrl(rawPoster)
      ? rawPoster
      : undefined;

  const isPrivileged = role === 'admin' || role === 'superadmin';
  const requestedStatus = String(raw.status ?? '');
  const status: EventStatus =
    isPrivileged && requestedStatus === 'approved' ? 'approved' : 'pending_approval';

  return {
    title,
    organizingClub,
    eventType,
    mode,
    date,
    endDate,
    time,
    registrationDeadline,
    fee,
    venue,
    registerUrl,
    guidelinesUrl,
    posterUrl,
    description,
    notes,
    status,
    createdBy: uid || 'public_visitor',
  };
}

export function validateMobileTrackingInput(raw: Record<string, unknown>): {
  eventId: string;
  registered: boolean;
  attended: boolean;
  notes?: string;
} {
  const eventId = trimToMax(raw.eventId, 96);
  if (!eventId || !/^[a-zA-Z0-9_-]+$/.test(eventId)) {
    throw new Error('Valid eventId is required for tracking sync.');
  }
  return {
    eventId,
    registered: Boolean(raw.registered),
    attended: Boolean(raw.attended),
    notes: trimToMax(raw.notes, 500) || undefined,
  };
}

// ---------------------------------------------------------------------------
// Firestore REST Helpers (Zero IAM / Starter Tier compatible via Bearer Token)
// ---------------------------------------------------------------------------
type FirestoreValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreFields(fields?: Record<string, FirestoreValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function encodeFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof val === 'object' && val !== null && '__timestamp' in val) {
    return { timestampValue: String((val as { __timestamp: string }).__timestamp) };
  }
  return { stringValue: String(val) };
}

function encodeFirestoreDocument(obj: Record<string, unknown>): { fields: Record<string, FirestoreValue> } {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    fields[k] = encodeFirestoreValue(v);
  }
  return { fields };
}

function firestoreDocsBase(cfg: FirebaseAppletConfig): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents`;
}

async function resolveFirebaseAuth(
  cfg: FirebaseAppletConfig,
  bearerToken: string | null
): Promise<MobileAuthContext> {
  if (!bearerToken) {
    return { uid: null, email: null, emailVerified: false, role: 'visitor', bearerToken: null };
  }

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: bearerToken }),
    }
  );
  if (!lookupRes.ok) {
    throw new Error('Invalid or expired Firebase authentication token.');
  }
  const lookupJson = (await lookupRes.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const user = lookupJson.users?.[0];
  if (!user?.localId) {
    throw new Error('Unable to verify Firebase user identity.');
  }

  const uid = user.localId;
  const email = user.email ?? null;
  const emailVerified = Boolean(user.emailVerified);
  let role: UserRole = 'user';

  if (emailVerified && email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase()) {
    role = 'superadmin';
  } else if (emailVerified) {
    const adminDocRes = await fetch(`${firestoreDocsBase(cfg)}/admins/${encodeURIComponent(uid)}`, {
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    if (adminDocRes.ok) {
      const adminDoc = (await adminDocRes.json()) as { fields?: Record<string, FirestoreValue> };
      const parsed = decodeFirestoreFields(adminDoc.fields);
      role = parsed.role === 'superadmin' ? 'superadmin' : 'admin';
    }
  }

  return { uid, email, emailVerified, role, bearerToken };
}

async function runFirestoreQuery(
  cfg: FirebaseAppletConfig,
  collectionId: string,
  bearerToken: string | null,
  whereField?: { fieldPath: string; value: string },
  queryLimit = 150
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId }],
    limit: queryLimit,
  };
  if (whereField) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: whereField.fieldPath },
        op: 'EQUAL',
        value: { stringValue: whereField.value },
      },
    };
  }

  const res = await fetch(`${firestoreDocsBase(cfg)}:runQuery`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Firestore query failed (${res.status}): ${msg}`);
  }

  const rows = (await res.json()) as Array<{
    document?: { name?: string; fields?: Record<string, FirestoreValue> };
  }>;

  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const row of rows) {
    if (!row.document?.name) continue;
    const id = row.document.name.split('/').pop() || '';
    if (!id) continue;
    docs.push({ id, data: decodeFirestoreFields(row.document.fields) });
  }
  return docs;
}

function mapEventRecord(id: string, data: Record<string, unknown>): CampusEvent {
  return {
    id,
    title: String(data.title ?? ''),
    organizingClub: String(data.organizingClub ?? ''),
    eventType: EVENT_TYPES.includes(data.eventType as CampusEvent['eventType'])
      ? (data.eventType as CampusEvent['eventType'])
      : 'Other',
    mode: data.mode === 'Online' ? 'Online' : 'In-Person',
    date: String(data.date ?? ''),
    endDate: data.endDate ? String(data.endDate) : undefined,
    time: String(data.time ?? 'TBD'),
    registrationDeadline: data.registrationDeadline
      ? String(data.registrationDeadline)
      : undefined,
    fee: String(data.fee ?? '---'),
    venue: data.venue ? String(data.venue) : undefined,
    registerUrl: data.registerUrl ? String(data.registerUrl) : undefined,
    guidelinesUrl: data.guidelinesUrl ? String(data.guidelinesUrl) : undefined,
    posterUrl: data.posterUrl ? String(data.posterUrl) : undefined,
    description: data.description ? String(data.description) : undefined,
    notes: data.notes ? String(data.notes) : undefined,
    status: (data.status as EventStatus) ?? 'approved',
    createdBy: String(data.createdBy ?? ''),
  };
}

function mapMemoryRecord(id: string, data: Record<string, unknown>): MemoryItem {
  const rawUrls = Array.isArray(data.imageUrls)
    ? data.imageUrls.map((u) => String(u)).filter(Boolean)
    : [];
  const primary = String(data.imageUrl ?? '') || rawUrls[0] || '';
  return {
    id,
    eventId: data.eventId ? String(data.eventId) : undefined,
    eventTitle: String(data.eventTitle ?? ''),
    organizingClub: String(data.organizingClub ?? ''),
    eventType: EVENT_TYPES.includes(data.eventType as MemoryItem['eventType'])
      ? (data.eventType as MemoryItem['eventType'])
      : 'Other',
    eventDate: String(data.eventDate ?? ''),
    caption: String(data.caption ?? ''),
    imageUrl: primary,
    imageUrls: rawUrls.length > 0 ? rawUrls : primary ? [primary] : [],
    visibility: data.visibility === 'private' ? 'private' : 'public',
    highlightMetric: data.highlightMetric ? String(data.highlightMetric) : undefined,
    photographer: data.photographer ? String(data.photographer) : undefined,
    createdBy: String(data.createdBy ?? ''),
  };
}

function mapClubLogoRecord(id: string, data: Record<string, unknown>): ClubLogoRecord {
  return {
    id,
    clubName: String(data.clubName ?? ''),
    aliases: Array.isArray(data.aliases) ? data.aliases.map((a) => String(a)).filter(Boolean) : [],
    svgMarkup: data.svgMarkup ? String(data.svgMarkup) : undefined,
    logoUrl: data.logoUrl ? String(data.logoUrl) : undefined,
    visualDescription: String(data.visualDescription ?? ''),
    isPreconfigured: Boolean(data.isPreconfigured),
    createdBy: String(data.createdBy ?? ''),
  };
}

// ---------------------------------------------------------------------------
// Local Sandbox Store (Strictly Disabled in Production Builds)
// ---------------------------------------------------------------------------
const SANDBOX_STORE_PATH = path.resolve(process.cwd(), '.evegallery-mobile-sync.json');

interface LocalMobileStoreData {
  events: CampusEvent[];
  memories: MemoryItem[];
  clubLogos: ClubLogoRecord[];
  trackingByUser: Record<string, Record<string, EventTracking>>;
}

function readLocalMobileStore(): LocalMobileStoreData {
  if (fs.existsSync(SANDBOX_STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(SANDBOX_STORE_PATH, 'utf8')) as LocalMobileStoreData;
      if (Array.isArray(parsed.events) && Array.isArray(parsed.memories)) {
        return parsed;
      }
    } catch {
      // fall back to fresh seed store
    }
  }
  const initial: LocalMobileStoreData = {
    events: SEED_EVENTS.map((e, i) => ({
      ...e,
      id: `seed_evt_${i + 1}`,
      status: 'approved',
      createdBy: 'seed',
    })),
    memories: SEED_MEMORIES.map((m, i) => ({
      ...m,
      id: `seed_mem_${i + 1}`,
      createdBy: 'seed',
    })),
    clubLogos: SEED_CLUB_LOGOS.map((l) => ({
      ...l,
      createdBy: 'preconfigured',
    })),
    trackingByUser: {},
  };
  fs.writeFileSync(SANDBOX_STORE_PATH, JSON.stringify(initial, null, 2));
  return initial;
}

function writeLocalMobileStore(store: LocalMobileStoreData): void {
  fs.writeFileSync(SANDBOX_STORE_PATH, JSON.stringify(store, null, 2));
}

// ---------------------------------------------------------------------------
// Public Adapter Entry Points
// ---------------------------------------------------------------------------
export function detectMobileSyncProvider(forceSandboxHeader?: string): 'supabase' | 'firebase' | 'local-sandbox' {
  if (process.env.NODE_ENV !== 'production' && forceSandboxHeader === 'sandbox') {
    return 'local-sandbox';
  }
  if (getSupabaseServerConfig()) return 'supabase';
  if (loadFirebaseConfig()) return 'firebase';
  if (process.env.NODE_ENV !== 'production') return 'local-sandbox';
  throw new Error('No cloud database provider is configured on the server.');
}

export async function resolveMobileAuth(
  provider: 'supabase' | 'firebase' | 'local-sandbox',
  authHeader?: string
): Promise<MobileAuthContext> {
  const bearerToken = extractBearerToken(authHeader);

  if (provider === 'local-sandbox') {
    return {
      uid: bearerToken ? `sandbox_${crypto.createHash('sha256').update(bearerToken).digest('hex').slice(0, 12)}` : null,
      email: null,
      emailVerified: Boolean(bearerToken),
      role: 'visitor',
      bearerToken,
    };
  }

  if (provider === 'firebase') {
    const cfg = loadFirebaseConfig();
    if (!cfg) throw new Error('Firebase configuration missing.');
    return resolveFirebaseAuth(cfg, bearerToken);
  }

  // Supabase REST user verification
  const sb = getSupabaseServerConfig();
  if (!sb) throw new Error('Supabase configuration missing.');
  if (!bearerToken) {
    return { uid: null, email: null, emailVerified: false, role: 'visitor', bearerToken: null };
  }

  const userRes = await fetch(`${sb.url}/auth/v1/user`, {
    headers: {
      apikey: sb.anonKey,
      Authorization: `Bearer ${bearerToken}`,
    },
  });
  if (!userRes.ok) {
    throw new Error('Invalid or expired Supabase bearer token.');
  }
  const userJson = (await userRes.json()) as {
    id?: string;
    email?: string;
    email_confirmed_at?: string | null;
  };
  if (!userJson.id) {
    throw new Error('Unable to resolve authenticated Supabase user.');
  }

  const email = userJson.email ?? null;
  let role: UserRole =
    email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase() ? 'superadmin' : 'user';

  if (role !== 'superadmin') {
    const profRes = await fetch(
      `${sb.url}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(userJson.id)}`,
      {
        headers: {
          apikey: sb.anonKey,
          Authorization: `Bearer ${bearerToken}`,
        },
      }
    );
    if (profRes.ok) {
      const rows = (await profRes.json()) as Array<{ role?: string }>;
      if (rows[0]?.role === 'superadmin') role = 'superadmin';
      else if (rows[0]?.role === 'admin') role = 'admin';
    }
  }

  return {
    uid: userJson.id,
    email,
    emailVerified: Boolean(userJson.email_confirmed_at || email),
    role,
    bearerToken,
  };
}

export async function getMobileBootstrapSnapshot(
  provider: 'supabase' | 'firebase' | 'local-sandbox',
  auth: MobileAuthContext
): Promise<MobileSyncSnapshot> {
  const nowIso = new Date().toISOString();
  const isPrivileged = auth.role === 'admin' || auth.role === 'superadmin';

  if (provider === 'local-sandbox') {
    const store = readLocalMobileStore();
    const events = store.events.filter(
      (e) => e.status === 'approved' || isPrivileged || (auth.uid && e.createdBy === auth.uid)
    );
    const memories = store.memories.filter((m) => m.visibility === 'public' || isPrivileged);
    const tracking = auth.uid ? store.trackingByUser[auth.uid] ?? {} : {};
    return {
      serverTime: nowIso,
      timezone: 'Asia/Kathmandu',
      provider,
      role: auth.role,
      uid: auth.uid,
      events,
      memories,
      clubLogos: store.clubLogos,
      tracking,
    };
  }

  if (provider === 'firebase') {
    const cfg = loadFirebaseConfig()!;
    const approvedDocs = await runFirestoreQuery(
      cfg,
      'events',
      auth.bearerToken,
      isPrivileged ? undefined : { fieldPath: 'status', value: 'approved' },
      150
    );

    const eventMap = new Map<string, CampusEvent>();
    for (const d of approvedDocs) {
      eventMap.set(d.id, mapEventRecord(d.id, d.data));
    }

    if (!isPrivileged && auth.uid && auth.bearerToken) {
      const ownDocs = await runFirestoreQuery(
        cfg,
        'events',
        auth.bearerToken,
        { fieldPath: 'createdBy', value: auth.uid },
        100
      );
      for (const d of ownDocs) {
        eventMap.set(d.id, mapEventRecord(d.id, d.data));
      }
    }

    const memDocs = await runFirestoreQuery(
      cfg,
      'memories',
      auth.bearerToken,
      isPrivileged ? undefined : { fieldPath: 'visibility', value: 'public' },
      100
    );
    const logoDocs = await runFirestoreQuery(cfg, 'clubLogos', auth.bearerToken, undefined, 100);

    const tracking: Record<string, EventTracking> = {};
    if (auth.uid && auth.bearerToken) {
      const trkDocs = await runFirestoreQuery(
        cfg,
        'userTracking',
        auth.bearerToken,
        { fieldPath: 'updatedBy', value: auth.uid },
        150
      );
      for (const d of trkDocs) {
        const evtId = String(d.data.eventId ?? '');
        if (!evtId) continue;
        tracking[evtId] = {
          eventId: evtId,
          registered: Boolean(d.data.registered),
          attended: Boolean(d.data.attended),
          notes: d.data.notes ? String(d.data.notes) : undefined,
        };
      }
    }

    const events = Array.from(eventMap.values()).sort((a, b) => b.date.localeCompare(a.date));
    const memories = memDocs
      .map((d) => mapMemoryRecord(d.id, d.data))
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    const clubLogos = logoDocs.map((d) => mapClubLogoRecord(d.id, d.data));

    return {
      serverTime: nowIso,
      timezone: 'Asia/Kathmandu',
      provider,
      role: auth.role,
      uid: auth.uid,
      events,
      memories,
      clubLogos,
      tracking,
    };
  }

  // Supabase REST bootstrap
  const sb = getSupabaseServerConfig()!;
  const sbHeaders: Record<string, string> = {
    apikey: sb.anonKey,
    ...(auth.bearerToken ? { Authorization: `Bearer ${auth.bearerToken}` } : {}),
  };

  const [evtRes, memRes, logoRes, trkRes] = await Promise.all([
    fetch(`${sb.url}/rest/v1/events?select=*&order=start_date.desc&limit=150`, { headers: sbHeaders }),
    fetch(`${sb.url}/rest/v1/memories?select=*&order=created_at.desc&limit=100`, { headers: sbHeaders }),
    fetch(`${sb.url}/rest/v1/club_logos?select=*&limit=100`, { headers: sbHeaders }),
    auth.uid && auth.bearerToken
      ? fetch(`${sb.url}/rest/v1/user_event_tracking?select=*&user_id=eq.${encodeURIComponent(auth.uid)}`, {
          headers: sbHeaders,
        })
      : Promise.resolve(null),
  ]);

  const rawEvents = evtRes.ok ? ((await evtRes.json()) as Array<Record<string, unknown>>) : [];
  const rawMemories = memRes.ok ? ((await memRes.json()) as Array<Record<string, unknown>>) : [];
  const rawLogos = logoRes.ok ? ((await logoRes.json()) as Array<Record<string, unknown>>) : [];
  const rawTracking =
    trkRes && trkRes.ok ? ((await trkRes.json()) as Array<Record<string, unknown>>) : [];

  const events: CampusEvent[] = rawEvents.map((row) => ({
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    organizingClub: String(row.organizing_club ?? ''),
    eventType: EVENT_TYPES.includes(row.event_type as CampusEvent['eventType'])
      ? (row.event_type as CampusEvent['eventType'])
      : 'Other',
    mode: row.mode === 'Online' ? 'Online' : 'In-Person',
    date: String(row.start_date ?? ''),
    endDate: row.end_date ? String(row.end_date) : undefined,
    time: String(row.time_string ?? 'TBD'),
    registrationDeadline: row.registration_deadline ? String(row.registration_deadline) : undefined,
    fee: String(row.fee_display ?? '---'),
    venue: row.venue ? String(row.venue) : undefined,
    registerUrl: row.registration_link ? String(row.registration_link) : undefined,
    guidelinesUrl: row.guidelines_link ? String(row.guidelines_link) : undefined,
    posterUrl: row.poster_url ? String(row.poster_url) : undefined,
    description: row.description ? String(row.description) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
    status: (row.status as EventStatus) ?? 'approved',
    createdBy: String(row.created_by ?? ''),
  }));

  const memories: MemoryItem[] = rawMemories.map((row) => {
    const photos = Array.isArray(row.photo_urls) ? row.photo_urls.map((u) => String(u)).filter(Boolean) : [];
    return {
      id: String(row.id ?? ''),
      eventId: row.event_id ? String(row.event_id) : undefined,
      eventTitle: String(row.event_title ?? ''),
      organizingClub: String(row.organizing_club ?? ''),
      eventType: EVENT_TYPES.includes(row.event_type as MemoryItem['eventType'])
        ? (row.event_type as MemoryItem['eventType'])
        : 'Other',
      eventDate: String(row.event_date ?? ''),
      caption: String(row.reflection ?? ''),
      imageUrl: photos[0] || '',
      imageUrls: photos,
      visibility: row.visibility === 'private' ? 'private' : 'public',
      highlightMetric: row.highlight_metric ? String(row.highlight_metric) : undefined,
      photographer: row.photographer ? String(row.photographer) : undefined,
      createdBy: String(row.created_by ?? ''),
    };
  });

  const clubLogos: ClubLogoRecord[] = rawLogos.map((row) => ({
    id: String(row.id ?? ''),
    clubName: String(row.club_name ?? ''),
    aliases: Array.isArray(row.aliases) ? row.aliases.map((a) => String(a)).filter(Boolean) : [],
    svgMarkup: row.svg_markup ? String(row.svg_markup) : undefined,
    logoUrl: row.logo_url ? String(row.logo_url) : undefined,
    visualDescription: String(row.visual_description ?? ''),
    isPreconfigured: Boolean(row.is_preconfigured),
    createdBy: String(row.created_by ?? ''),
  }));

  const tracking: Record<string, EventTracking> = {};
  for (const row of rawTracking) {
    const evtId = String(row.event_id ?? '');
    if (!evtId) continue;
    tracking[evtId] = {
      eventId: evtId,
      registered: Boolean(row.registered),
      attended: Boolean(row.attended),
      notes: row.notes ? String(row.notes) : undefined,
    };
  }

  return {
    serverTime: nowIso,
    timezone: 'Asia/Kathmandu',
    provider,
    role: auth.role,
    uid: auth.uid,
    events,
    memories,
    clubLogos,
    tracking,
  };
}

export async function createMobileEvent(
  provider: 'supabase' | 'firebase' | 'local-sandbox',
  auth: MobileAuthContext,
  rawEvent: Record<string, unknown>
): Promise<{ id: string; status: EventStatus }> {
  const sanitized = validateMobileEventInput(rawEvent, auth.role, auth.uid);

  if (provider === 'local-sandbox') {
    const store = readLocalMobileStore();
    const id = `mob_evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    store.events.unshift({
      id,
      ...sanitized,
    });
    writeLocalMobileStore(store);
    return { id, status: sanitized.status };
  }

  if (provider === 'firebase') {
    const cfg = loadFirebaseConfig()!;
    const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowTs = { __timestamp: new Date().toISOString() };
    const docBody = encodeFirestoreDocument({
      ...sanitized,
      createdAt: nowTs,
      updatedAt: nowTs,
    });
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth.bearerToken) headers.Authorization = `Bearer ${auth.bearerToken}`;

    const res = await fetch(
      `${firestoreDocsBase(cfg)}/events?documentId=${encodeURIComponent(id)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(docBody),
      }
    );
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Failed to write event to Firestore (${res.status}): ${msg}`);
    }
    return { id, status: sanitized.status };
  }

  // Supabase REST insert
  const sb = getSupabaseServerConfig()!;
  const feeDisplay = sanitized.fee;
  const feeType =
    feeDisplay.toLowerCase() === 'free'
      ? 'free'
      : /\d/.test(feeDisplay) && feeDisplay !== '---'
        ? 'paid'
        : 'unspecified';
  const numMatch = feeDisplay.match(/(\d[\d,]*)/);

  const res = await fetch(`${sb.url}/rest/v1/events`, {
    method: 'POST',
    headers: {
      apikey: sb.anonKey,
      ...(auth.bearerToken ? { Authorization: `Bearer ${auth.bearerToken}` } : {}),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      title: sanitized.title,
      organizing_club: sanitized.organizingClub,
      event_type: sanitized.eventType,
      mode: sanitized.mode,
      start_date: sanitized.date,
      end_date: sanitized.endDate || null,
      time_string: sanitized.time,
      registration_deadline: sanitized.registrationDeadline || null,
      fee_display: feeDisplay,
      fee_type: feeType,
      fee_amount_nrs: feeType === 'paid' && numMatch ? Number(numMatch[1].replace(/,/g, '')) : null,
      venue: sanitized.venue || null,
      registration_link: sanitized.registerUrl || null,
      guidelines_link: sanitized.guidelinesUrl || null,
      poster_url: sanitized.posterUrl || null,
      description: sanitized.description || null,
      notes: sanitized.notes || null,
      status: sanitized.status,
      created_by: auth.uid || null,
    }),
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Failed to insert event into Supabase (${res.status}): ${msg}`);
  }
  const inserted = (await res.json()) as Array<{ id?: string }>;
  return { id: String(inserted[0]?.id ?? ''), status: sanitized.status };
}

export async function updateMobileEventStatus(
  provider: 'supabase' | 'firebase' | 'local-sandbox',
  auth: MobileAuthContext,
  eventId: string,
  nextStatus: EventStatus
): Promise<void> {
  if (auth.role !== 'admin' && auth.role !== 'superadmin') {
    throw new Error('Admin or Superadmin authorization is required to moderate events.');
  }
  if (!['approved', 'pending_approval', 'rejected'].includes(nextStatus)) {
    throw new Error('Invalid moderation status.');
  }
  if (!/^[a-zA-Z0-9_-]{2,128}$/.test(eventId)) {
    throw new Error('Invalid eventId.');
  }

  if (provider === 'local-sandbox') {
    const store = readLocalMobileStore();
    const target = store.events.find((e) => e.id === eventId);
    if (!target) throw new Error('Event not found.');
    target.status = nextStatus;
    writeLocalMobileStore(store);
    return;
  }

  if (provider === 'firebase') {
    const cfg = loadFirebaseConfig()!;
    const docBody = encodeFirestoreDocument({
      status: nextStatus,
      updatedAt: { __timestamp: new Date().toISOString() },
    });
    const res = await fetch(
      `${firestoreDocsBase(cfg)}/events/${encodeURIComponent(
        eventId
      )}?updateMask.fieldPaths=status&updateMask.fieldPaths=updatedAt`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.bearerToken}`,
        },
        body: JSON.stringify(docBody),
      }
    );
    if (!res.ok) {
      throw new Error(`Failed to moderate Firestore event (${res.status}).`);
    }
    return;
  }

  const sb = getSupabaseServerConfig()!;
  const res = await fetch(`${sb.url}/rest/v1/events?id=eq.${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    headers: {
      apikey: sb.anonKey,
      Authorization: `Bearer ${auth.bearerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: nextStatus }),
  });
  if (!res.ok) {
    throw new Error(`Failed to moderate Supabase event (${res.status}).`);
  }
}

export async function upsertMobileTracking(
  provider: 'supabase' | 'firebase' | 'local-sandbox',
  auth: MobileAuthContext,
  rawTracking: Record<string, unknown>
): Promise<EventTracking> {
  if (!auth.uid) {
    throw new Error('Sign-in is required to sync Registered / Attended tracking across devices.');
  }
  const clean = validateMobileTrackingInput(rawTracking);

  if (provider === 'local-sandbox') {
    const store = readLocalMobileStore();
    if (!store.trackingByUser[auth.uid]) store.trackingByUser[auth.uid] = {};
    store.trackingByUser[auth.uid][clean.eventId] = clean;
    writeLocalMobileStore(store);
    return clean;
  }

  if (provider === 'firebase') {
    const cfg = loadFirebaseConfig()!;
    const docId = `${auth.uid}_${clean.eventId}`;
    const docUrl = `${firestoreDocsBase(cfg)}/userTracking/${encodeURIComponent(docId)}`;
    const nowIso = new Date().toISOString();

    const getRes = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${auth.bearerToken}` },
    });

    if (getRes.ok) {
      const updateFields: Record<string, unknown> = {
        registered: clean.registered,
        attended: clean.attended,
        updatedAt: { __timestamp: nowIso },
      };
      const masks = ['registered', 'attended', 'updatedAt'];
      if (clean.notes !== undefined) {
        updateFields.notes = clean.notes;
        masks.push('notes');
      }
      const maskParams = masks.map((m) => `updateMask.fieldPaths=${encodeURIComponent(m)}`).join('&');
      const patchRes = await fetch(`${docUrl}?${maskParams}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.bearerToken}`,
        },
        body: JSON.stringify(encodeFirestoreDocument(updateFields)),
      });
      if (!patchRes.ok) {
        const msg = await patchRes.text();
        throw new Error(`Failed to update Firestore tracking (${patchRes.status}): ${msg}`);
      }
      return clean;
    }

    const createRes = await fetch(
      `${firestoreDocsBase(cfg)}/userTracking?documentId=${encodeURIComponent(docId)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.bearerToken}`,
        },
        body: JSON.stringify(
          encodeFirestoreDocument({
            eventId: clean.eventId,
            registered: clean.registered,
            attended: clean.attended,
            ...(clean.notes ? { notes: clean.notes } : {}),
            updatedBy: auth.uid,
            updatedAt: { __timestamp: nowIso },
          })
        ),
      }
    );
    if (!createRes.ok) {
      const msg = await createRes.text();
      throw new Error(`Failed to create Firestore tracking (${createRes.status}): ${msg}`);
    }
    return clean;
  }

  const sb = getSupabaseServerConfig()!;
  const res = await fetch(`${sb.url}/rest/v1/user_event_tracking?on_conflict=user_id,event_id`, {
    method: 'POST',
    headers: {
      apikey: sb.anonKey,
      Authorization: `Bearer ${auth.bearerToken}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      user_id: auth.uid,
      event_id: clean.eventId,
      registered: clean.registered,
      attended: clean.attended,
      notes: clean.notes || null,
    }),
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Failed to sync Supabase tracking (${res.status}): ${msg}`);
  }
  return clean;
}

export async function createMobileClubLogo(
  provider: 'supabase' | 'firebase' | 'local-sandbox',
  auth: MobileAuthContext,
  rawLogo: Record<string, unknown>
): Promise<string> {
  if (!auth.uid || !auth.emailVerified) {
    throw new Error('Verified sign-in is required to register a club SVG logo.');
  }
  const clubName = trimToMax(rawLogo.clubName, 100);
  if (clubName.length < 2) throw new Error('clubName must be at least 2 characters.');
  const aliases = Array.isArray(rawLogo.aliases)
    ? rawLogo.aliases.map((a) => trimToMax(a, 60)).filter(Boolean).slice(0, 15)
    : [];
  const visualDescription = trimToMax(rawLogo.visualDescription, 500);
  const svgMarkup = typeof rawLogo.svgMarkup === 'string' && rawLogo.svgMarkup.trim()
    ? sanitizeSvgMarkup(rawLogo.svgMarkup)
    : undefined;
  const rawLogoUrl = trimToMax(rawLogo.logoUrl, 500);
  const logoUrl =
    rawLogoUrl.startsWith('/uploads/') ||
    rawLogoUrl.startsWith('/assets/') ||
    sanitizeSafeHttpUrl(rawLogoUrl)
      ? rawLogoUrl
      : undefined;

  if (!svgMarkup && !logoUrl) {
    throw new Error('Either svgMarkup or a valid logoUrl is required.');
  }

  const id = `logo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (provider === 'local-sandbox') {
    const store = readLocalMobileStore();
    store.clubLogos.unshift({
      id,
      clubName,
      aliases,
      svgMarkup,
      logoUrl,
      visualDescription,
      isPreconfigured: false,
      createdBy: auth.uid,
    });
    writeLocalMobileStore(store);
    return id;
  }

  if (provider === 'firebase') {
    const cfg = loadFirebaseConfig()!;
    const nowTs = { __timestamp: new Date().toISOString() };
    const res = await fetch(
      `${firestoreDocsBase(cfg)}/clubLogos?documentId=${encodeURIComponent(id)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.bearerToken}`,
        },
        body: JSON.stringify(
          encodeFirestoreDocument({
            clubName,
            aliases,
            ...(svgMarkup ? { svgMarkup } : {}),
            ...(logoUrl ? { logoUrl } : {}),
            visualDescription,
            isPreconfigured: false,
            createdBy: auth.uid,
            createdAt: nowTs,
            updatedAt: nowTs,
          })
        ),
      }
    );
    if (!res.ok) {
      throw new Error(`Failed to create club logo in Firestore (${res.status}).`);
    }
    return id;
  }

  const sb = getSupabaseServerConfig()!;
  const res = await fetch(`${sb.url}/rest/v1/club_logos`, {
    method: 'POST',
    headers: {
      apikey: sb.anonKey,
      Authorization: `Bearer ${auth.bearerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id,
      club_name: clubName,
      aliases,
      svg_markup: svgMarkup || null,
      logo_url: logoUrl || null,
      visual_description: visualDescription,
      is_preconfigured: false,
      created_by: auth.uid,
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to create club logo in Supabase (${res.status}).`);
  }
  return id;
}
