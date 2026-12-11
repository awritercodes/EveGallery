import React, { createContext, useContext, useEffect, useState } from 'react';
import { SEED_EVENTS, SEED_MEMORIES } from '../data/seedData';
import { SEED_CLUB_LOGOS } from '../data/seedClubLogos';
import {
  AdminAssignableRole,
  AdminUserRecord,
  AppUser,
  CampusEvent,
  ClubLogoRecord,
  EventStatus,
  EventTracking,
  MemoryItem,
  PRIMARY_ADMIN_EMAIL,
  UserRole,
} from '../types/evegallery';

export type SandboxRole = UserRole;

const SANDBOX_EVENTS_KEY = 'evegallery_sandbox_events_v1';
const SANDBOX_MEMORIES_KEY = 'evegallery_sandbox_memories_v1';
const SANDBOX_TRACKING_KEY = 'evegallery_sandbox_tracking_v2';
const SANDBOX_ADMINS_KEY = 'evegallery_sandbox_admins_v1';
const SANDBOX_CLUB_LOGOS_KEY = 'evegallery_sandbox_club_logos_v1';
const SANDBOX_ROLE_KEY = 'evegallery_sandbox_role_v1';

/**
 * Compile-time + runtime guard:
 * - Hard-disabled in production builds (`import.meta.env.PROD === true`) so Rollup/Vite
 *   eliminates sandbox activation in production bundles.
 * - Requires DEV mode (or VITE_LOCAL_SANDBOX === "true" in non-prod) AND localhost/127.0.0.1.
 */
const SANDBOX_ENV_ELIGIBLE =
  !import.meta.env.PROD &&
  (import.meta.env.DEV === true || import.meta.env.VITE_LOCAL_SANDBOX === 'true');

export function isLocalhostHostname(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

export function isLocalSandboxActive(): boolean {
  if (import.meta.env.PROD) return false;
  if (!SANDBOX_ENV_ELIGIBLE) return false;
  if (!isLocalhostHostname()) return false;
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const supabaseKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
  const forceSandbox = import.meta.env.VITE_LOCAL_SANDBOX === 'true';
  if (supabaseUrl && supabaseKey && !forceSandbox) return false;
  return true;
}

function buildInitialSandboxEvents(): CampusEvent[] {
  const approvedSeeds: CampusEvent[] = SEED_EVENTS.map((evt, idx) => ({
    ...evt,
    id: `sb_evt_${idx + 1}`,
    status: 'approved',
    createdBy: 'local-sandbox-superadmin',
  }));

  const bsConvertedSample: CampusEvent = {
    id: 'sb_evt_bs_sample',
    title: 'Kathmandu Valley Winter Robotics Expo',
    organizingClub: 'Robotics & Mechatronics Club',
    eventType: 'Workshop',
    mode: 'In-Person',
    date: '2026-12-18',
    time: '11:00 AM – 04:00 PM',
    registrationDeadline: '2026-12-16',
    fee: 'NRs. 350',
    venue: 'Engineering Block C, Hall 02',
    registerUrl: 'https://example.edu/winter-robotics/register',
    guidelinesUrl: 'https://example.edu/winter-robotics/guide',
    description: 'Hardware prototyping showcase and embedded Rust clinic.',
    notes: 'Original BS Date: 2083 Poush 03 (converted to 2026-12-18 AD).',
    status: 'approved',
    createdBy: 'local-sandbox-superadmin',
  };

  const pendingUserSample: CampusEvent = {
    id: 'sb_evt_pending_1',
    title: 'Open Hardware & Firmware Jam',
    organizingClub: 'Electronics & Maker Guild',
    eventType: 'Hackathon',
    mode: 'In-Person',
    date: '2026-12-21',
    endDate: '2026-12-22',
    time: '09:30 AM – 05:30 PM',
    registrationDeadline: '2026-12-19',
    fee: 'Free',
    venue: 'Electrical Lab Annex',
    registerUrl: 'https://example.edu/hardware-jam/apply',
    description: 'Member-submitted poster awaiting Admin review.',
    notes: 'Original BS Date: 2083 Poush 06–07 · Free entry with student ID.',
    status: 'pending_approval',
    createdBy: 'local-sandbox-user',
  };

  return [bsConvertedSample, ...approvedSeeds, pendingUserSample];
}

function buildInitialSandboxMemories(): MemoryItem[] {
  return SEED_MEMORIES.map((mem, idx) => ({
    ...mem,
    id: `sb_mem_${idx + 1}`,
    createdBy: 'local-sandbox-superadmin',
  }));
}

function buildInitialSandboxTracking(): Record<string, Record<string, EventTracking>> {
  const defaultMap: Record<string, EventTracking> = {
    sb_evt_1: { eventId: 'sb_evt_1', registered: true, attended: false },
    sb_evt_6: { eventId: 'sb_evt_6', registered: true, attended: true },
  };
  return {
    'local-sandbox-user': { ...defaultMap },
    'local-sandbox-admin': { ...defaultMap },
    'local-sandbox-superadmin': { ...defaultMap },
  };
}

function buildInitialSandboxAdmins(): AdminUserRecord[] {
  return [
    {
      uid: 'local-sandbox-admin',
      email: 'campus.coordinator@example.edu',
      displayName: 'Campus Event Coordinator',
      role: 'admin',
      addedBy: 'local-sandbox-superadmin',
    },
  ];
}

function buildInitialSandboxClubLogos(): ClubLogoRecord[] {
  return SEED_CLUB_LOGOS.map((item) => ({
    ...item,
    createdBy: 'local-sandbox-superadmin',
  }));
}

function getStorage(customStorage?: Storage): Storage | null {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function readJson<T>(key: string, fallback: () => T, storage?: Storage): T {
  const store = getStorage(storage);
  if (!store) return fallback();
  try {
    const raw = store.getItem(key);
    if (!raw) {
      const seed = fallback();
      store.setItem(key, JSON.stringify(seed));
      return seed;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback();
  }
}

function writeJson<T>(key: string, value: T, storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in sandbox
  }
}

type SandboxListener = () => void;
const listeners = new Set<SandboxListener>();

function notifySandboxListeners() {
  listeners.forEach((fn) => fn());
}

export function subscribeSandboxChanges(fn: SandboxListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getSandboxRole(storage?: Storage): SandboxRole {
  const store = getStorage(storage);
  if (!store) return 'visitor';
  try {
    const raw = store.getItem(SANDBOX_ROLE_KEY);
    if (
      raw === 'user' ||
      raw === 'admin' ||
      raw === 'superadmin' ||
      raw === 'visitor'
    ) {
      return raw;
    }
    return 'visitor';
  } catch {
    return 'visitor';
  }
}

export function setSandboxRole(role: SandboxRole, storage?: Storage): void {
  const store = getStorage(storage);
  if (store) {
    try {
      store.setItem(SANDBOX_ROLE_KEY, role);
    } catch {
      // Ignore storage errors
    }
  }
  notifySandboxListeners();
}

export function getSandboxAuthSnapshot(storage?: Storage): {
  user: AppUser | null;
  role: SandboxRole;
  isAdmin: boolean;
  isSuperAdmin: boolean;
} {
  const role = getSandboxRole(storage);
  if (role === 'superadmin') {
    return {
      role,
      isAdmin: true,
      isSuperAdmin: true,
      user: {
        uid: 'local-sandbox-superadmin',
        email: PRIMARY_ADMIN_EMAIL,
        emailVerified: true,
        displayName: 'Local Superadmin',
      },
    };
  }
  if (role === 'admin') {
    return {
      role,
      isAdmin: true,
      isSuperAdmin: false,
      user: {
        uid: 'local-sandbox-admin',
        email: 'campus.coordinator@example.edu',
        emailVerified: true,
        displayName: 'Campus Coordinator (Admin)',
      },
    };
  }
  if (role === 'user') {
    return {
      role,
      isAdmin: false,
      isSuperAdmin: false,
      user: {
        uid: 'local-sandbox-user',
        email: 'student.member@example.edu',
        emailVerified: true,
        displayName: 'Campus Member',
      },
    };
  }
  return {
    role: 'visitor',
    isAdmin: false,
    isSuperAdmin: false,
    user: null,
  };
}

export function resetSandboxData(storage?: Storage): void {
  writeJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents(), storage);
  writeJson(SANDBOX_MEMORIES_KEY, buildInitialSandboxMemories(), storage);
  writeJson(SANDBOX_TRACKING_KEY, buildInitialSandboxTracking(), storage);
  writeJson(SANDBOX_ADMINS_KEY, buildInitialSandboxAdmins(), storage);
  writeJson(SANDBOX_CLUB_LOGOS_KEY, buildInitialSandboxClubLogos(), storage);
  notifySandboxListeners();
}

export function clearSandboxArchiveData(storage?: Storage): void {
  writeJson(SANDBOX_EVENTS_KEY, [], storage);
  writeJson(SANDBOX_MEMORIES_KEY, [], storage);
  writeJson(SANDBOX_TRACKING_KEY, {}, storage);
  notifySandboxListeners();
}

export function fetchSandboxPublicEvents(storage?: Storage): CampusEvent[] {
  const all = readJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents, storage);
  return all
    .filter((e) => e.status === 'approved')
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function fetchSandboxAllEvents(storage?: Storage): CampusEvent[] {
  const all = readJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents, storage);
  return [...all].sort((a, b) => b.date.localeCompare(a.date));
}

export function fetchSandboxMyEvents(uid: string, storage?: Storage): CampusEvent[] {
  const all = readJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents, storage);
  return all
    .filter((e) => e.createdBy === uid)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function createSandboxEvent(
  input: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
  uid: string | null,
  status: EventStatus,
  storage?: Storage
): CampusEvent {
  const all = readJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents, storage);
  const created: CampusEvent = {
    ...input,
    id: `sb_evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    status,
    createdBy: uid || 'public_visitor',
  };
  writeJson(SANDBOX_EVENTS_KEY, [created, ...all], storage);
  notifySandboxListeners();
  return created;
}

export function updateSandboxEvent(
  eventId: string,
  input: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
  status: EventStatus,
  storage?: Storage
): void {
  const all = readJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents, storage);
  const next = all.map((evt) =>
    evt.id === eventId ? { ...evt, ...input, status } : evt
  );
  writeJson(SANDBOX_EVENTS_KEY, next, storage);
  notifySandboxListeners();
}

export function updateSandboxEventStatus(
  eventId: string,
  status: EventStatus,
  storage?: Storage
): void {
  const all = readJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents, storage);
  const next = all.map((e) => (e.id === eventId ? { ...e, status } : e));
  writeJson(SANDBOX_EVENTS_KEY, next, storage);
  notifySandboxListeners();
}

export function deleteSandboxEvent(eventId: string, storage?: Storage): void {
  const all = readJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents, storage);
  writeJson(
    SANDBOX_EVENTS_KEY,
    all.filter((e) => e.id !== eventId),
    storage
  );
  notifySandboxListeners();
}

export function purgeSandboxRejectedEvents(storage?: Storage): void {
  const all = readJson(SANDBOX_EVENTS_KEY, buildInitialSandboxEvents, storage);
  writeJson(
    SANDBOX_EVENTS_KEY,
    all.filter((e) => e.status !== 'rejected'),
    storage
  );
  notifySandboxListeners();
}

export function fetchSandboxTracking(
  uid = 'local-sandbox-admin',
  storage?: Storage
): Record<string, EventTracking> {
  const allByUid = readJson(SANDBOX_TRACKING_KEY, buildInitialSandboxTracking, storage);
  return allByUid[uid] ? { ...allByUid[uid] } : {};
}

export function upsertSandboxTracking(
  eventId: string,
  uid: string,
  flags: { registered: boolean; attended: boolean; notes?: string },
  storage?: Storage
): void {
  const allByUid = readJson(SANDBOX_TRACKING_KEY, buildInitialSandboxTracking, storage);
  const userMap = allByUid[uid] ? { ...allByUid[uid] } : {};
  userMap[eventId] = {
    eventId,
    registered: Boolean(flags.registered),
    attended: Boolean(flags.attended),
    notes: flags.notes,
  };
  allByUid[uid] = userMap;
  writeJson(SANDBOX_TRACKING_KEY, allByUid, storage);
  notifySandboxListeners();
}

export function fetchSandboxPublicMemories(storage?: Storage): MemoryItem[] {
  const all = readJson(SANDBOX_MEMORIES_KEY, buildInitialSandboxMemories, storage);
  return all
    .filter((m) => m.visibility !== 'private')
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate));
}

export function fetchSandboxAllMemories(storage?: Storage): MemoryItem[] {
  return readJson(SANDBOX_MEMORIES_KEY, buildInitialSandboxMemories, storage);
}

export function createSandboxMemory(
  input: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>,
  uid: string,
  storage?: Storage
): MemoryItem {
  const all = readJson(SANDBOX_MEMORIES_KEY, buildInitialSandboxMemories, storage);
  const photos =
    input.imageUrls && input.imageUrls.length > 0
      ? input.imageUrls
      : input.imageUrl
        ? [input.imageUrl]
        : [];
  const created: MemoryItem = {
    ...input,
    id: `sb_mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    imageUrl: photos[0] || input.imageUrl,
    imageUrls: photos,
    visibility: input.visibility === 'private' ? 'private' : 'public',
    createdBy: uid,
  };
  writeJson(SANDBOX_MEMORIES_KEY, [created, ...all], storage);
  notifySandboxListeners();
  return created;
}

export function updateSandboxMemory(
  memoryId: string,
  input: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>,
  storage?: Storage
): void {
  const all = readJson(SANDBOX_MEMORIES_KEY, buildInitialSandboxMemories, storage);
  const photos =
    input.imageUrls && input.imageUrls.length > 0
      ? input.imageUrls
      : input.imageUrl
        ? [input.imageUrl]
        : [];
  const next = all.map((m) =>
    m.id === memoryId
      ? {
          ...m,
          ...input,
          imageUrl: photos[0] || input.imageUrl,
          imageUrls: photos,
          visibility: input.visibility === 'private' ? 'private' : 'public',
        }
      : m
  );
  writeJson(SANDBOX_MEMORIES_KEY, next, storage);
  notifySandboxListeners();
}

export function deleteSandboxMemory(memoryId: string, storage?: Storage): void {
  const all = readJson(SANDBOX_MEMORIES_KEY, buildInitialSandboxMemories, storage);
  writeJson(
    SANDBOX_MEMORIES_KEY,
    all.filter((m) => m.id !== memoryId),
    storage
  );
  notifySandboxListeners();
}

export function fetchSandboxAdmins(storage?: Storage): AdminUserRecord[] {
  return readJson(SANDBOX_ADMINS_KEY, buildInitialSandboxAdmins, storage);
}

export function addSandboxAdmin(
  uid: string,
  email: string,
  displayName: string,
  role: AdminAssignableRole,
  addedByUid: string,
  storage?: Storage
): void {
  const list = readJson(SANDBOX_ADMINS_KEY, buildInitialSandboxAdmins, storage);
  const cleanUid = uid.trim() || `sb_uid_${email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const filtered = list.filter(
    (item) =>
      item.uid !== cleanUid && item.email.toLowerCase() !== email.trim().toLowerCase()
  );
  const record: AdminUserRecord = {
    uid: cleanUid,
    email: email.trim(),
    displayName: displayName.trim() || undefined,
    role,
    addedBy: addedByUid,
  };
  writeJson(SANDBOX_ADMINS_KEY, [...filtered, record], storage);
  notifySandboxListeners();
}

export function updateSandboxAdminRole(
  uid: string,
  role: AdminAssignableRole,
  storage?: Storage
): void {
  const list = readJson(SANDBOX_ADMINS_KEY, buildInitialSandboxAdmins, storage);
  const next = list.map((item) => (item.uid === uid ? { ...item, role } : item));
  writeJson(SANDBOX_ADMINS_KEY, next, storage);
  notifySandboxListeners();
}

export function removeSandboxAdmin(uid: string, storage?: Storage): void {
  const list = readJson(SANDBOX_ADMINS_KEY, buildInitialSandboxAdmins, storage);
  writeJson(
    SANDBOX_ADMINS_KEY,
    list.filter((item) => item.uid !== uid),
    storage
  );
  notifySandboxListeners();
}

export function fetchSandboxClubLogos(storage?: Storage): ClubLogoRecord[] {
  return readJson(SANDBOX_CLUB_LOGOS_KEY, buildInitialSandboxClubLogos, storage);
}

export function saveSandboxClubLogo(
  input: Omit<ClubLogoRecord, 'id' | 'createdBy'>,
  uid: string | null,
  editingId?: string,
  storage?: Storage
): ClubLogoRecord {
  const all = readJson(SANDBOX_CLUB_LOGOS_KEY, buildInitialSandboxClubLogos, storage);
  if (editingId) {
    let updatedRecord: ClubLogoRecord | null = null;
    const next = all.map((item) => {
      if (item.id === editingId) {
        updatedRecord = {
          ...item,
          ...input,
        };
        return updatedRecord;
      }
      return item;
    });
    if (updatedRecord) {
      writeJson(SANDBOX_CLUB_LOGOS_KEY, next, storage);
      notifySandboxListeners();
      return updatedRecord;
    }
  }

  const created: ClubLogoRecord = {
    ...input,
    id: editingId || `sb_logo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdBy: uid || 'local-sandbox-user',
  };
  writeJson(SANDBOX_CLUB_LOGOS_KEY, [created, ...all], storage);
  notifySandboxListeners();
  return created;
}

export function deleteSandboxClubLogo(logoId: string, storage?: Storage): void {
  const all = readJson(SANDBOX_CLUB_LOGOS_KEY, buildInitialSandboxClubLogos, storage);
  writeJson(
    SANDBOX_CLUB_LOGOS_KEY,
    all.filter((item) => item.id !== logoId),
    storage
  );
  notifySandboxListeners();
}

export function resetSandboxClubLogos(storage?: Storage): ClubLogoRecord[] {
  const defaults = buildInitialSandboxClubLogos();
  writeJson(SANDBOX_CLUB_LOGOS_KEY, defaults, storage);
  notifySandboxListeners();
  return defaults;
}

interface LocalSandboxContextValue {
  active: boolean;
  role: SandboxRole;
  switchRole: (role: SandboxRole) => void;
  resetData: () => void;
}

const LocalSandboxContext = createContext<LocalSandboxContextValue>({
  active: false,
  role: 'visitor',
  switchRole: () => {},
  resetData: () => {},
});

export const LocalSandboxProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const active = isLocalSandboxActive();
  const [role, setRole] = useState<SandboxRole>(() =>
    active ? getSandboxRole() : 'visitor'
  );

  useEffect(() => {
    if (!active) return;
    return subscribeSandboxChanges(() => {
      setRole(getSandboxRole());
    });
  }, [active]);

  const switchRole = (nextRole: SandboxRole) => {
    if (!active) return;
    setSandboxRole(nextRole);
    setRole(nextRole);
  };

  const resetData = () => {
    if (!active) return;
    resetSandboxData();
  };

  return React.createElement(
    LocalSandboxContext.Provider,
    { value: { active, role, switchRole, resetData } },
    children
  );
};

export function useLocalSandbox(): LocalSandboxContextValue {
  return useContext(LocalSandboxContext);
}
