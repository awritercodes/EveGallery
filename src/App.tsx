import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarView } from './components/CalendarView';
import { ClubLogoManagerModal } from './components/ClubLogoManagerModal';
import { ClubsView } from './components/ClubsView';
import { DeadlinesView } from './components/DeadlinesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EventDetailModal } from './components/EventDetailModal';
import { MemoriesView } from './components/MemoriesView';
import { MemoryModal } from './components/MemoryModal';
import { Navbar } from './components/Navbar';
import { PostersView } from './components/PostersView';
import { ProfileView } from './components/ProfileView';
import { SettingsView } from './components/SettingsView';
import { TimelineView } from './components/TimelineView';
import { UploadPosterModal } from './components/UploadPosterModal';
import { SEED_EVENTS, SEED_MEMORIES } from './data/seedData';
import { getPathForTab, resolveAppRoute } from './lib/appRoutes';
import { LocalSandboxProvider } from './lib/localSandbox';
import {
  activeProvider,
  addAdminRecord,
  clearAllArchiveRecords,
  createMemoryRecord,
  loadAdmins,
  loadAllEventsForAdmin,
  loadAllMemoriesForAdmin,
  loadClubLogos,
  loadMySubmittedEvents,
  loadPublicEvents,
  loadPublicMemories,
  loadSeedState,
  loadTrackingMap,
  purgeRejectedEventRecords,
  removeAdminRecord,
  removeClubLogoRecord,
  removeEventRecord,
  removeMemoryRecord,
  resetClubLogosRegistry,
  saveClubLogoRecord,
  saveEventRecord,
  saveTrackingFlags,
  seedStarterArchiveData,
  signInWithEmail,
  signInWithGoogle,
  signOutAccount,
  signUpWithEmail,
  subscribeAuth,
  updateAdminRoleRecord,
  updateEventStatus,
  updateMemoryRecord,
} from './lib/dataService';
import {
  AdminAssignableRole,
  AdminUserRecord,
  AppUser,
  CampusEvent,
  ClubLogoRecord,
  EventStatus,
  EventTracking,
  MemoryItem,
  OptionalTabKey,
  UserRole,
  UserViewPreferences,
  ViewTab,
} from './types/evegallery';
import { getDeadlineStatus } from './utils/calendarExport';
import {
  DEFAULT_TIMEZONE,
  formatEventDateRange,
  getNowInTimezone,
  isEventCompleted,
  ZonedNow,
} from './utils/timezone';
import {
  getDefaultUserSettings,
  loadUserSettings,
  resetUserSettings,
  saveUserSettings,
} from './utils/userSettings';

let LazyLocalSandboxBadge: React.LazyExoticComponent<React.FC> | null = null;
if (!import.meta.env.PROD) {
  LazyLocalSandboxBadge = React.lazy(() =>
    import('./components/LocalSandboxBadge').then((m) => ({
      default: m.LocalSandboxBadge,
    }))
  );
}

const TIMEZONE_STORAGE_KEY = 'evegallery_timezone';
const DEFAULT_PAGE_TITLE = 'EveGallery — College Event Tracking & Archival Platform';
const DEFAULT_OG_DESCRIPTION =
  'A college event tracking and archival platform — all campus events at a glance.';

function extractEventIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  return resolveAppRoute(window.location.pathname, window.location.search).eventId;
}

function setMetaContent(selector: string, content: string): void {
  const el = document.querySelector(selector);
  if (el) el.setAttribute('content', content);
}

function isOptionalTabKey(tab: ViewTab): tab is OptionalTabKey {
  return (
    tab === 'posters' ||
    tab === 'clubs' ||
    tab === 'deadlines' ||
    tab === 'calendar' ||
    tab === 'memories'
  );
}

function AppContent() {
  const [route, setRoute] = useState<ReturnType<typeof resolveAppRoute>>(() =>
    typeof window === 'undefined'
      ? { tab: 'timeline', eventId: null, isNotFound: false }
      : resolveAppRoute(window.location.pathname, window.location.search)
  );
  const activeTab = route.tab;

  // Auth & RBAC state
  const [user, setUser] = useState<AppUser | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('visitor');
  const [authReady, setAuthReady] = useState(false);

  const isSignedIn = Boolean(user) && userRole !== 'visitor';
  const isAdmin = userRole === 'admin' || userRole === 'superadmin';
  const isSuperAdmin = userRole === 'superadmin';

  // Customizable User Settings
  const [userSettings, setUserSettings] = useState<UserViewPreferences>(() =>
    loadUserSettings(null)
  );

  const [timezone, setTimezone] = useState<string>(() => {
    try {
      return localStorage.getItem(TIMEZONE_STORAGE_KEY) || DEFAULT_TIMEZONE;
    } catch {
      return DEFAULT_TIMEZONE;
    }
  });
  const [zonedNow, setZonedNow] = useState<ZonedNow>(() =>
    getNowInTimezone(DEFAULT_TIMEZONE)
  );

  // Data state
  const [publicBackendEvents, setPublicBackendEvents] = useState<CampusEvent[]>([]);
  const [adminBackendEvents, setAdminBackendEvents] = useState<CampusEvent[]>([]);
  const [myBackendEvents, setMyBackendEvents] = useState<CampusEvent[]>([]);
  const [publicBackendMemories, setPublicBackendMemories] = useState<MemoryItem[]>([]);
  const [adminBackendMemories, setAdminBackendMemories] = useState<MemoryItem[]>([]);
  const [trackingMap, setTrackingMap] = useState<Record<string, EventTracking>>({});
  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [clubLogos, setClubLogos] = useState<ClubLogoRecord[]>([]);
  const [isSeeded, setIsSeeded] = useState(false);
  const [loading, setLoading] = useState(true);

  // Modals / Drawers
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadInitialMode, setUploadInitialMode] = useState<'ai' | 'manual'>('manual');
  const [editingEvent, setEditingEvent] = useState<CampusEvent | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CampusEvent | null>(null);
  const [pendingDeepLinkId, setPendingDeepLinkId] = useState<string | null>(() =>
    extractEventIdFromUrl()
  );
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryItem | null>(null);
  const [logoManagerOpen, setLogoManagerOpen] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  const navigateToTab = useCallback((tab: ViewTab, replace = false) => {
    const path = getPathForTab(tab);
    if (replace) {
      window.history.replaceState(null, '', path);
    } else if (window.location.pathname !== path || window.location.search) {
      window.history.pushState(null, '', path);
    }
    setRoute({ tab, eventId: null, isNotFound: false });
    setSelectedEvent(null);
    setPendingDeepLinkId(null);
  }, []);

  const handleTimezoneChange = (nextTz: string) => {
    setTimezone(nextTz);
    setZonedNow(getNowInTimezone(nextTz));
    try {
      localStorage.setItem(TIMEZONE_STORAGE_KEY, nextTz);
    } catch {
      // Ignore storage errors
    }
    const nextPrefs: UserViewPreferences = {
      ...userSettings,
      defaultTimezone: nextTz,
    };
    setUserSettings(nextPrefs);
    saveUserSettings(nextPrefs, user?.uid);
  };

  const handleUpdateUserSettings = (nextPrefs: UserViewPreferences) => {
    setUserSettings(nextPrefs);
    saveUserSettings(nextPrefs, user?.uid);
    if (nextPrefs.defaultTimezone && nextPrefs.defaultTimezone !== timezone) {
      setTimezone(nextPrefs.defaultTimezone);
      setZonedNow(getNowInTimezone(nextPrefs.defaultTimezone));
    }
    if (isOptionalTabKey(activeTab) && !nextPrefs.visibleTabs[activeTab]) {
      navigateToTab('timeline', true);
    }
  };

  const handleResetUserSettings = () => {
    const defaults = resetUserSettings(user?.uid);
    setUserSettings(defaults);
    setTimezone(defaults.defaultTimezone);
    setZonedNow(getNowInTimezone(defaults.defaultTimezone));
  };

  useEffect(() => {
    const refreshClock = () => {
      setZonedNow(getNowInTimezone(timezone));
    };
    refreshClock();

    const intervalId = window.setInterval(refreshClock, 15_000);
    const current = getNowInTimezone(timezone);
    const midnightTimeoutId = window.setTimeout(
      refreshClock,
      (current.secondsUntilMidnight + 1) * 1000
    );

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(midnightTimeoutId);
    };
  }, [timezone, zonedNow.dateStr]);

  useEffect(() => {
    const unsubscribe = subscribeAuth((nextUser, nextRole) => {
      setUser(nextUser);
      setUserRole(nextRole);
      setAuthReady(true);

      const loadedPrefs = loadUserSettings(nextUser?.uid);
      setUserSettings(loadedPrefs);
      setTimezone(loadedPrefs.defaultTimezone);
      setZonedNow(getNowInTimezone(loadedPrefs.defaultTimezone));
    });
    return unsubscribe;
  }, []);

  // Ensure hidden optional tab redirects safely if settings update
  useEffect(() => {
    if (isOptionalTabKey(activeTab) && !userSettings.visibleTabs[activeTab]) {
      navigateToTab('timeline', true);
    }
  }, [activeTab, navigateToTab, userSettings.visibleTabs]);

  useEffect(() => {
    if (route.isNotFound) {
      navigateToTab('timeline', true);
    }
  }, [navigateToTab, route.isNotFound]);

  const loadPublicArchive = useCallback(async () => {
    setLoading(true);
    try {
      const [evts, mems, seeded, logos] = await Promise.all([
        loadPublicEvents(),
        loadPublicMemories(),
        loadSeedState(),
        loadClubLogos(),
      ]);
      setPublicBackendEvents(evts);
      setPublicBackendMemories(mems);
      setIsSeeded(seeded);
      setClubLogos(logos);
    } catch (err) {
      console.error('Failed to load EveGallery archive:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicArchive();
  }, [loadPublicArchive]);

  const loadSignedInUserData = useCallback(async () => {
    if (!authReady || !user) {
      setTrackingMap({});
      setAdmins([]);
      setAdminBackendEvents([]);
      setMyBackendEvents([]);
      setAdminBackendMemories([]);
      return;
    }
    try {
      if (isAdmin) {
        const [allEvts, allMems, tracking, adminList] = await Promise.all([
          loadAllEventsForAdmin(),
          loadAllMemoriesForAdmin(),
          loadTrackingMap(user.uid),
          isSuperAdmin ? loadAdmins() : Promise.resolve([] as AdminUserRecord[]),
        ]);
        setAdminBackendEvents(allEvts);
        setAdminBackendMemories(allMems);
        setTrackingMap(tracking);
        setAdmins(adminList);
        setMyBackendEvents(allEvts.filter((e) => e.createdBy === user.uid));
      } else {
        const [myEvts, tracking] = await Promise.all([
          loadMySubmittedEvents(user.uid),
          loadTrackingMap(user.uid),
        ]);
        setAdminBackendEvents([]);
        setAdminBackendMemories([]);
        setAdmins([]);
        setMyBackendEvents(myEvts);
        setTrackingMap(tracking);
      }
    } catch (err) {
      console.error('Failed to load user workspace data:', err);
    }
  }, [authReady, isAdmin, isSuperAdmin, user]);

  useEffect(() => {
    void loadSignedInUserData();
  }, [loadSignedInUserData]);

  // Publicly approved events (used in Timeline, Posters, Clubs, Deadlines & Calendar)
  const publicEvents: CampusEvent[] = useMemo(() => {
    if (activeProvider === 'supabase' || publicBackendEvents.length > 0 || isSeeded) {
      return publicBackendEvents.filter((e) => e.status === 'approved');
    }
    return SEED_EVENTS.map((evt, idx) => ({
      ...evt,
      id: `demo_evt_${idx + 1}`,
      status: 'approved',
      createdBy: 'starter-archive',
      isDemoSeed: true,
    }));
  }, [publicBackendEvents, isSeeded]);

  // All events for Admin (includes pending_approval + approved + rejected)
  const adminEvents: CampusEvent[] = useMemo(() => {
    if (activeProvider === 'supabase' || adminBackendEvents.length > 0 || isSeeded) {
      return adminBackendEvents;
    }
    return publicEvents;
  }, [adminBackendEvents, isSeeded, publicEvents]);

  // Memories: Admin sees all (public + private drafts); members/visitors see only public
  const memories: MemoryItem[] = useMemo(() => {
    if (isAdmin) {
      if (activeProvider === 'supabase' || adminBackendMemories.length > 0 || isSeeded) {
        return adminBackendMemories;
      }
      return SEED_MEMORIES.map((mem, idx) => ({
        ...mem,
        id: `demo_mem_${idx + 1}`,
        createdBy: 'starter-archive',
        isDemoSeed: true,
      }));
    }

    if (activeProvider === 'supabase' || publicBackendMemories.length > 0 || isSeeded) {
      return publicBackendMemories.filter((m) => m.visibility !== 'private');
    }
    return SEED_MEMORIES.filter((m) => m.visibility !== 'private').map((mem, idx) => ({
      ...mem,
      id: `demo_mem_${idx + 1}`,
      createdBy: 'starter-archive',
      isDemoSeed: true,
    }));
  }, [isAdmin, adminBackendMemories, publicBackendMemories, isSeeded]);

  const urgentDeadlineCount = useMemo(() => {
    return publicEvents.filter((evt) => {
      const st = getDeadlineStatus(evt.registrationDeadline, zonedNow.dateStr);
      return st.isValid && st.isUrgent72h;
    }).length;
  }, [publicEvents, zonedNow.dateStr]);

  const openEventWithShareUrl = useCallback((evt: CampusEvent) => {
    const targetPath = `/event/${encodeURIComponent(evt.id)}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState(
        {
          evegalleryEventDetail: true,
          backgroundPath: getPathForTab(route.tab),
        },
        '',
        targetPath
      );
    }
    setRoute({ tab: route.tab, eventId: evt.id, isNotFound: false });
    setPendingDeepLinkId(null);
    setSelectedEvent(evt);
  }, [route.tab]);

  const closeSelectedEvent = useCallback(() => {
    const historyState = window.history.state as
      | { evegalleryEventDetail?: boolean }
      | null;
    if (route.eventId && historyState?.evegalleryEventDetail) {
      window.history.back();
      return;
    }

    setSelectedEvent(null);
    setPendingDeepLinkId(null);
    if (route.eventId) {
      const path = getPathForTab(route.tab);
      window.history.replaceState(null, '', path);
      setRoute({ tab: route.tab, eventId: null, isNotFound: false });
    }
  }, [route]);

  // Resolve initial /event/:id deep links once archive loads
  useEffect(() => {
    if (!pendingDeepLinkId) return;
    const pool = isAdmin ? adminEvents : publicEvents;
    const found = pool.find((evt) => evt.id === pendingDeepLinkId);
    if (found) {
      setSelectedEvent(found);
      setPendingDeepLinkId(null);
    }
  }, [pendingDeepLinkId, publicEvents, adminEvents, isAdmin]);

  // Keep the active view and event detail modal synchronized with browser history.
  useEffect(() => {
    const onPopState = () => {
      const nextRoute = resolveAppRoute(
        window.location.pathname,
        window.location.search
      );
      const historyState = window.history.state as
        | { evegalleryEventDetail?: boolean; backgroundPath?: unknown }
        | null;
      if (
        nextRoute.eventId &&
        historyState?.evegalleryEventDetail &&
        typeof historyState.backgroundPath === 'string'
      ) {
        nextRoute.tab = resolveAppRoute(historyState.backgroundPath).tab;
      }

      setRoute(nextRoute);
      if (!nextRoute.eventId) {
        setSelectedEvent(null);
        setPendingDeepLinkId(null);
        return;
      }

      const pool = isAdmin ? adminEvents : publicEvents;
      const found = pool.find((evt) => evt.id === nextRoute.eventId);
      if (found) {
        setSelectedEvent(found);
        setPendingDeepLinkId(null);
      } else {
        setSelectedEvent(null);
        setPendingDeepLinkId(nextRoute.eventId);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [publicEvents, adminEvents, isAdmin]);

  // Dynamically sync document.title and OpenGraph meta tags for selected event
  useEffect(() => {
    if (!selectedEvent) {
      document.title = DEFAULT_PAGE_TITLE;
      setMetaContent('meta[name="description"]', DEFAULT_OG_DESCRIPTION);
      setMetaContent('meta[property="og:title"]', DEFAULT_PAGE_TITLE);
      setMetaContent('meta[property="og:description"]', DEFAULT_OG_DESCRIPTION);
      setMetaContent('meta[property="og:image"]', '');
      return;
    }

    const eventTitle = `${selectedEvent.title} — EveGallery`;
    const eventDesc = `${selectedEvent.organizingClub} · ${formatEventDateRange(
      selectedEvent.date,
      selectedEvent.endDate
    )} (${selectedEvent.time}) · ${selectedEvent.mode} · Fee: ${
      selectedEvent.fee || '---'
    }`;

    document.title = eventTitle;
    setMetaContent('meta[name="description"]', eventDesc);
    setMetaContent('meta[property="og:title"]', eventTitle);
    setMetaContent('meta[property="og:description"]', eventDesc);
    setMetaContent('meta[property="og:image"]', selectedEvent.posterUrl || '');
  }, [selectedEvent]);

  const handleSeedStarterData = async () => {
    if (!user || !isAdmin) return;
    await seedStarterArchiveData(user.uid);
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
    setBannerNotice('Starter campus lineup and archival memories published.');
    window.setTimeout(() => setBannerNotice(null), 4000);
  };

  const handleSaveEvent = async (
    data: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
    editingId?: string,
    overrideStatus?: EventStatus
  ): Promise<EventStatus> => {
    const finalStatus: EventStatus = isAdmin
      ? overrideStatus ?? 'approved'
      : 'pending_approval';
    const actorUid = user?.uid || null;

    const canEditTarget =
      Boolean(editingId) &&
      (isAdmin ||
        Boolean(
          user &&
            myBackendEvents.some(
              (evt) => evt.id === editingId && evt.status === 'pending_approval'
            )
        ));

    await saveEventRecord(
      data,
      actorUid,
      finalStatus,
      canEditTarget ? editingId : undefined
    );

    await loadPublicArchive();
    if (isSignedIn) {
      await loadSignedInUserData();
    }
    return finalStatus;
  };

  const handleApproveEvent = async (eventId: string) => {
    if (!isAdmin) return;
    await updateEventStatus(eventId, 'approved');
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
  };

  const handleRejectEvent = async (eventId: string) => {
    if (!isAdmin) return;
    await updateEventStatus(eventId, 'rejected');
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (!isSuperAdmin) return;
    await removeEventRecord(eventId);
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
  };

  const handleWithdrawOwnEvent = async (eventId: string) => {
    if (!user) return;
    const ownedPending = myBackendEvents.find(
      (e) => e.id === eventId && e.status === 'pending_approval'
    );
    if (!ownedPending && !isSuperAdmin) return;
    await removeEventRecord(eventId);
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
  };

  const handleToggleTracking = async (
    eventId: string,
    field: 'registered' | 'attended',
    nextValue: boolean
  ) => {
    if (!user || !isSignedIn) return;
    const targetEvent = publicEvents.find((e) => e.id === eventId);
    if (targetEvent?.isDemoSeed) {
      setBannerNotice(
        'Publish the starter campus lineup from Profile (Admin) first to persist Registered/Attended tracking.'
      );
      window.setTimeout(() => setBannerNotice(null), 4500);
      return;
    }

    const prev = trackingMap[eventId] ?? {
      eventId,
      registered: false,
      attended: false,
    };
    const updated: EventTracking = {
      ...prev,
      [field]: nextValue,
    };

    setTrackingMap((curr) => ({ ...curr, [eventId]: updated }));
    try {
      await saveTrackingFlags(eventId, user.uid, {
        registered: updated.registered,
        attended: updated.attended,
        notes: updated.notes,
      });
    } catch (err) {
      setTrackingMap((curr) => ({ ...curr, [eventId]: prev }));
      throw err;
    }
  };

  const handleSaveMemory = async (
    memory: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>,
    editingId?: string
  ) => {
    if (!user || !isAdmin) return;
    if (editingId) {
      await updateMemoryRecord(editingId, memory);
    } else {
      await createMemoryRecord(memory, user.uid);
    }
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
  };

  const handleDeleteMemory = async (memoryId: string) => {
    if (!isSuperAdmin) return;
    await removeMemoryRecord(memoryId);
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
  };

  const handleAddAdmin = async (
    uid: string,
    email: string,
    displayName: string,
    role: AdminAssignableRole
  ) => {
    if (!user || !isSuperAdmin) return;
    await addAdminRecord(uid, email, displayName, role, user.uid);
    await loadSignedInUserData();
  };

  const handleUpdateAdminRole = async (
    uid: string,
    email: string,
    role: AdminAssignableRole
  ) => {
    if (!isSuperAdmin) return;
    await updateAdminRoleRecord(uid, email, role);
    await loadSignedInUserData();
  };

  const handleRemoveAdmin = async (uid: string, email?: string) => {
    if (!isSuperAdmin) return;
    await removeAdminRecord(uid, email);
    await loadSignedInUserData();
  };

  const handlePurgeRejected = async () => {
    if (!isSuperAdmin) return;
    await purgeRejectedEventRecords();
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
  };

  const handleClearAllArchive = async () => {
    if (!isSuperAdmin) return;
    await clearAllArchiveRecords();
    await Promise.all([loadPublicArchive(), loadSignedInUserData()]);
  };

  const handleSaveClubLogo = async (
    data: Omit<ClubLogoRecord, 'id' | 'createdBy'>,
    editingId?: string
  ) => {
    await saveClubLogoRecord(data, user?.uid || null, editingId);
    const logos = await loadClubLogos();
    setClubLogos(logos);
  };

  const handleDeleteClubLogo = async (logoId: string) => {
    await removeClubLogoRecord(logoId);
    const logos = await loadClubLogos();
    setClubLogos(logos);
  };

  const handleResetClubLogos = async () => {
    const logos = await resetClubLogosRegistry(user?.uid || null);
    setClubLogos(logos);
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F4F4F5] flex flex-col">
      <Navbar
        activeTab={activeTab}
        onTabChange={navigateToTab}
        visibleTabs={userSettings.visibleTabs ?? getDefaultUserSettings().visibleTabs}
        urgentDeadlineCount={urgentDeadlineCount}
        userDisplayLabel={user?.displayName || user?.email}
        onOpenUploadModal={() => {
          setUploadInitialMode('manual');
          setEditingEvent(null);
          setUploadModalOpen(true);
        }}
      />

      {bannerNotice && (
        <div className="bg-[#131318] border-b border-[#F59E0B]/50 px-4 py-2 text-center text-xs text-[#FBBF24]">
          {bannerNotice}
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'timeline' && (
          <TimelineView
            events={publicEvents}
            loading={loading}
            canTrack={isSignedIn}
            showClosingSoonAlert={
              userSettings.showClosingSoonAlert && userSettings.visibleTabs.deadlines
            }
            trackingMap={trackingMap}
            timezone={timezone}
            zonedNow={zonedNow}
            onTimezoneChange={handleTimezoneChange}
            onOpenDeadlines={() => navigateToTab('deadlines')}
            onOpenUploadModal={() => {
              setUploadInitialMode('manual');
              setEditingEvent(null);
              setUploadModalOpen(true);
            }}
            onToggleTracking={(id, field, val) => void handleToggleTracking(id, field, val)}
            onSelectEvent={openEventWithShareUrl}
          />
        )}

        {activeTab === 'posters' && (
          <PostersView
            events={publicEvents}
            zonedNow={zonedNow}
            onSelectEvent={openEventWithShareUrl}
            onOpenUploadModal={() => {
              setUploadInitialMode('manual');
              setEditingEvent(null);
              setUploadModalOpen(true);
            }}
          />
        )}

        {activeTab === 'clubs' && (
          <ClubsView
            events={publicEvents}
            clubLogos={clubLogos}
            zonedNow={zonedNow}
            onSelectEvent={openEventWithShareUrl}
            onOpenLogoManager={() => setLogoManagerOpen(true)}
          />
        )}

        {activeTab === 'deadlines' && (
          <DeadlinesView
            events={publicEvents}
            zonedNow={zonedNow}
            timezone={timezone}
            onSelectEvent={openEventWithShareUrl}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarView
            events={publicEvents}
            trackingMap={trackingMap}
            zonedNow={zonedNow}
            onSelectEvent={openEventWithShareUrl}
          />
        )}

        {activeTab === 'memories' && (
          <MemoriesView
            memories={memories}
            events={publicEvents}
            trackingMap={trackingMap}
            isAdmin={isAdmin}
            darkCards={userSettings.memoriesDarkCards}
            onDarkCardsChange={(dark) =>
              handleUpdateUserSettings({
                ...userSettings,
                memoriesDarkCards: dark,
              })
            }
            onAddMemoryClick={
              isAdmin
                ? () => {
                    setEditingMemory(null);
                    setMemoryModalOpen(true);
                  }
                : undefined
            }
            onEditMemoryClick={
              isAdmin
                ? (mem) => {
                    setEditingMemory(mem);
                    setMemoryModalOpen(true);
                  }
                : undefined
            }
            onDeleteMemoryClick={isSuperAdmin ? handleDeleteMemory : undefined}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            user={user}
            userRole={userRole}
            settings={userSettings}
            onUpdateSettings={handleUpdateUserSettings}
            onResetSettings={handleResetUserSettings}
            onGoToProfile={() => navigateToTab('profile')}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            user={user}
            userRole={userRole}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            authProvider={activeProvider}
            events={isAdmin ? adminEvents : publicEvents}
            myEvents={myBackendEvents}
            memories={memories}
            trackingMap={trackingMap}
            admins={admins}
            clubLogos={clubLogos}
            autoExtractDefault={Boolean(userSettings.autoExtractPosters)}
            isSeeded={isSeeded}
            hasBackendEvents={adminBackendEvents.length > 0}
            zonedNow={zonedNow}
            onSignInEmail={signInWithEmail}
            onSignUpEmail={signUpWithEmail}
            onSignInGoogle={signInWithGoogle}
            onSignOut={signOutAccount}
            onSeedStarterData={handleSeedStarterData}
            onOpenNewEvent={(mode = 'manual') => {
              setUploadInitialMode(mode);
              setEditingEvent(null);
              setUploadModalOpen(true);
            }}
            onOpenLogoManager={() => setLogoManagerOpen(true)}
            onEditEvent={(evt) => {
              setUploadInitialMode('manual');
              setEditingEvent(evt);
              setUploadModalOpen(true);
            }}
            onInspectEvent={openEventWithShareUrl}
            onSaveEvent={handleSaveEvent}
            onApproveEvent={handleApproveEvent}
            onRejectEvent={handleRejectEvent}
            onDeleteEvent={handleDeleteEvent}
            onWithdrawOwnEvent={handleWithdrawOwnEvent}
            onToggleTracking={(id, field, val) => void handleToggleTracking(id, field, val)}
            onOpenNewMemory={() => {
              setEditingMemory(null);
              setMemoryModalOpen(true);
            }}
            onEditMemory={(mem) => {
              setEditingMemory(mem);
              setMemoryModalOpen(true);
            }}
            onDeleteMemory={handleDeleteMemory}
            onAddAdmin={handleAddAdmin}
            onUpdateAdminRole={handleUpdateAdminRole}
            onRemoveAdmin={handleRemoveAdmin}
            onPurgeRejected={handlePurgeRejected}
            onClearAllArchive={handleClearAllArchive}
          />
        )}
      </main>

      <footer className="border-t border-[#262630] bg-[#0A0A0C] pt-6 pb-24 md:py-6 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#71717A] text-center sm:text-left">
          <span>EveGallery · College Event Tracking & Archival Platform</span>
          <span className="tabular-nums">
            Rollover Timezone: {timezone} ({zonedNow.shortCode})
          </span>
        </div>
      </footer>

      <UploadPosterModal
        isOpen={uploadModalOpen}
        editingEvent={editingEvent}
        existingEvents={isAdmin ? adminEvents : publicEvents}
        clubLogos={clubLogos}
        initialMode={uploadInitialMode}
        autoExtractDefault={Boolean(userSettings.autoExtractPosters)}
        isAdmin={isAdmin}
        isSignedIn={isSignedIn}
        onClose={() => {
          setUploadModalOpen(false);
          setEditingEvent(null);
        }}
        onInspectExistingEvent={(evt) => {
          openEventWithShareUrl(evt);
        }}
        onOpenLogoManager={() => setLogoManagerOpen(true)}
        onSaveEvent={handleSaveEvent}
      />

      <MemoryModal
        isOpen={memoryModalOpen}
        editingMemory={editingMemory}
        events={adminEvents}
        onClose={() => {
          setMemoryModalOpen(false);
          setEditingMemory(null);
        }}
        onSaveMemory={handleSaveMemory}
      />

      <ClubLogoManagerModal
        isOpen={logoManagerOpen}
        clubLogos={clubLogos}
        isSignedIn={isSignedIn}
        isAdmin={isAdmin}
        currentUid={user?.uid}
        onClose={() => setLogoManagerOpen(false)}
        onSaveLogo={handleSaveClubLogo}
        onDeleteLogo={handleDeleteClubLogo}
        onResetDefaults={handleResetClubLogos}
      />

      <EventDetailModal
        event={selectedEvent}
        timezone={timezone}
        clubLogos={clubLogos}
        completed={
          selectedEvent
            ? isEventCompleted(
                selectedEvent.date,
                selectedEvent.endDate,
                zonedNow.dateStr
              )
            : false
        }
        onClose={closeSelectedEvent}
      />

      {!import.meta.env.PROD && LazyLocalSandboxBadge && (
        <React.Suspense fallback={null}>
          <LazyLocalSandboxBadge />
        </React.Suspense>
      )}
    </div>
  );
}

export default function App() {
  if (!import.meta.env.PROD) {
    return (
      <ErrorBoundary>
        <LocalSandboxProvider>
          <AppContent />
        </LocalSandboxProvider>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
