import React from 'react';
import {
  AlarmClock,
  Check,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Moon,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  AppUser,
  OptionalTabKey,
  UserRole,
  UserViewPreferences,
} from '../types/evegallery';
import { TIMEZONE_OPTIONS } from '../utils/timezone';
import { OPTIONAL_TAB_LIST } from '../utils/userSettings';

interface SettingsViewProps {
  user: AppUser | null;
  userRole: UserRole;
  settings: UserViewPreferences;
  onUpdateSettings: (next: UserViewPreferences) => void;
  onResetSettings: () => void;
  onGoToProfile: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  userRole,
  settings,
  onUpdateSettings,
  onResetSettings,
  onGoToProfile,
}) => {
  const toggleTab = (key: OptionalTabKey) => {
    onUpdateSettings({
      ...settings,
      visibleTabs: {
        ...settings.visibleTabs,
        [key]: !settings.visibleTabs[key],
      },
    });
  };

  const setAllOptionalTabs = (enabled: boolean) => {
    onUpdateSettings({
      ...settings,
      visibleTabs: {
        posters: enabled,
        clubs: enabled,
        deadlines: enabled,
        calendar: enabled,
        memories: enabled,
      },
    });
  };

  const enabledCount = Object.values(settings.visibleTabs).filter(Boolean).length;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 pb-24 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#262630] pb-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#F59E0B]">
            <Sliders className="w-3.5 h-3.5" />
            <span>Workspace & Navigation Preferences</span>
          </div>
          <h1 className="font-mona text-3xl sm:text-4xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            Settings
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            Customize which EveGallery tabs and modules appear in your navigation bar and
            timeline. Changes save automatically on this browser.
          </p>
        </div>

        <button
          type="button"
          onClick={onResetSettings}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-[#F4F4F6] bg-[#131318] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span>Reset Preferences</span>
        </button>
      </div>

      {/* Account Scope Indicator */}
      <section className="bg-[#131318] border border-[#262630] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-[#A1A1AA]">Active Experience Scope</div>
          <div className="text-sm text-[#F4F4F6]">
            {user ? (
              <>
                Personalizing view for <strong className="text-[#F4F4F6]">{user.email}</strong> (
                <span className="capitalize text-[#F59E0B] font-medium">{userRole}</span>)
              </>
            ) : (
              'Personalizing view for your current guest browser session'
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onGoToProfile}
          className="self-start sm:self-auto px-4 py-2 text-xs font-semibold text-[#F4F4F6] bg-[#0A0A0C] border border-[#262630] hover:border-[#F43F5E] rounded-full transition-colors whitespace-nowrap"
        >
          {user ? 'Open Profile' : 'Sign In / Profile'}
        </button>
      </section>

      {/* Visible Navigation Tabs */}
      <section className="bg-[#131318] border border-[#262630] rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-[#262630] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#F43F5E]" />
              <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                Visible Navigation Views
              </h2>
            </div>
            <p className="text-xs text-[#A1A1AA] mt-1">
              Hide sections you do not need (for example, Deadlines or Calendar). Core{' '}
              <strong className="text-[#F4F4F6]">Timeline</strong>,{' '}
              <strong className="text-[#F4F4F6]">Settings</strong>, and{' '}
              <strong className="text-[#F4F4F6]">Profile</strong> tabs remain pinned.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAllOptionalTabs(true)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                enabledCount === OPTIONAL_TAB_LIST.length
                  ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#34D399]'
                  : 'bg-[#0A0A0C] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              Show All
            </button>
            <button
              type="button"
              onClick={() => setAllOptionalTabs(false)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                enabledCount === 0
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#FBBF24]'
                  : 'bg-[#0A0A0C] border-[#262630] text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              Timeline Minimal
            </button>
          </div>
        </div>

        <div className="divide-y divide-[#262630]">
          {/* Always-on core indicator */}
          <div className="p-4 sm:px-5 flex items-center justify-between gap-4 bg-[#0E0E13]">
            <div>
              <div className="font-display text-sm font-semibold text-[#F4F4F6]">
                Timeline, Settings & Profile
              </div>
              <div className="text-xs text-[#71717A]">
                Core navigation tabs always stay accessible so you can change preferences anytime.
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#262630] text-[#A1A1AA] text-[11px] font-semibold whitespace-nowrap">
              Always On
            </span>
          </div>

          {OPTIONAL_TAB_LIST.map((item) => {
            const enabled = settings.visibleTabs[item.key];
            return (
              <div
                key={item.key}
                className="p-4 sm:px-5 flex items-center justify-between gap-4 hover:bg-[#191920] transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-display text-base font-semibold text-[#F4F4F6] flex items-center gap-2">
                    <span>{item.label}</span>
                  </div>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">{item.description}</p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`Toggle ${item.label} tab`}
                  onClick={() => toggleTab(item.key)}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors shrink-0 ${
                    enabled
                      ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#34D399]'
                      : 'bg-[#0A0A0C] border-[#262630] text-[#71717A] hover:text-[#A1A1AA]'
                  }`}
                >
                  {enabled ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Visible</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hidden</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Experience & Display Preferences */}
      <section className="bg-[#131318] border border-[#262630] rounded-2xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#F59E0B]" />
          <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
            Display & Timezone Defaults
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Closing Soon Timeline Pill */}
          <div className="p-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F4F4F6]">
                <AlarmClock className="w-4 h-4 text-[#F43F5E]" />
                <span>Closing Soon Banner</span>
              </div>
              <p className="text-xs text-[#A1A1AA]">
                Show the 72-hour deadline alert pill in the Timeline header.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.showClosingSoonAlert}
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  showClosingSoonAlert: !settings.showClosingSoonAlert,
                })
              }
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold border transition-colors shrink-0 ${
                settings.showClosingSoonAlert
                  ? 'bg-[#F43F5E]/20 border-[#F43F5E]/50 text-[#FDA4AF]'
                  : 'bg-[#131318] border-[#262630] text-[#71717A]'
              }`}
            >
              {settings.showClosingSoonAlert ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Hall of Memories Card Style */}
          <div className="p-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F4F4F6]">
                {settings.memoriesDarkCards ? (
                  <Moon className="w-4 h-4 text-[#F59E0B]" />
                ) : (
                  <Sun className="w-4 h-4 text-[#F59E0B]" />
                )}
                <span>Memories Card Theme</span>
              </div>
              <p className="text-xs text-[#A1A1AA]">
                Choose sleek dark charcoal cards or warm archival off-white cards.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.memoriesDarkCards}
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  memoriesDarkCards: !settings.memoriesDarkCards,
                })
              }
              className={`inline-flex items-center gap-1 min-h-[36px] px-3.5 rounded-full text-xs font-semibold border transition-colors shrink-0 ${
                settings.memoriesDarkCards
                  ? 'bg-[#131318] border-[#3F3F4E] text-[#F4F4F6]'
                  : 'bg-[#F7F5F0] border-[#E4DFD3] text-[#18181B]'
              }`}
            >
              <Check className="w-3 h-3" />
              <span>{settings.memoriesDarkCards ? 'Dark' : 'Paper'}</span>
            </button>
          </div>
        </div>

        {/* Optional AI / OCR Poster Extractor Default */}
        <div className="p-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F4F4F6]">
              <Sparkles className="w-4 h-4 text-[#F43F5E]" />
              <span>Auto-Extract Details on Poster Upload</span>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Manual entry is the default. Turn ON if you want uploaded posters to automatically run
              AI/OCR extraction (may make mistakes; you can always extract on demand inside the form).
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.autoExtractPosters)}
            onClick={() =>
              onUpdateSettings({
                ...settings,
                autoExtractPosters: !settings.autoExtractPosters,
              })
            }
            className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold border transition-colors shrink-0 ${
              settings.autoExtractPosters
                ? 'bg-[#F43F5E]/20 border-[#F43F5E]/50 text-[#FDA4AF]'
                : 'bg-[#131318] border-[#262630] text-[#71717A]'
            }`}
          >
            {settings.autoExtractPosters ? 'ON' : 'OFF (Manual)'}
          </button>
        </div>

        {/* Default Rollover Timezone */}
        <div className="p-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F4F4F6]">
              <Globe className="w-4 h-4 text-[#F59E0B]" />
              <span>Default Midnight Rollover Timezone</span>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Controls when events roll over from Approaching to Completed at 12:00 AM.
            </p>
          </div>
          <select
            aria-label="Default rollover timezone"
            value={settings.defaultTimezone}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                defaultTimezone: e.target.value,
              })
            }
            className="min-h-[42px] px-3.5 bg-[#131318] border border-[#262630] rounded-xl text-xs font-medium text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
          >
            {TIMEZONE_OPTIONS.map((tz) => (
              <option key={tz.id} value={tz.id} className="bg-[#131318]">
                {tz.label} ({tz.shortCode}, {tz.offsetLabel})
              </option>
            ))}
          </select>
        </div>
      </section>
    </div>
  );
};
