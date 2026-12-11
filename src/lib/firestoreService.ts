import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SEED_EVENTS, SEED_MEMORIES } from '../data/seedData';
import { SEED_CLUB_LOGOS } from '../data/seedClubLogos';
import {
  AdminAssignableRole,
  AdminUserRecord,
  CampusEvent,
  ClubLogoRecord,
  EVENT_TYPES,
  EventStatus,
  EventTracking,
  MemoryItem,
} from '../types/evegallery';
import { db, handleFirestoreError, OperationType } from './firebase';

function requireFirestore() {
  if (!db) {
    throw new Error(
      'Firebase Firestore is not configured. Configure Supabase or Firebase before writing data.'
    );
  }
  return db;
}

function trimToMax(val: string | undefined, max: number): string {
  if (!val) return '';
  return val.trim().slice(0, max);
}

function sanitizeEventPayload(
  input: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
  status: EventStatus
) {
  const validType = EVENT_TYPES.includes(input.eventType) ? input.eventType : 'Other';
  const validMode = input.mode === 'Online' ? 'Online' : 'In-Person';
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const safeDate = datePattern.test(input.date) ? input.date : '2026-12-15';
  const safeEndDate =
    input.endDate && datePattern.test(input.endDate) ? input.endDate : '';

  const payload: Record<string, unknown> = {
    title: trimToMax(input.title, 140) || 'Untitled Campus Event',
    organizingClub: trimToMax(input.organizingClub, 100) || 'Student Council',
    eventType: validType,
    mode: validMode,
    date: safeDate,
    time: trimToMax(input.time, 60) || 'TBD',
    fee: trimToMax(input.fee, 40) || '---',
    status,
  };

  if (safeEndDate) payload.endDate = safeEndDate;
  if (input.registrationDeadline) {
    payload.registrationDeadline = trimToMax(input.registrationDeadline, 20);
  }
  if (input.venue) payload.venue = trimToMax(input.venue, 140);
  if (input.registerUrl) payload.registerUrl = trimToMax(input.registerUrl, 500);
  if (input.guidelinesUrl) payload.guidelinesUrl = trimToMax(input.guidelinesUrl, 500);
  if (input.posterUrl) payload.posterUrl = trimToMax(input.posterUrl, 500);
  if (input.description) payload.description = trimToMax(input.description, 1200);
  if (input.notes) payload.notes = trimToMax(input.notes, 2500);

  return payload;
}

function mapEventDoc(id: string, data: Record<string, unknown>): CampusEvent {
  return {
    id,
    title: String(data.title ?? ''),
    organizingClub: String(data.organizingClub ?? ''),
    eventType: data.eventType as CampusEvent['eventType'],
    mode: data.mode as CampusEvent['mode'],
    date: String(data.date ?? ''),
    endDate: data.endDate ? String(data.endDate) : undefined,
    time: String(data.time ?? ''),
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

export async function fetchPublicEvents(): Promise<CampusEvent[]> {
  if (!db) return [];
  const path = 'events';
  try {
    const q = query(
      collection(requireFirestore(), path),
      where('status', '==', 'approved'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapEventDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllEventsForAdmin(): Promise<CampusEvent[]> {
  if (!db) return [];
  const path = 'events';
  try {
    const q = query(collection(requireFirestore(), path), orderBy('date', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapEventDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMySubmittedEvents(uid: string): Promise<CampusEvent[]> {
  if (!db) return [];
  const path = 'events';
  try {
    const q = query(
      collection(requireFirestore(), path),
      where('createdBy', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapEventDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createEvent(
  input: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
  uid: string,
  status: EventStatus
): Promise<string> {
  const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `events/${id}`;
  try {
    const payload = sanitizeEventPayload(input, status);
    await setDoc(doc(requireFirestore(), 'events', id), {
      ...payload,
      createdBy: uid || 'public_visitor',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEvent(
  eventId: string,
  input: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
  status: EventStatus
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    const payload = sanitizeEventPayload(input, status);
    await updateDoc(doc(requireFirestore(), 'events', eventId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateEventModerationStatus(
  eventId: string,
  status: EventStatus
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    await updateDoc(doc(requireFirestore(), 'events', eventId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEvent(eventId: string): Promise<void> {
  const path = `events/${eventId}`;
  try {
    await deleteDoc(doc(requireFirestore(), 'events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function purgeRejectedEvents(): Promise<void> {
  const path = 'events';
  try {
    const q = query(
      collection(requireFirestore(), path),
      where('status', '==', 'rejected'),
      limit(150)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(requireFirestore());
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllEventsAndMemories(): Promise<void> {
  try {
    const [evtSnap, memSnap] = await Promise.all([
      getDocs(query(collection(requireFirestore(), 'events'), limit(200))),
      getDocs(query(collection(requireFirestore(), 'memories'), limit(200))),
    ]);
    const batch = writeBatch(requireFirestore());
    evtSnap.docs.forEach((d) => batch.delete(d.ref));
    memSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(requireFirestore(), 'meta', 'seedState'));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'events');
  }
}

export async function fetchAllTracking(
  uid: string
): Promise<Record<string, EventTracking>> {
  if (!db) return {};
  const path = 'userTracking';
  try {
    const q = query(
      collection(requireFirestore(), path),
      where('updatedBy', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    const map: Record<string, EventTracking> = {};
    for (const d of snap.docs) {
      const data = d.data();
      const eventId = String(data.eventId ?? '');
      if (!eventId) continue;
      map[eventId] = {
        eventId,
        registered: Boolean(data.registered),
        attended: Boolean(data.attended),
        notes: data.notes ? String(data.notes) : undefined,
      };
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function setEventTrackingFlags(
  eventId: string,
  uid: string,
  flags: { registered: boolean; attended: boolean; notes?: string }
): Promise<void> {
  const docId = `${uid}_${eventId}`;
  const path = `userTracking/${docId}`;
  try {
    const ref = doc(requireFirestore(), 'userTracking', docId);
    const existing = await getDoc(ref);
    const payload: Record<string, unknown> = {
      eventId: trimToMax(eventId, 96),
      registered: Boolean(flags.registered),
      attended: Boolean(flags.attended),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };
    if (flags.notes) {
      payload.notes = trimToMax(flags.notes, 500);
    }
    if (existing.exists()) {
      await updateDoc(ref, {
        registered: Boolean(flags.registered),
        attended: Boolean(flags.attended),
        ...(flags.notes !== undefined ? { notes: trimToMax(flags.notes, 500) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapMemoryDoc(id: string, data: Record<string, unknown>): MemoryItem {
  const rawUrls = Array.isArray(data.imageUrls)
    ? data.imageUrls.map((u) => String(u)).filter(Boolean)
    : [];
  const fallbackImg = String(data.imageUrl ?? '');
  const imageUrls = rawUrls.length > 0 ? rawUrls : fallbackImg ? [fallbackImg] : [];
  const visibility: MemoryItem['visibility'] =
    data.visibility === 'private' ? 'private' : 'public';

  return {
    id,
    eventId: data.eventId ? String(data.eventId) : undefined,
    eventTitle: String(data.eventTitle ?? ''),
    organizingClub: String(data.organizingClub ?? ''),
    eventType: data.eventType as MemoryItem['eventType'],
    eventDate: String(data.eventDate ?? ''),
    caption: String(data.caption ?? ''),
    imageUrl: imageUrls[0] || fallbackImg,
    imageUrls,
    visibility,
    highlightMetric: data.highlightMetric ? String(data.highlightMetric) : undefined,
    photographer: data.photographer ? String(data.photographer) : undefined,
    createdBy: String(data.createdBy ?? ''),
  };
}

export async function fetchPublicMemories(): Promise<MemoryItem[]> {
  if (!db) return [];
  const path = 'memories';
  try {
    const q = query(
      collection(requireFirestore(), path),
      where('visibility', '==', 'public'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapMemoryDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllMemoriesForAdmin(): Promise<MemoryItem[]> {
  if (!db) return [];
  const path = 'memories';
  try {
    const q = query(collection(requireFirestore(), path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapMemoryDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createMemory(
  input: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>,
  uid: string
): Promise<string> {
  const id = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `memories/${id}`;
  try {
    const validType = EVENT_TYPES.includes(input.eventType) ? input.eventType : 'Other';
    const cleanPhotos = (input.imageUrls && input.imageUrls.length > 0
      ? input.imageUrls
      : [input.imageUrl]
    )
      .map((u) => trimToMax(u, 500))
      .filter(Boolean)
      .slice(0, 10);
    const primaryUrl = cleanPhotos[0] || trimToMax(input.imageUrl, 500);
    const visibility = input.visibility === 'private' ? 'private' : 'public';

    const payload: Record<string, unknown> = {
      eventTitle: trimToMax(input.eventTitle, 140),
      organizingClub: trimToMax(input.organizingClub, 100),
      eventType: validType,
      eventDate: trimToMax(input.eventDate, 40),
      caption: trimToMax(input.caption, 2000),
      imageUrl: primaryUrl,
      imageUrls: cleanPhotos,
      visibility,
      createdBy: uid,
      createdAt: serverTimestamp(),
    };
    if (input.eventId) payload.eventId = trimToMax(input.eventId, 128);
    if (input.highlightMetric) payload.highlightMetric = trimToMax(input.highlightMetric, 100);
    if (input.photographer) payload.photographer = trimToMax(input.photographer, 100);

    await setDoc(doc(requireFirestore(), 'memories', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemory(
  memoryId: string,
  input: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>
): Promise<void> {
  const path = `memories/${memoryId}`;
  try {
    const validType = EVENT_TYPES.includes(input.eventType) ? input.eventType : 'Other';
    const cleanPhotos = (input.imageUrls && input.imageUrls.length > 0
      ? input.imageUrls
      : [input.imageUrl]
    )
      .map((u) => trimToMax(u, 500))
      .filter(Boolean)
      .slice(0, 10);
    const primaryUrl = cleanPhotos[0] || trimToMax(input.imageUrl, 500);
    const visibility = input.visibility === 'private' ? 'private' : 'public';

    const payload: Record<string, unknown> = {
      eventTitle: trimToMax(input.eventTitle, 140),
      organizingClub: trimToMax(input.organizingClub, 100),
      eventType: validType,
      eventDate: trimToMax(input.eventDate, 40),
      caption: trimToMax(input.caption, 2000),
      imageUrl: primaryUrl,
      imageUrls: cleanPhotos,
      visibility,
      eventId: input.eventId ? trimToMax(input.eventId, 128) : '',
      highlightMetric: input.highlightMetric ? trimToMax(input.highlightMetric, 100) : '',
      photographer: input.photographer ? trimToMax(input.photographer, 100) : '',
    };

    await updateDoc(doc(requireFirestore(), 'memories', memoryId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemory(memoryId: string): Promise<void> {
  const path = `memories/${memoryId}`;
  try {
    await deleteDoc(doc(requireFirestore(), 'memories', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function resolveUserAdminRole(
  uid: string
): Promise<AdminAssignableRole | null> {
  try {
    const snap = await getDoc(doc(requireFirestore(), 'admins', uid));
    if (!snap.exists()) return null;
    const rawRole = snap.data()?.role;
    return rawRole === 'superadmin' ? 'superadmin' : 'admin';
  } catch {
    return null;
  }
}

export async function fetchAdmins(): Promise<AdminUserRecord[]> {
  if (!db) return [];
  const path = 'admins';
  try {
    const q = query(collection(requireFirestore(), path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: String(data.email ?? ''),
        displayName: data.displayName ? String(data.displayName) : undefined,
        role: data.role === 'superadmin' ? 'superadmin' : 'admin',
        addedBy: String(data.addedBy ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAdminUser(
  uid: string,
  email: string,
  displayName: string,
  role: AdminAssignableRole,
  addedByUid: string
): Promise<void> {
  const cleanUid = uid.trim();
  const path = `admins/${cleanUid}`;
  try {
    await setDoc(doc(requireFirestore(), 'admins', cleanUid), {
      email: trimToMax(email, 160),
      role: role === 'superadmin' ? 'superadmin' : 'admin',
      ...(displayName ? { displayName: trimToMax(displayName, 100) } : {}),
      addedBy: addedByUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAdminUserRole(
  uid: string,
  role: AdminAssignableRole
): Promise<void> {
  const cleanUid = uid.trim();
  const path = `admins/${cleanUid}`;
  try {
    await updateDoc(doc(requireFirestore(), 'admins', cleanUid), {
      role: role === 'superadmin' ? 'superadmin' : 'admin',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeAdminUser(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(requireFirestore(), 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function checkSeedState(): Promise<boolean> {
  if (!db) return false;
  try {
    const snap = await getDoc(doc(requireFirestore(), 'meta', 'seedState'));
    return snap.exists() && Boolean(snap.data()?.seeded);
  } catch {
    return false;
  }
}

export async function seedStarterArchive(uid: string): Promise<void> {
  const metaRef = doc(requireFirestore(), 'meta', 'seedState');
  try {
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists() && metaSnap.data()?.seeded) {
      return;
    }

    const batch = writeBatch(requireFirestore());
    SEED_EVENTS.forEach((evt, idx) => {
      const evtId = `seed_evt_${idx + 1}`;
      const payload = sanitizeEventPayload(evt, 'approved');
      batch.set(doc(requireFirestore(), 'events', evtId), {
        ...payload,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    SEED_MEMORIES.forEach((mem, idx) => {
      const memId = `seed_mem_${idx + 1}`;
      const photos =
        mem.imageUrls && mem.imageUrls.length > 0 ? mem.imageUrls : [mem.imageUrl];
      batch.set(doc(requireFirestore(), 'memories', memId), {
        eventTitle: trimToMax(mem.eventTitle, 140),
        organizingClub: trimToMax(mem.organizingClub, 100),
        eventType: mem.eventType,
        eventDate: trimToMax(mem.eventDate, 40),
        caption: trimToMax(mem.caption, 2000),
        imageUrl: trimToMax(mem.imageUrl, 500),
        imageUrls: photos.map((u) => trimToMax(u, 500)).slice(0, 10),
        visibility: mem.visibility === 'private' ? 'private' : 'public',
        ...(mem.highlightMetric
          ? { highlightMetric: trimToMax(mem.highlightMetric, 100) }
          : {}),
        ...(mem.photographer ? { photographer: trimToMax(mem.photographer, 100) } : {}),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    });

    batch.set(metaRef, {
      seeded: true,
      seededBy: uid,
      seededAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/seedState');
  }
}

function mapClubLogoDoc(id: string, data: Record<string, unknown>): ClubLogoRecord {
  const aliases = Array.isArray(data.aliases)
    ? data.aliases.map((a) => String(a).trim()).filter(Boolean).slice(0, 15)
    : [];
  return {
    id,
    clubName: String(data.clubName ?? ''),
    aliases,
    svgMarkup: data.svgMarkup ? String(data.svgMarkup) : undefined,
    logoUrl: data.logoUrl ? String(data.logoUrl) : undefined,
    visualDescription: String(data.visualDescription ?? ''),
    isPreconfigured: Boolean(data.isPreconfigured),
    createdBy: String(data.createdBy ?? ''),
  };
}

export async function fetchClubLogos(): Promise<ClubLogoRecord[]> {
  if (!db) return [];
  const path = 'clubLogos';
  try {
    const q = query(collection(requireFirestore(), path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapClubLogoDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveClubLogo(
  input: Omit<ClubLogoRecord, 'id' | 'createdBy'>,
  uid: string,
  editingId?: string
): Promise<string> {
  const id =
    editingId && /^[a-zA-Z0-9_-]+$/.test(editingId)
      ? editingId
      : `logo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `clubLogos/${id}`;
  try {
    const cleanAliases = (input.aliases || [])
      .map((a) => trimToMax(a, 60))
      .filter(Boolean)
      .slice(0, 15);
    const basePayload: Record<string, unknown> = {
      clubName: trimToMax(input.clubName, 100),
      aliases: cleanAliases,
      visualDescription: trimToMax(input.visualDescription, 500),
    };
    if (input.svgMarkup?.trim()) {
      basePayload.svgMarkup = input.svgMarkup.trim().slice(0, 12000);
    }
    if (input.logoUrl?.trim()) {
      basePayload.logoUrl = trimToMax(input.logoUrl, 500);
    }
    if (input.isPreconfigured !== undefined) {
      basePayload.isPreconfigured = Boolean(input.isPreconfigured);
    }

    const ref = doc(requireFirestore(), 'clubLogos', id);
    if (editingId) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          ...basePayload,
          updatedAt: serverTimestamp(),
        });
        return id;
      }
    }

    await setDoc(ref, {
      ...basePayload,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteClubLogo(logoId: string): Promise<void> {
  const path = `clubLogos/${logoId}`;
  try {
    await deleteDoc(doc(requireFirestore(), 'clubLogos', logoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export { SEED_CLUB_LOGOS };
