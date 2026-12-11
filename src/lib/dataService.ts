import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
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
import { auth, googleProvider } from './firebase';
import * as fsService from './firestoreService';
import * as sandbox from './localSandbox';
import * as sbService from './supabaseService';

export async function uploadImageFromDataUrl(
  imageDataUrl: string,
  mimeType: string,
  folder: 'posters' | 'memories' | 'logos'
): Promise<string> {
  if (sbService.isSupabaseConfigured) {
    const response = await fetch(imageDataUrl);
    if (!response.ok) {
      throw new Error('Could not prepare the image for Supabase Storage.');
    }
    const blob = await response.blob();
    const extension =
      mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const file = new File([blob], `upload.${extension}`, { type: mimeType });
    return sbService.uploadImageToSupabaseStorage(file, folder);
  }

  const response = await fetch('/api/upload-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: imageDataUrl, mimeType }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const details =
      result && typeof result.error === 'string' ? result.error : `HTTP ${response.status}`;
    if (response.status === 404) {
      throw new Error(
        'The image upload endpoint is unavailable. Configure Supabase Storage for static hosting, or deploy the Express server.'
      );
    }
    throw new Error(`Image upload failed: ${details}`);
  }
  if (!result || typeof result.url !== 'string' || !result.url) {
    throw new Error('The image upload endpoint returned no image URL.');
  }
  return result.url;
}

function requireFirebaseAuth() {
  if (!auth) {
    throw new Error(
      'Firebase Authentication is not configured. Configure Supabase or Firebase before signing in.'
    );
  }
  return auth;
}

export const activeProvider: 'sandbox' | 'supabase' | 'firebase' =
  !import.meta.env.PROD && sandbox.isLocalSandboxActive()
    ? 'sandbox'
    : sbService.isSupabaseConfigured
      ? 'supabase'
      : 'firebase';

export function subscribeAuth(
  callback: (user: AppUser | null, role: UserRole) => void
): () => void {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    const emit = () => {
      const snap = sandbox.getSandboxAuthSnapshot();
      callback(snap.user, snap.role);
    };
    emit();
    return sandbox.subscribeSandboxChanges(emit);
  }

  if (sbService.isSupabaseConfigured) {
    return sbService.subscribeSupabaseAuth(callback);
  }

  if (!auth) {
    callback(null, 'visitor');
    return () => {};
  }

  return onAuthStateChanged(auth, async (nextUser) => {
    if (!nextUser) {
      callback(null, 'visitor');
      return;
    }
    const appUser: AppUser = {
      uid: nextUser.uid,
      email: nextUser.email,
      emailVerified: nextUser.emailVerified,
      displayName: nextUser.displayName,
    };
    if (nextUser.emailVerified) {
      const isPrimary =
        nextUser.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase();
      if (isPrimary) {
        callback(appUser, 'superadmin');
      } else {
        const adminRole = await fsService.resolveUserAdminRole(nextUser.uid);
        callback(appUser, adminRole ?? 'user');
      }
    } else {
      callback(appUser, 'user');
    }
  });
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    const clean = email.trim().toLowerCase();
    if (clean === PRIMARY_ADMIN_EMAIL.toLowerCase()) {
      sandbox.setSandboxRole('superadmin');
    } else if (clean.includes('admin') || clean.includes('coord')) {
      sandbox.setSandboxRole('admin');
    } else {
      sandbox.setSandboxRole('user');
    }
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.signInSupabaseEmail(email, password);
    return;
  }
  await signInWithEmailAndPassword(requireFirebaseAuth(), email, password);
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.setSandboxRole('user');
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.signUpSupabaseEmail(email, password, displayName);
    return;
  }
  const cred = await createUserWithEmailAndPassword(
    requireFirebaseAuth(),
    email,
    password
  );
  if (displayName?.trim()) {
    try {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    } catch {
      // Non-blocking profile update
    }
  }
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-blocking verification email
  }
}

export async function signInWithGoogle(): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.setSandboxRole('superadmin');
    return;
  }
  if (sbService.isSupabaseConfigured) {
    throw new Error('Google OAuth is not configured for the custom Supabase URL.');
  }
  await signInWithPopup(requireFirebaseAuth(), googleProvider);
}

export async function signOutAccount(): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.setSandboxRole('visitor');
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.signOutSupabase();
    return;
  }
  await signOut(requireFirebaseAuth());
}

export async function loadPublicEvents(): Promise<CampusEvent[]> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.fetchSandboxPublicEvents();
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.fetchSupabasePublicEvents();
  }
  return fsService.fetchPublicEvents();
}

export async function loadAllEventsForAdmin(): Promise<CampusEvent[]> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.fetchSandboxAllEvents();
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.fetchSupabaseAdminEvents();
  }
  return fsService.fetchAllEventsForAdmin();
}

export async function loadMySubmittedEvents(uid: string): Promise<CampusEvent[]> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.fetchSandboxMyEvents(uid);
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.fetchSupabaseMyEvents(uid);
  }
  return fsService.fetchMySubmittedEvents(uid);
}

export async function saveEventRecord(
  data: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
  uid: string | null,
  status: EventStatus,
  editingId?: string
): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    if (editingId) {
      sandbox.updateSandboxEvent(editingId, data, status);
    } else {
      sandbox.createSandboxEvent(data, uid, status);
    }
    return;
  }
  if (sbService.isSupabaseConfigured) {
    if (editingId) {
      await sbService.updateSupabaseEvent(editingId, data, status);
    } else {
      await sbService.createSupabaseEvent(data, uid, status);
    }
    return;
  }
  if (editingId) {
    await fsService.updateEvent(editingId, data, status);
  } else {
    await fsService.createEvent(data, uid || 'public_visitor', status);
  }
}

export async function updateEventStatus(
  eventId: string,
  status: EventStatus
): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.updateSandboxEventStatus(eventId, status);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.updateSupabaseEventStatus(eventId, status);
    return;
  }
  await fsService.updateEventModerationStatus(eventId, status);
}

export async function removeEventRecord(eventId: string): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.deleteSandboxEvent(eventId);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.deleteSupabaseEvent(eventId);
    return;
  }
  await fsService.deleteEvent(eventId);
}

export async function purgeRejectedEventRecords(): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.purgeSandboxRejectedEvents();
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.purgeSupabaseRejectedEvents();
    return;
  }
  await fsService.purgeRejectedEvents();
}

export async function clearAllArchiveRecords(): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.clearSandboxArchiveData();
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.clearSupabaseArchive();
    return;
  }
  await fsService.clearAllEventsAndMemories();
}

export async function loadTrackingMap(
  uid: string
): Promise<Record<string, EventTracking>> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.fetchSandboxTracking(uid);
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.fetchSupabaseTracking(uid);
  }
  return fsService.fetchAllTracking(uid);
}

export async function saveTrackingFlags(
  eventId: string,
  uid: string,
  flags: { registered: boolean; attended: boolean; notes?: string }
): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.upsertSandboxTracking(eventId, uid, flags);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.upsertSupabaseTracking(eventId, uid, flags);
    return;
  }
  await fsService.setEventTrackingFlags(eventId, uid, flags);
}

export async function loadPublicMemories(): Promise<MemoryItem[]> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.fetchSandboxPublicMemories();
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.fetchSupabasePublicMemories();
  }
  return fsService.fetchPublicMemories();
}

export async function loadAllMemoriesForAdmin(): Promise<MemoryItem[]> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.fetchSandboxAllMemories();
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.fetchSupabaseAdminMemories();
  }
  return fsService.fetchAllMemoriesForAdmin();
}

export async function createMemoryRecord(
  memory: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>,
  uid: string
): Promise<string> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.createSandboxMemory(memory, uid).id;
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.createSupabaseMemory(memory, uid);
  }
  return fsService.createMemory(memory, uid);
}

export async function updateMemoryRecord(
  memoryId: string,
  memory: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>
): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.updateSandboxMemory(memoryId, memory);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.updateSupabaseMemory(memoryId, memory);
    return;
  }
  await fsService.updateMemory(memoryId, memory);
}

export async function removeMemoryRecord(memoryId: string): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.deleteSandboxMemory(memoryId);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.deleteSupabaseMemory(memoryId);
    return;
  }
  await fsService.deleteMemory(memoryId);
}

export async function loadAdmins(): Promise<AdminUserRecord[]> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.fetchSandboxAdmins();
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.fetchSupabaseAdmins();
  }
  return fsService.fetchAdmins();
}

export async function addAdminRecord(
  uid: string,
  email: string,
  displayName: string,
  role: AdminAssignableRole,
  addedByUid: string
): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.addSandboxAdmin(uid, email, displayName, role, addedByUid);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.setSupabaseUserRole(uid, email, role);
    return;
  }
  await fsService.addAdminUser(uid, email, displayName, role, addedByUid);
}

export async function updateAdminRoleRecord(
  uid: string,
  email: string,
  role: AdminAssignableRole
): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.updateSandboxAdminRole(uid, role);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.setSupabaseUserRole(uid, email, role);
    return;
  }
  await fsService.updateAdminUserRole(uid, role);
}

export async function removeAdminRecord(uid: string, email?: string): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.removeSandboxAdmin(uid);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.setSupabaseUserRole(uid, email || '', 'member');
    return;
  }
  await fsService.removeAdminUser(uid);
}

export async function loadSeedState(): Promise<boolean> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return true;
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.checkSupabaseHasData();
  }
  return fsService.checkSeedState();
}

export async function seedStarterArchiveData(uid: string): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.resetSandboxData();
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.seedSupabaseArchive(SEED_EVENTS, SEED_MEMORIES, uid);
    return;
  }
  await fsService.seedStarterArchive(uid);
}

function mergeSeedClubLogos(dbLogos: ClubLogoRecord[]): ClubLogoRecord[] {
  const byId = new Map(dbLogos.map((item) => [item.id, item]));
  const seeded = SEED_CLUB_LOGOS.filter((s) => !byId.has(s.id)).map((s) => ({
    ...s,
    createdBy: 'preconfigured',
  }));
  return [...dbLogos, ...seeded];
}

export async function loadClubLogos(): Promise<ClubLogoRecord[]> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.fetchSandboxClubLogos();
  }
  if (sbService.isSupabaseConfigured) {
    try {
      const rows = await sbService.fetchSupabaseClubLogos();
      return mergeSeedClubLogos(rows);
    } catch {
      // Fallback to pre-configured seeds if club_logos table has not been migrated yet
      return mergeSeedClubLogos([]);
    }
  }
  const rows = await fsService.fetchClubLogos();
  return mergeSeedClubLogos(rows);
}

export async function saveClubLogoRecord(
  input: Omit<ClubLogoRecord, 'id' | 'createdBy'>,
  uid: string | null,
  editingId?: string
): Promise<string> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.saveSandboxClubLogo(input, uid, editingId).id;
  }
  if (!uid) {
    throw new Error('Sign in with your campus account to save club logos.');
  }
  if (sbService.isSupabaseConfigured) {
    return sbService.upsertSupabaseClubLogo(input, uid, editingId);
  }
  return fsService.saveClubLogo(input, uid, editingId);
}

export async function removeClubLogoRecord(logoId: string): Promise<void> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    sandbox.deleteSandboxClubLogo(logoId);
    return;
  }
  if (sbService.isSupabaseConfigured) {
    await sbService.deleteSupabaseClubLogo(logoId);
    return;
  }
  await fsService.deleteClubLogo(logoId);
}

export async function resetClubLogosRegistry(uid: string | null): Promise<ClubLogoRecord[]> {
  if (!import.meta.env.PROD && sandbox.isLocalSandboxActive()) {
    return sandbox.resetSandboxClubLogos();
  }
  if (uid) {
    for (const seed of SEED_CLUB_LOGOS) {
      await saveClubLogoRecord(
        {
          clubName: seed.clubName,
          aliases: seed.aliases,
          svgMarkup: seed.svgMarkup,
          logoUrl: seed.logoUrl,
          visualDescription: seed.visualDescription,
          isPreconfigured: true,
        },
        uid,
        seed.id
      );
    }
  }
  return loadClubLogos();
}
