import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Crown,
  Database,
  Eye,
  EyeOff,
  FileEdit,
  FileJson,
  FileSpreadsheet,
  Images,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Shapes,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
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
import {
  buildBackupJson,
  buildEventsCsv,
  buildMemoriesCsv,
  triggerFileDownload,
} from '../utils/statsAndBackup';
import { formatEventDateRange, isEventCompleted, ZonedNow } from '../utils/timezone';
import { AdminBulkUploadPanel } from './AdminBulkUploadPanel';
import { CampusStatsStrip } from './CampusStatsStrip';

interface ProfileViewProps {
  user: AppUser | null;
  userRole: UserRole;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  authProvider: 'sandbox' | 'firebase' | 'supabase';
  events: CampusEvent[];
  myEvents: CampusEvent[];
  memories: MemoryItem[];
  trackingMap: Record<string, EventTracking>;
  admins: AdminUserRecord[];
  clubLogos?: ClubLogoRecord[];
  autoExtractDefault?: boolean;
  isSeeded: boolean;
  hasBackendEvents: boolean;
  zonedNow: ZonedNow;
  onSignInEmail: (email: string, password: string) => Promise<void>;
  onSignUpEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSeedStarterData: () => Promise<void>;
  onOpenNewEvent: (mode?: 'ai' | 'manual') => void;
  onOpenLogoManager?: () => void;
  onEditEvent: (event: CampusEvent) => void;
  onInspectEvent: (event: CampusEvent) => void;
  onSaveEvent: (
    data: Omit<CampusEvent, 'id' | 'createdBy' | 'isDemoSeed' | 'status'>,
    editingId?: string,
    overrideStatus?: EventStatus
  ) => Promise<EventStatus>;
  onApproveEvent: (eventId: string) => Promise<void>;
  onRejectEvent: (eventId: string) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onWithdrawOwnEvent: (eventId: string) => Promise<void>;
  onToggleTracking: (
    eventId: string,
    field: 'registered' | 'attended',
    nextValue: boolean
  ) => void;
  onOpenNewMemory: () => void;
  onEditMemory: (memory: MemoryItem) => void;
  onDeleteMemory: (memoryId: string) => Promise<void>;
  onAddAdmin: (
    uid: string,
    email: string,
    displayName: string,
    role: AdminAssignableRole
  ) => Promise<void>;
  onUpdateAdminRole: (
    uid: string,
    email: string,
    role: AdminAssignableRole
  ) => Promise<void>;
  onRemoveAdmin: (uid: string, email?: string) => Promise<void>;
  onPurgeRejected: () => Promise<void>;
  onClearAllArchive: () => Promise<void>;
}

function getRoleBadgeMeta(role: UserRole): {
  label: string;
  badgeClass: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  if (role === 'superadmin') {
    return {
      label: 'Superadmin · Full Authority',
      badgeClass: 'bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/40',
      Icon: Crown,
    };
  }
  if (role === 'admin') {
    return {
      label: 'Admin Coordinator · Moderation & Memories',
      badgeClass: 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/40',
      Icon: Shield,
    };
  }
  return {
    label: 'Campus Member · Submit & Track Events',
    badgeClass: 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/40',
    Icon: UserCheck,
  };
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  userRole,
  isAdmin,
  isSuperAdmin,
  authProvider,
  events,
  myEvents,
  memories,
  trackingMap,
  admins,
  clubLogos = [],
  autoExtractDefault = false,
  isSeeded,
  hasBackendEvents,
  zonedNow,
  onSignInEmail,
  onSignUpEmail,
  onSignInGoogle,
  onSignOut,
  onSeedStarterData,
  onOpenNewEvent,
  onOpenLogoManager,
  onEditEvent,
  onInspectEvent,
  onSaveEvent,
  onApproveEvent,
  onRejectEvent,
  onDeleteEvent,
  onWithdrawOwnEvent,
  onToggleTracking,
  onOpenNewMemory,
  onEditMemory,
  onDeleteMemory,
  onAddAdmin,
  onUpdateAdminRole,
  onRemoveAdmin,
  onPurgeRejected,
  onClearAllArchive,
}) => {
  const [tableSearch, setTableSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmWithdrawId, setConfirmWithdrawId] = useState<string | null>(null);
  const [confirmDeleteMemId, setConfirmDeleteMemId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Auth form state
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authFullName, setAuthFullName] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // Superadmin add-admin form state
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminAssignableRole>('admin');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Superadmin destructive purge confirmation
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [purgingAction, setPurgingAction] = useState<'none' | 'rejected' | 'all'>('none');

  const pendingEvents = useMemo(() => {
    return events
      .filter((e) => e.status === 'pending_approval')
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [events]);

  const approvedEvents = useMemo(() => {
    return events.filter((e) => e.status === 'approved');
  }, [events]);

  const rejectedCount = useMemo(() => {
    return events.filter((e) => e.status === 'rejected').length;
  }, [events]);

  const stats = useMemo(() => {
    let upcoming = 0;
    let completed = 0;
    let registered = 0;
    let attended = 0;
    for (const evt of approvedEvents) {
      if (isEventCompleted(evt.date, evt.endDate, zonedNow.dateStr)) {
        completed++;
      } else {
        upcoming++;
      }
      if (trackingMap[evt.id]?.registered) registered++;
      if (trackingMap[evt.id]?.attended) attended++;
    }
    return {
      total: approvedEvents.length,
      pending: pendingEvents.length,
      upcoming,
      completed,
      registered,
      attended,
      memories: memories.length,
    };
  }, [approvedEvents, pendingEvents.length, memories.length, trackingMap, zonedNow.dateStr]);

  const filteredTableEvents = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return [...approvedEvents]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((e) => {
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.organizingClub.toLowerCase().includes(q)
        );
      });
  }, [approvedEvents, tableSearch]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginSuccess(null);
    setSigningIn(true);
    try {
      if (authMode === 'signup') {
        await onSignUpEmail(loginEmail.trim(), loginPassword, authFullName.trim());
        setLoginPassword('');
        setLoginSuccess(
          authProvider === 'firebase'
            ? 'Account created! Please check your inbox and verify your email address.'
            : authProvider === 'supabase'
              ? 'Account created! Check your email if confirmation is enabled.'
              : 'Signed into Local Sandbox Member mode.'
        );
      } else {
        await onSignInEmail(loginEmail.trim(), loginPassword);
        setLoginPassword('');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setLoginError(
          'Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication -> Sign-in method, or use Google Sign-In below.'
        );
      } else {
        setLoginError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleLoginClick = async () => {
    setLoginError(null);
    setLoginSuccess(null);
    setSigningIn(true);
    try {
      await onSignInGoogle();
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSeedClick = async () => {
    setSeeding(true);
    setActionError(null);
    try {
      await onSeedStarterData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to seed starter data.');
    } finally {
      setSeeding(false);
    }
  };

  const handleAddAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionNotice(null);
    if (!newAdminEmail.trim()) return;
    if (authProvider === 'firebase' && !newAdminUid.trim()) {
      setActionError('Firebase requires the user UID from Authentication -> Users.');
      return;
    }
    try {
      await onAddAdmin(
        newAdminUid.trim(),
        newAdminEmail.trim(),
        newAdminName.trim(),
        newAdminRole
      );
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      setNewAdminRole('admin');
      setActionNotice('Role assignment saved.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update admin role.');
    }
  };

  const handlePurgeRejectedClick = async () => {
    setActionError(null);
    setActionNotice(null);
    setPurgingAction('rejected');
    try {
      await onPurgeRejected();
      setActionNotice('All rejected submissions permanently deleted.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to purge rejected events.');
    } finally {
      setPurgingAction('none');
    }
  };

  const handleClearAllClick = async () => {
    if (purgeConfirmText.trim().toUpperCase() !== 'CLEAR') return;
    setActionError(null);
    setActionNotice(null);
    setPurgingAction('all');
    try {
      await onClearAllArchive();
      setPurgeConfirmText('');
      setActionNotice('All events, memories, and tracking records have been cleared.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to clear archive.');
    } finally {
      setPurgingAction('none');
    }
  };

  // Signed-out Guest Auth Card
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-16 pb-24">
        <div className="bg-[#131318] border border-[#262630] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#F43F5E]/15 border border-[#F43F5E]/35 flex items-center justify-center mx-auto">
              <User className="w-6 h-6 text-[#F43F5E]" />
            </div>
            <h1 className="font-mona text-3xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
              Profile
            </h1>
            <p className="text-sm text-[#A1A1AA]">
              Sign in or create a free campus account to submit events, edit pending drafts,
              and track your personal Registered & Attended history.
            </p>
          </div>

          <div
            role="group"
            aria-label="Authentication mode"
            className="grid grid-cols-2 p-1 bg-[#0A0A0C] border border-[#262630] rounded-full"
          >
            <button
              type="button"
              onClick={() => {
                setAuthMode('signin');
                setLoginError(null);
              }}
              className={`min-h-[38px] rounded-full text-xs font-semibold transition-colors ${
                authMode === 'signin'
                  ? 'bg-[#F43F5E] text-white'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setLoginError(null);
              }}
              className={`min-h-[38px] rounded-full text-xs font-semibold transition-colors ${
                authMode === 'signup'
                  ? 'bg-[#F59E0B] text-[#0A0A0C]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              Create Account
            </button>
          </div>

          {loginError && (
            <div className="p-3.5 rounded-2xl bg-[#F43F5E]/10 border border-[#F43F5E]/35 text-xs text-[#FDA4AF]">
              {loginError}
            </div>
          )}

          {loginSuccess && (
            <div className="p-3.5 rounded-2xl bg-[#10B981]/10 border border-[#10B981]/35 text-xs text-[#34D399]">
              {loginSuccess}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {authMode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={authFullName}
                  onChange={(e) => setAuthFullName(e.target.value)}
                  placeholder="e.g., Aarav Sharma"
                  className="w-full h-11 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="you@campus.edu"
                className="w-full h-11 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full h-11 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-2 h-11 text-sm font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors disabled:opacity-50"
            >
              {authMode === 'signup' ? (
                <UserPlus className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>
                {signingIn
                  ? 'Please Wait...'
                  : authMode === 'signup'
                    ? 'Create Campus Account'
                    : 'Sign In with Email'}
              </span>
            </button>
          </form>

          {authProvider !== 'sandbox' && (
            <div className="pt-4 border-t border-[#262630] space-y-3">
              <p className="text-[11px] text-center text-[#71717A]">
                Or continue instantly with Google
              </p>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleLoginClick()}
                className="w-full inline-flex items-center justify-center gap-2 h-11 text-sm font-semibold text-[#F4F4F6] bg-[#1C1C24] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors disabled:opacity-50"
              >
                <LogIn className="w-4 h-4 text-[#F59E0B]" />
                <span>
                  {authMode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const roleMeta = getRoleBadgeMeta(userRole);
  const RoleIcon = roleMeta.Icon;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-24 space-y-8">
      {/* Unified Profile Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#262630] pb-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mona text-3xl sm:text-4xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
              Profile
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${roleMeta.badgeClass}`}
            >
              <RoleIcon className="w-3.5 h-3.5" />
              <span>{roleMeta.label}</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
            <span>
              Signed in as <strong className="text-[#F4F4F6]">{user.displayName || user.email}</strong>
            </span>
            {user.displayName && user.email && (
              <>
                <span aria-hidden="true">·</span>
                <span>{user.email}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <code className="px-2 py-0.5 rounded-full bg-[#131318] border border-[#262630] text-[11px] text-[#F59E0B]">
              UID: {user.uid}
            </code>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (!isSeeded || !hasBackendEvents) && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedClick()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0A0A0C] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-full transition-colors disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              <span>
                {seeding ? 'Syncing...' : 'Publish Starter Campus Lineup'}
              </span>
            </button>
          )}

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    `evegallery-backup-${zonedNow.dateStr}.json`,
                    buildBackupJson(events, memories),
                    'application/json'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F4F4F6] bg-[#131318] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors"
              >
                <FileJson className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerFileDownload(
                    `evegallery-events-${zonedNow.dateStr}.csv`,
                    buildEventsCsv(events),
                    'text/csv;charset=utf-8'
                  );
                  window.setTimeout(() => {
                    triggerFileDownload(
                      `evegallery-memories-${zonedNow.dateStr}.csv`,
                      buildMemoriesCsv(memories),
                      'text/csv;charset=utf-8'
                    );
                  }, 140);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F4F4F6] bg-[#131318] border border-[#262630] hover:border-[#10B981] rounded-full transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#10B981]" />
                <span>Export CSV</span>
              </button>
            </>
          )}

          {onOpenLogoManager && (
            <button
              type="button"
              onClick={onOpenLogoManager}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#FBBF24] bg-[#131318] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors"
            >
              <Shapes className="w-3.5 h-3.5" />
              <span>Club Logos ({clubLogos.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenNewEvent('manual')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors"
          >
            <FileEdit className="w-3.5 h-3.5" />
            <span>{isAdmin ? '+ Add Event (Manual)' : '+ Submit Event'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenNewEvent('ai')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#F4F4F6] bg-[#131318] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F43F5E]" />
            <span>Extract from Poster</span>
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#F4F4F6] bg-[#131318] border border-[#262630] hover:border-[#3F3F4E] rounded-full transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-4 bg-[#F43F5E]/10 border border-[#F43F5E]/35 rounded-2xl text-xs text-[#FDA4AF]">
          {actionError}
        </div>
      )}

      {actionNotice && (
        <div className="p-4 bg-[#10B981]/10 border border-[#10B981]/35 rounded-2xl text-xs text-[#34D399]">
          {actionNotice}
        </div>
      )}

      {/* Personal Campus Stats Summary (All Logged-in Users) */}
      <CampusStatsStrip
        events={events.filter((e) => e.status === 'approved')}
        trackingMap={trackingMap}
        title="My Personal Campus Stats"
      />

      {/* My Event Submissions (Visible for All Signed-In Users) */}
      <section className="bg-[#131318] border border-[#262630] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#262630] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
              My Submitted Events
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Events you uploaded or submitted manually. Pending items stay editable until an
              Admin approves or declines them.
            </p>
          </div>
          <span className="text-xs font-medium px-3 py-1 rounded-full bg-[#0A0A0C] border border-[#262630] text-[#A1A1AA] tabular-nums">
            {myEvents.length} {myEvents.length === 1 ? 'Submission' : 'Submissions'}
          </span>
        </div>

        {myEvents.length === 0 ? (
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#A1A1AA]">
            <span>
              You have not submitted any events from this account yet. Submit a poster or
              manual entry to route it for Admin approval.
            </span>
            <button
              type="button"
              onClick={() => onOpenNewEvent('manual')}
              className="self-start sm:self-auto px-4 py-2 rounded-full bg-[#F43F5E] text-white font-semibold hover:bg-[#E11D48] transition-colors shrink-0"
            >
              + Submit First Event
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#262630]">
            {myEvents.map((evt) => {
              const statusBadge =
                evt.status === 'approved'
                  ? {
                      text: 'Published',
                      cls: 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35',
                    }
                  : evt.status === 'rejected'
                    ? {
                        text: 'Declined',
                        cls: 'bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/35',
                      }
                    : {
                        text: 'Pending Review',
                        cls: 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35',
                      };
              return (
                <div
                  key={evt.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#191920] transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadge.cls}`}
                      >
                        {statusBadge.text}
                      </span>
                      <span className="text-xs text-[#A1A1AA] tabular-nums">
                        {formatEventDateRange(evt.date, evt.endDate)} · {evt.time}
                      </span>
                      <span className="text-xs font-semibold text-[#FBBF24]">{evt.fee}</span>
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-bold text-[#F4F4F6] truncate">
                      {evt.title}
                    </h3>
                    <div className="text-xs text-[#A1A1AA]">
                      {evt.organizingClub} · {evt.eventType} · {evt.mode}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {evt.status === 'approved' && (
                      <button
                        type="button"
                        onClick={() => onInspectEvent(evt)}
                        className="px-3.5 py-1.5 text-xs font-medium text-[#F4F4F6] bg-[#0A0A0C] border border-[#262630] hover:border-[#3F3F4E] rounded-full transition-colors"
                      >
                        View Live Card
                      </button>
                    )}

                    {(evt.status === 'pending_approval' || isAdmin) && (
                      <button
                        type="button"
                        onClick={() => onEditEvent(evt)}
                        className="px-3.5 py-1.5 text-xs font-medium text-[#F4F4F6] bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors"
                      >
                        Edit Draft
                      </button>
                    )}

                    {evt.status === 'pending_approval' &&
                      (confirmWithdrawId === evt.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void onWithdrawOwnEvent(evt.id);
                              setConfirmWithdrawId(null);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#F43F5E] rounded-full"
                          >
                            Confirm Withdraw
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmWithdrawId(null)}
                            className="px-2.5 py-1.5 text-xs text-[#A1A1AA]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmWithdrawId(evt.id)}
                          className="px-3.5 py-1.5 text-xs font-medium text-[#FDA4AF] bg-[#F43F5E]/10 border border-[#F43F5E]/30 hover:bg-[#F43F5E]/20 rounded-full transition-colors"
                        >
                          Withdraw
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Admin & Superadmin Moderation Sections */}
      {isAdmin && (
        <>
          {/* KPI Overview */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            {[
              { label: 'Pending Review', val: stats.pending, accent: 'text-[#F43F5E]' },
              { label: 'Approved', val: stats.total, accent: 'text-[#F4F4F6]' },
              { label: 'Approaching', val: stats.upcoming, accent: 'text-[#F59E0B]' },
              { label: 'Completed', val: stats.completed, accent: 'text-[#71717A]' },
              { label: 'Registered', val: stats.registered, accent: 'text-[#10B981]' },
              { label: 'Attended', val: stats.attended, accent: 'text-[#F59E0B]' },
              { label: 'Memories', val: stats.memories, accent: 'text-[#F4F4F6]' },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-[#131318] border border-[#262630] rounded-2xl p-4"
              >
                <div className="text-xs font-medium text-[#71717A]">{kpi.label}</div>
                <div className={`font-mona text-3xl font-bold mt-1 tabular-nums ${kpi.accent}`}>
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          {/* Admin Bulk Poster Upload */}
          <AdminBulkUploadPanel
            existingEvents={events}
            clubLogos={clubLogos}
            autoExtractDefault={autoExtractDefault}
            onSaveEvent={onSaveEvent}
          />

          {/* Pending Approval Queue */}
          <section className="bg-[#131318] border border-[#F59E0B]/40 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#262630] flex items-center justify-between gap-3 bg-[#17151C]">
              <div>
                <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                  Pending Approval Queue
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Review member & visitor submissions before publishing to the campus Timeline
                  and Calendar.
                </p>
              </div>
              <span className="text-xs font-medium px-3 py-1 rounded-full bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30 tabular-nums">
                {pendingEvents.length} Pending
              </span>
            </div>

            {pendingEvents.length === 0 ? (
              <div className="p-5 text-xs text-[#A1A1AA]">
                No pending submissions in the moderation queue.
              </div>
            ) : (
              <div className="divide-y divide-[#262630]">
                {pendingEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#191920] transition-colors"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      {evt.posterUrl && (
                        <img
                          src={evt.posterUrl}
                          alt={evt.title}
                          referrerPolicy="no-referrer"
                          className="w-16 h-20 object-cover rounded-xl border border-[#262630] shrink-0"
                        />
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#FBBF24] tabular-nums">
                          <span>{formatEventDateRange(evt.date, evt.endDate)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{evt.time}</span>
                          <span aria-hidden="true">·</span>
                          <span>{evt.mode}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold">{evt.fee}</span>
                        </div>
                        <h3 className="font-display text-lg font-bold text-[#F4F4F6] truncate">
                          {evt.title}
                        </h3>
                        <div className="text-xs text-[#A1A1AA]">
                          {evt.organizingClub} · {evt.eventType}
                          {evt.venue ? ` · ${evt.venue}` : ''}
                          {evt.registrationDeadline ? ` · Due ${evt.registrationDeadline}` : ''}
                        </div>
                        {(evt.notes || evt.description) && (
                          <p className="text-xs text-[#A1A1AA] line-clamp-2 pt-1">
                            {evt.notes || evt.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditEvent(evt)}
                        className="px-3.5 py-1.5 text-xs font-medium text-[#F4F4F6] bg-[#0A0A0C] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors"
                      >
                        Inspect & Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void onApproveEvent(evt.id)}
                        className="px-4 py-1.5 text-xs font-semibold text-[#0A0A0C] bg-[#10B981] hover:bg-[#34D399] rounded-full transition-colors"
                      >
                        Approve & Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => void onRejectEvent(evt.id)}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#F43F5E]/80 hover:bg-[#F43F5E] rounded-full transition-colors"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Event Management Table */}
          <section className="bg-[#131318] border border-[#262630] rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-[#262630] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                  Manage Events & Tracking
                </h2>
                {!isSuperAdmin && (
                  <p className="text-[11px] text-[#71717A] mt-0.5">
                    Admins can create, edit, and moderate events. Permanent deletion is reserved
                    for Superadmins.
                  </p>
                )}
              </div>
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filter table by title or club..."
                className="w-full sm:w-64 h-9 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-full text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#262630] bg-[#0E0E12] text-xs font-medium text-[#71717A]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4">Mode</th>
                    <th className="py-3 px-4">Fee</th>
                    <th className="py-3 px-4 text-center">Registered</th>
                    <th className="py-3 px-4 text-center">Attended</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#262630]/70 text-sm">
                  {filteredTableEvents.map((evt) => {
                    const track = trackingMap[evt.id];
                    return (
                      <tr key={evt.id} className="hover:bg-[#191920] transition-colors">
                        <td className="py-3 px-4 text-xs text-[#F4F4F6] whitespace-nowrap tabular-nums">
                          {formatEventDateRange(evt.date, evt.endDate)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-display font-semibold text-[#F4F4F6]">
                            {evt.title}
                          </div>
                          <div className="text-xs text-[#A1A1AA]">
                            {evt.organizingClub} · {evt.eventType}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#A1A1AA] whitespace-nowrap">
                          {evt.mode}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold text-[#FBBF24] whitespace-nowrap tabular-nums">
                          {evt.fee}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            disabled={Boolean(evt.isDemoSeed)}
                            onClick={() =>
                              onToggleTracking(evt.id, 'registered', !track?.registered)
                            }
                            title={
                              evt.isDemoSeed
                                ? 'Publish starter lineup first'
                                : 'Toggle Registered'
                            }
                            className={`w-5 h-5 rounded-full border inline-flex items-center justify-center transition-colors disabled:opacity-40 ${
                              track?.registered
                                ? 'bg-[#10B981] border-[#10B981] text-[#0A0A0C]'
                                : 'bg-[#0A0A0C] border-[#3F3F4E] hover:border-[#10B981]'
                            }`}
                          >
                            {track?.registered && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            disabled={Boolean(evt.isDemoSeed)}
                            onClick={() =>
                              onToggleTracking(evt.id, 'attended', !track?.attended)
                            }
                            title={
                              evt.isDemoSeed
                                ? 'Publish starter lineup first'
                                : 'Toggle Attended'
                            }
                            className={`w-5 h-5 rounded-full border inline-flex items-center justify-center transition-colors disabled:opacity-40 ${
                              track?.attended
                                ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0A0A0C]'
                                : 'bg-[#0A0A0C] border-[#3F3F4E] hover:border-[#F59E0B]'
                            }`}
                          >
                            {track?.attended && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {evt.isDemoSeed ? (
                            <span className="text-xs text-[#71717A]">Preview Seed</span>
                          ) : confirmDeleteId === evt.id ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeleteEvent(evt.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-3 py-1 text-xs font-semibold bg-[#F43F5E] text-white rounded-full"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 text-xs text-[#A1A1AA] hover:text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onEditEvent(evt)}
                                aria-label={`Edit ${evt.title}`}
                                className="p-1.5 text-[#A1A1AA] hover:text-[#F59E0B] rounded-full hover:bg-[#262630] transition-colors"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(evt.id)}
                                  aria-label={`Delete ${evt.title}`}
                                  title="Superadmin permanent delete"
                                  className="p-1.5 text-[#A1A1AA] hover:text-[#F43F5E] rounded-full hover:bg-[#262630] transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Hall of Memories & Superadmin Access Control */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section
              className={`${
                isSuperAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
              } bg-[#131318] border border-[#262630] rounded-2xl p-5 space-y-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                    Hall of Memories Journal
                  </h2>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Log multi-photo memories, manage private drafts, and edit reflections.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenNewMemory}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0A0A0C] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-full transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Add New Memory</span>
                </button>
              </div>

              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {memories.map((m) => {
                  const photoCount =
                    m.imageUrls && m.imageUrls.length > 0 ? m.imageUrls.length : m.imageUrl ? 1 : 0;
                  return (
                    <div
                      key={m.id}
                      className="p-3.5 bg-[#0A0A0C] border border-[#262630] rounded-2xl flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {m.imageUrl && (
                          <img
                            src={m.imageUrl}
                            alt={m.eventTitle}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-xl object-cover border border-[#262630] shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display font-semibold text-sm text-[#F4F4F6] truncate">
                              {m.eventTitle}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                m.visibility === 'private'
                                  ? 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                                  : 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35'
                              }`}
                            >
                              {m.visibility === 'private' ? (
                                <EyeOff className="w-2.5 h-2.5" />
                              ) : (
                                <Eye className="w-2.5 h-2.5" />
                              )}
                              {m.visibility === 'private' ? 'Private' : 'Public'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-[#A1A1AA] mt-0.5 tabular-nums">
                            <span>{m.eventDate}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Images className="w-3 h-3" />
                              {photoCount} photo{photoCount === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {m.isDemoSeed ? (
                        <span className="text-xs text-[#71717A] shrink-0">Preview Seed</span>
                      ) : confirmDeleteMemId === m.id ? (
                        <div className="inline-flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteMemory(m.id);
                              setConfirmDeleteMemId(null);
                            }}
                            className="px-3 py-1 text-xs font-semibold bg-[#F43F5E] text-white rounded-full"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMemId(null)}
                            className="px-2 py-1 text-xs text-[#A1A1AA]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEditMemory(m)}
                            aria-label={`Edit ${m.eventTitle}`}
                            className="p-1.5 text-[#A1A1AA] hover:text-[#F59E0B] rounded-full hover:bg-[#262630] transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMemId(m.id)}
                              aria-label={`Delete ${m.eventTitle}`}
                              title="Superadmin permanent delete"
                              className="p-1.5 text-[#A1A1AA] hover:text-[#F43F5E] rounded-full hover:bg-[#262630] transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Superadmin-Only Admin Role Management */}
            {isSuperAdmin && (
              <section className="lg:col-span-5 bg-[#131318] border border-[#F43F5E]/35 rounded-2xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Crown className="w-4 h-4 text-[#F43F5E]" />
                  <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                    Admin & Role Management
                  </h2>
                </div>
                <p className="text-xs text-[#A1A1AA]">
                  Superadmin control: add coordinators, promote Admins to Superadmin, or revoke
                  elevated access at any time.
                </p>

                <form onSubmit={handleAddAdminSubmit} className="space-y-2.5">
                  {authProvider !== 'supabase' && (
                    <input
                      type="text"
                      required={authProvider === 'firebase'}
                      value={newAdminUid}
                      onChange={(e) => setNewAdminUid(e.target.value)}
                      placeholder={
                        authProvider === 'firebase'
                          ? 'Firebase User UID *'
                          : 'User UID (optional for sandbox)'
                      }
                      className="w-full h-10 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                    />
                  )}
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="User Email Address *"
                    className="w-full h-10 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newAdminName}
                      onChange={(e) => setNewAdminName(e.target.value)}
                      placeholder="Name (optional)"
                      className="h-10 px-3 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                    />
                    <select
                      aria-label="Assigned role"
                      value={newAdminRole}
                      onChange={(e) =>
                        setNewAdminRole(
                          e.target.value === 'superadmin' ? 'superadmin' : 'admin'
                        )
                      }
                      className="h-10 px-3 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs font-medium text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                    >
                      <option value="admin" className="bg-[#131318]">
                        Admin
                      </option>
                      <option value="superadmin" className="bg-[#131318]">
                        Superadmin
                      </option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="w-full h-10 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors"
                  >
                    Assign Role
                  </button>
                </form>

                <div className="pt-3 border-t border-[#262630] space-y-2 max-h-[260px] overflow-y-auto pr-1">
                  <div className="p-3 bg-[#0A0A0C] border border-[#F43F5E]/40 rounded-2xl text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[#F4F4F6] font-medium truncate">
                        {PRIMARY_ADMIN_EMAIL}
                      </div>
                      <div className="text-[11px] text-[#71717A]">Root Owner</div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F43F5E]/15 text-[#FDA4AF] border border-[#F43F5E]/35 text-[10px] font-semibold shrink-0">
                      Primary Superadmin
                    </span>
                  </div>

                  {admins
                    .filter(
                      (adm) =>
                        adm.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL.toLowerCase()
                    )
                    .map((adm) => {
                      const nextRole: AdminAssignableRole =
                        adm.role === 'superadmin' ? 'admin' : 'superadmin';
                      return (
                        <div
                          key={adm.uid}
                          className="p-3 bg-[#0A0A0C] border border-[#262630] rounded-2xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[#F4F4F6] font-medium truncate">
                                {adm.email}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                                  adm.role === 'superadmin'
                                    ? 'bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/35'
                                    : 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                                }`}
                              >
                                {adm.role === 'superadmin' ? 'Superadmin' : 'Admin'}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#71717A] truncate">
                              {adm.displayName ? `${adm.displayName} · ` : ''}
                              {adm.uid}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateAdminRole(adm.uid, adm.email, nextRole)
                              }
                              className="px-2.5 py-1 rounded-full bg-[#131318] border border-[#262630] hover:border-[#F59E0B] text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors"
                            >
                              {adm.role === 'superadmin' ? 'Make Admin' : 'Make Superadmin'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onRemoveAdmin(adm.uid, adm.email)}
                              className="text-[11px] font-semibold text-[#F43F5E] hover:underline"
                            >
                              Revoke
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            )}
          </div>

          {/* Superadmin Destructive Controls */}
          {isSuperAdmin && (
            <section className="bg-[#131318] border border-[#F43F5E]/45 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-[#F43F5E]" />
                <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                  Superadmin Destructive Controls
                </h2>
              </div>
              <p className="text-xs text-[#A1A1AA]">
                Permanent destructive operations are strictly guarded for Superadmin accounts.
                Export a JSON or CSV backup above before purging archive data.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#F4F4F6]">
                      Purge Declined Submissions ({rejectedCount})
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-1">
                      Permanently remove all events marked as declined/rejected from the database.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={rejectedCount === 0 || purgingAction !== 'none'}
                    onClick={() => void handlePurgeRejectedClick()}
                    className="self-start inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FDA4AF] bg-[#F43F5E]/15 border border-[#F43F5E]/40 hover:bg-[#F43F5E]/25 rounded-full transition-colors disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {purgingAction === 'rejected' ? 'Purging...' : 'Purge Rejected Events'}
                    </span>
                  </button>
                </div>

                <div className="p-4 bg-[#0A0A0C] border border-[#F43F5E]/35 rounded-2xl space-y-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#F43F5E] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-semibold text-[#F4F4F6]">
                        Clear Entire Archive (Events & Memories)
                      </div>
                      <p className="text-xs text-[#A1A1AA] mt-0.5">
                        Deletes all events, personal tracking flags, and Hall of Memories entries.
                        User accounts & admin roles stay intact.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={purgeConfirmText}
                      onChange={(e) => setPurgeConfirmText(e.target.value)}
                      placeholder="Type CLEAR to confirm"
                      aria-label="Type CLEAR to confirm clearing archive"
                      className="flex-1 min-w-[160px] h-9 px-3 bg-[#131318] border border-[#262630] rounded-full text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F43F5E]"
                    />
                    <button
                      type="button"
                      disabled={
                        purgeConfirmText.trim().toUpperCase() !== 'CLEAR' ||
                        purgingAction !== 'none'
                      }
                      onClick={() => void handleClearAllClick()}
                      className="px-4 h-9 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors disabled:opacity-40"
                    >
                      {purgingAction === 'all' ? 'Clearing...' : 'Clear Archive'}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
