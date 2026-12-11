import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  AdminAssignableRole,
  AdminUserRecord,
  AppUser,
  CampusEvent,
  ClubLogoRecord,
  EVENT_TYPES,
  EventStatus,
  EventTracking,
  MemoryItem,
  PRIMARY_ADMIN_EMAIL,
  UserRole,
} from '../types/evegallery';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return cachedClient;
}

export async function uploadImageToSupabaseStorage(
  file: File,
  folder: 'posters' | 'memories' | 'logos' = 'memories'
): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase image storage is not configured for this deployment.');
  }

  const extensionsByType: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  };
  const ext = extensionsByType[file.type];
  if (!ext) {
    throw new Error('Unsupported image format. Please upload a PNG, JPEG, or WebP image.');
  }

  const filePath = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const supabase = getSupabaseClient();
  const { error } = await supabase.storage
    .from('evegallery-media')
    .upload(filePath, file, {
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    if (/invalid (?:jwt|token|api key)/i.test(error.message)) {
      throw new Error(
        `Supabase rejected the API key or saved login token (${error.message}). Verify that VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY belong to the same project, redeploy after changing them, and sign in again.`
      );
    }
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  const { data } = supabase.storage.from('evegallery-media').getPublicUrl(filePath);
  return data.publicUrl;
}

function parseFeeMeta(fee: string): {
  fee_display: string;
  fee_type: 'free' | 'paid' | 'unspecified';
  fee_amount_nrs: number | null;
} {
  const clean = (fee || '---').trim().slice(0, 40);
  if (!clean || clean === '---') {
    return { fee_display: '---', fee_type: 'unspecified', fee_amount_nrs: null };
  }
  if (clean.toLowerCase() === 'free') {
    return { fee_display: 'Free', fee_type: 'free', fee_amount_nrs: 0 };
  }
  const numMatch = clean.match(/(\d[\d,]*)/);
  return {
    fee_display: clean,
    fee_type: 'paid',
    fee_amount_nrs: numMatch ? Number(numMatch[1].replace(/,/g, '')) : null,
  };
}

function mapSupabaseEvent(row: Record<string, unknown>): CampusEvent {
  return {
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
    registrationDeadline: row.registration_deadline
      ? String(row.registration_deadline)
      : undefined,
    fee: String(row.fee_display ?? '---'),
    venue: row.venue ? String(row.venue) : undefined,
    registerUrl: row.registration_link ? String(row.registration_link) : undefined,
    guidelinesUrl: row.guidelines_link ? String(row.guidelines_link) : undefined,
    posterUrl: row.poster_url ? String(row.poster_url) : undefined,
    description: row.description ? String(row.description) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
    status: (row.status as EventStatus) ?? 'approved',
    createdBy: String(row.created_by ?? ''),
  };
}

function mapSupabaseMemory(row: Record<string, unknown>): MemoryItem {
  const photoUrls = Array.isArray(row.photo_urls)
    ? row.photo_urls.map((u) => String(u)).filter(Boolean)
    : [];
  const primaryImg = photoUrls[0] || '';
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
    imageUrl: primaryImg,
    imageUrls: photoUrls,
    visibility: row.visibility === 'private' ? 'private' : 'public',
    highlightMetric: row.highlight_metric ? String(row.highlight_metric) : undefined,
    photographer: row.photographer ? String(row.photographer) : undefined,
    createdBy: String(row.created_by ?? ''),
  };
}

export function subscribeSupabaseAuth(
  callback: (user: AppUser | null, role: UserRole) => void
): () => void {
  const supabase = getSupabaseClient();

  const resolveUser = async (
    rawUser: {
      id: string;
      email?: string | null;
      email_confirmed_at?: string | null;
      user_metadata?: { full_name?: string };
    } | null
  ) => {
    if (!rawUser) {
      callback(null, 'visitor');
      return;
    }
    const email = rawUser.email ?? null;
    const isPrimary =
      email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase();
    let role: UserRole = isPrimary ? 'superadmin' : 'user';
    let fullName = rawUser.user_metadata?.full_name;

    if (!isPrimary) {
      const { data } = await supabase
        .from('profiles')
        .select('role, full_name')
        .eq('id', rawUser.id)
        .maybeSingle();
      if (data?.role === 'superadmin') role = 'superadmin';
      else if (data?.role === 'admin') role = 'admin';
      else role = 'user';
      if (data?.full_name) fullName = String(data.full_name);
    }

    callback(
      {
        uid: rawUser.id,
        email,
        emailVerified: Boolean(rawUser.email_confirmed_at || email),
        displayName: fullName || undefined,
      },
      role
    );
  };

  void supabase.auth.getUser().then(({ data }) => resolveUser(data.user));
  const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
    void resolveUser(session?.user ?? null);
  });

  return () => sub.subscription.unsubscribe();
}

export async function signInSupabaseEmail(
  email: string,
  password: string
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
}

export async function signUpSupabaseEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: new URL('/profile', window.location.origin).toString(),
      data: {
        full_name: displayName?.trim() || '',
      },
    },
  });
  if (error) throw new Error(error.message);
}

export async function signInSupabaseWithGoogle(): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: new URL('/profile', window.location.origin).toString(),
    },
  });
  if (error) throw new Error(error.message);
}

export async function signOutSupabase(): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}

export async function fetchSupabasePublicEvents(): Promise<CampusEvent[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('status', 'approved')
    .order('start_date', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupabaseEvent(r as Record<string, unknown>));
}

export async function fetchSupabaseAdminEvents(): Promise<CampusEvent[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .order('start_date', { ascending: false })
    .limit(150);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupabaseEvent(r as Record<string, unknown>));
}

export async function fetchSupabaseMyEvents(uid: string): Promise<CampusEvent[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('created_by', uid)
    .order('start_date', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupabaseEvent(r as Record<string, unknown>));
}

export async function createSupabaseEvent(
  input: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
  uid: string | null,
  status: EventStatus
): Promise<string> {
  const supabase = getSupabaseClient();
  const feeMeta = parseFeeMeta(input.fee);
  const { data, error } = await supabase
    .from('events')
    .insert({
      title: input.title,
      organizing_club: input.organizingClub,
      event_type: input.eventType,
      mode: input.mode,
      start_date: input.date,
      end_date: input.endDate || null,
      time_string: input.time,
      registration_deadline: input.registrationDeadline || null,
      ...feeMeta,
      venue: input.venue || null,
      registration_link: input.registerUrl || null,
      guidelines_link: input.guidelinesUrl || null,
      poster_url: input.posterUrl || null,
      description: input.description || null,
      notes: input.notes || null,
      status,
      created_by: uid,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return String(data.id);
}

export async function updateSupabaseEvent(
  eventId: string,
  input: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
  status: EventStatus
): Promise<void> {
  const supabase = getSupabaseClient();
  const feeMeta = parseFeeMeta(input.fee);
  const { error } = await supabase
    .from('events')
    .update({
      title: input.title,
      organizing_club: input.organizingClub,
      event_type: input.eventType,
      mode: input.mode,
      start_date: input.date,
      end_date: input.endDate || null,
      time_string: input.time,
      registration_deadline: input.registrationDeadline || null,
      ...feeMeta,
      venue: input.venue || null,
      registration_link: input.registerUrl || null,
      guidelines_link: input.guidelinesUrl || null,
      poster_url: input.posterUrl || null,
      description: input.description || null,
      notes: input.notes || null,
      status,
    })
    .eq('id', eventId);
  if (error) throw new Error(error.message);
}

export async function updateSupabaseEventStatus(
  eventId: string,
  status: EventStatus
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('events')
    .update({ status })
    .eq('id', eventId);
  if (error) throw new Error(error.message);
}

export async function deleteSupabaseEvent(eventId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('events').delete().eq('id', eventId);
  if (error) throw new Error(error.message);
}

export async function purgeSupabaseRejectedEvents(): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('events')
    .delete()
    .eq('status', 'rejected');
  if (error) throw new Error(error.message);
}

export async function clearSupabaseArchive(): Promise<void> {
  const supabase = getSupabaseClient();
  let error;
  try {
    ({ error } = await supabase.rpc('clear_evegallery_archive'));
  } catch (cause) {
    if (cause instanceof TypeError && cause.message === 'Failed to fetch') {
      throw new Error(
        'Could not reach Supabase to clear the archive. Check the deployed Supabase URL and network connection.'
      );
    }
    throw cause;
  }

  if (!error) return;
  if (error.code === 'PGRST202' || error.code === '42883') {
    throw new Error(
      'The Supabase database is missing the archive-clear function. Run the updated supabase_schema.sql in the Supabase SQL Editor.'
    );
  }
  if (error.code === '42501') {
    throw new Error('Supabase refused to clear the archive. Sign in with a Superadmin account.');
  }
  throw new Error(`Supabase could not clear the archive: ${error.message}`);
}

export async function fetchSupabaseTracking(
  uid: string
): Promise<Record<string, EventTracking>> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('user_event_tracking')
    .select('*')
    .eq('user_id', uid);
  if (error) throw new Error(error.message);
  const map: Record<string, EventTracking> = {};
  for (const row of data ?? []) {
    const evtId = String(row.event_id);
    map[evtId] = {
      eventId: evtId,
      registered: Boolean(row.registered),
      attended: Boolean(row.attended),
      notes: row.notes ? String(row.notes) : undefined,
    };
  }
  return map;
}

export async function upsertSupabaseTracking(
  eventId: string,
  uid: string,
  flags: { registered: boolean; attended: boolean; notes?: string }
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('user_event_tracking').upsert(
    {
      user_id: uid,
      event_id: eventId,
      registered: flags.registered,
      attended: flags.attended,
      notes: flags.notes || null,
    },
    { onConflict: 'user_id,event_id' }
  );
  if (error) throw new Error(error.message);
}

export async function fetchSupabasePublicMemories(): Promise<MemoryItem[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('memories')
    .select('*')
    .eq('visibility', 'public')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupabaseMemory(r as Record<string, unknown>));
}

export async function fetchSupabaseAdminMemories(): Promise<MemoryItem[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('memories')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(150);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupabaseMemory(r as Record<string, unknown>));
}

export async function createSupabaseMemory(
  input: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>,
  uid: string
): Promise<string> {
  const supabase = getSupabaseClient();
  const photos =
    input.imageUrls && input.imageUrls.length > 0
      ? input.imageUrls
      : input.imageUrl
        ? [input.imageUrl]
        : [];
  const { data, error } = await supabase
    .from('memories')
    .insert({
      event_id: input.eventId || null,
      event_title: input.eventTitle,
      organizing_club: input.organizingClub,
      event_type: input.eventType,
      event_date: input.eventDate,
      reflection: input.caption,
      photo_urls: photos,
      visibility: input.visibility === 'private' ? 'private' : 'public',
      highlight_metric: input.highlightMetric || null,
      photographer: input.photographer || null,
      created_by: uid,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return String(data.id);
}

export async function updateSupabaseMemory(
  memoryId: string,
  input: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>
): Promise<void> {
  const supabase = getSupabaseClient();
  const photos =
    input.imageUrls && input.imageUrls.length > 0
      ? input.imageUrls
      : input.imageUrl
        ? [input.imageUrl]
        : [];
  const { error } = await supabase
    .from('memories')
    .update({
      event_id: input.eventId || null,
      event_title: input.eventTitle,
      organizing_club: input.organizingClub,
      event_type: input.eventType,
      event_date: input.eventDate,
      reflection: input.caption,
      photo_urls: photos,
      visibility: input.visibility === 'private' ? 'private' : 'public',
      highlight_metric: input.highlightMetric || null,
      photographer: input.photographer || null,
    })
    .eq('id', memoryId);
  if (error) throw new Error(error.message);
}

export async function deleteSupabaseMemory(memoryId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('memories').delete().eq('id', memoryId);
  if (error) throw new Error(error.message);
}

export async function fetchSupabaseAdmins(): Promise<AdminUserRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, role')
    .in('role', ['admin', 'superadmin']);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    uid: String(row.id),
    email: String(row.email ?? ''),
    displayName: row.full_name ? String(row.full_name) : undefined,
    role: row.role === 'superadmin' ? 'superadmin' : 'admin',
    addedBy: 'supabase',
  }));
}

export async function setSupabaseUserRole(
  uid: string,
  email: string,
  role: AdminAssignableRole | 'member'
): Promise<void> {
  const supabase = getSupabaseClient();
  const cleanUid = uid.trim();
  const cleanEmail = email.trim().toLowerCase();
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      cleanUid
    );

  const queryBuilder = supabase.from('profiles').update({ role });
  const { data, error } = isUuid
    ? await queryBuilder.eq('id', cleanUid).select('id')
    : await queryBuilder.ilike('email', cleanEmail).select('id');

  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    throw new Error(
      'No signed-up user matched that email or UID yet. Ask them to create an account first (or add them under Supabase Auth -> Users).'
    );
  }
}

export async function checkSupabaseHasData(): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { count } = await supabase
    .from('events')
    .select('id', { count: 'exact', head: true });
  return (count ?? 0) > 0;
}

export async function seedSupabaseArchive(
  events: Omit<CampusEvent, 'id' | 'createdBy' | 'status'>[],
  memories: Omit<MemoryItem, 'id' | 'createdBy'>[],
  uid: string
): Promise<void> {
  for (const evt of events) {
    await createSupabaseEvent(evt, uid, 'approved');
  }
  for (const mem of memories) {
    await createSupabaseMemory(mem, uid);
  }
}

function mapSupabaseClubLogo(row: Record<string, unknown>): ClubLogoRecord {
  return {
    id: String(row.id ?? ''),
    clubName: String(row.club_name ?? ''),
    aliases: Array.isArray(row.aliases)
      ? row.aliases.map((a) => String(a).trim()).filter(Boolean)
      : [],
    svgMarkup: row.svg_markup ? String(row.svg_markup) : undefined,
    logoUrl: row.logo_url ? String(row.logo_url) : undefined,
    visualDescription: String(row.visual_description ?? ''),
    isPreconfigured: Boolean(row.is_preconfigured),
    createdBy: String(row.created_by ?? ''),
  };
}

export async function fetchSupabaseClubLogos(): Promise<ClubLogoRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('club_logos')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupabaseClubLogo(r as Record<string, unknown>));
}

export async function upsertSupabaseClubLogo(
  input: Omit<ClubLogoRecord, 'id' | 'createdBy'>,
  uid: string,
  editingId?: string
): Promise<string> {
  const supabase = getSupabaseClient();
  const id =
    editingId && editingId.trim()
      ? editingId.trim()
      : `logo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const { error } = await supabase.from('club_logos').upsert(
    {
      id,
      club_name: input.clubName.trim().slice(0, 100),
      aliases: (input.aliases || []).map((a) => a.trim().slice(0, 60)).filter(Boolean).slice(0, 15),
      svg_markup: input.svgMarkup?.trim() ? input.svgMarkup.trim().slice(0, 12000) : null,
      logo_url: input.logoUrl?.trim() ? input.logoUrl.trim().slice(0, 500) : null,
      visual_description: (input.visualDescription || '').trim().slice(0, 500),
      is_preconfigured: Boolean(input.isPreconfigured),
      created_by: uid,
    },
    { onConflict: 'id' }
  );
  if (error) throw new Error(error.message);
  return id;
}

export async function deleteSupabaseClubLogo(logoId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('club_logos').delete().eq('id', logoId);
  if (error) throw new Error(error.message);
}
