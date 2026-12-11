import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  Building2,
  CalendarDays,
  Camera,
  Clock3,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  Sliders,
  User,
  X,
} from 'lucide-react';
import { OptionalTabKey, ViewTab } from '../types/evegallery';
import { getPathForTab } from '../lib/appRoutes';
import { EveGalleryEmblem } from './EveGalleryLogo';

interface NavbarProps {
  activeTab: ViewTab;
  onTabChange: (tab: ViewTab) => void;
  onOpenUploadModal: () => void;
  visibleTabs: Record<OptionalTabKey, boolean>;
  urgentDeadlineCount?: number;
  userDisplayLabel?: string | null;
}

interface TabDef {
  id: ViewTab;
  label: string;
  mobileLabel: string;
  subtitle: string;
  optionalKey?: OptionalTabKey;
  Icon: React.ComponentType<{ className?: string }>;
}

const ALL_TABS: TabDef[] = [
  {
    id: 'timeline',
    label: 'Timeline',
    mobileLabel: 'Timeline',
    subtitle: 'Chronological dual-track campus schedule',
    Icon: Clock3,
  },
  {
    id: 'posters',
    label: 'Posters',
    mobileLabel: 'Posters',
    subtitle: 'High-resolution event poster masonry wall',
    optionalKey: 'posters',
    Icon: LayoutGrid,
  },
  {
    id: 'clubs',
    label: 'Clubs',
    mobileLabel: 'Clubs',
    subtitle: 'Organizers directory & hosted events',
    optionalKey: 'clubs',
    Icon: Building2,
  },
  {
    id: 'deadlines',
    label: 'Deadlines',
    mobileLabel: 'Deadlines',
    subtitle: 'Closing Soon registration countdown radar',
    optionalKey: 'deadlines',
    Icon: AlarmClock,
  },
  {
    id: 'calendar',
    label: 'Calendar',
    mobileLabel: 'Calendar',
    subtitle: 'Interactive Month, Week & Day view',
    optionalKey: 'calendar',
    Icon: CalendarDays,
  },
  {
    id: 'memories',
    label: 'Memories',
    mobileLabel: 'Memories',
    subtitle: 'Hall of Memories journal & photo archive',
    optionalKey: 'memories',
    Icon: Camera,
  },
  {
    id: 'settings',
    label: 'Settings',
    mobileLabel: 'Settings',
    subtitle: 'Customize visible tabs & display preferences',
    Icon: Sliders,
  },
  {
    id: 'profile',
    label: 'Profile',
    mobileLabel: 'Profile',
    subtitle: 'Account, submissions, stats & moderation',
    Icon: User,
  },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  onOpenUploadModal,
  visibleTabs,
  urgentDeadlineCount = 0,
}) => {
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  const enabledTabs = useMemo(() => {
    return ALL_TABS.filter((tab) =>
      tab.optionalKey ? visibleTabs[tab.optionalKey] : true
    );
  }, [visibleTabs]);

  // Mobile bar: up to 4 primary buttons + More button when overflow exists
  const { mobilePrimaryTabs, mobileMoreTabs } = useMemo(() => {
    if (enabledTabs.length <= 5) {
      return {
        mobilePrimaryTabs: enabledTabs,
        mobileMoreTabs: [] as TabDef[],
      };
    }

    const priorityIds: ViewTab[] = ['timeline', 'posters', 'deadlines', 'calendar'];
    const primary: TabDef[] = [];
    for (const pid of priorityIds) {
      const found = enabledTabs.find((t) => t.id === pid);
      if (found && primary.length < 4) {
        primary.push(found);
      }
    }
    for (const t of enabledTabs) {
      if (primary.length >= 4) break;
      if (!primary.some((p) => p.id === t.id)) {
        primary.push(t);
      }
    }
    const primaryIdsSet = new Set(primary.map((p) => p.id));
    const more = enabledTabs.filter((t) => !primaryIdsSet.has(t.id));
    return {
      mobilePrimaryTabs: primary,
      mobileMoreTabs: more,
    };
  }, [enabledTabs]);

  const isMoreActive = mobileMoreTabs.some((t) => t.id === activeTab);

  const handleTabLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    tab: ViewTab
  ) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    setMoreSheetOpen(false);
    onTabChange(tab);
  };

  const mobileGridColsClass =
    mobileMoreTabs.length > 0 || mobilePrimaryTabs.length === 5
      ? 'grid-cols-5'
      : mobilePrimaryTabs.length === 4
        ? 'grid-cols-4'
        : 'grid-cols-3';

  return (
    <>
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[#0A0A0C]/85 border-b border-[#262630]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 md:gap-4">
          {/* Zone 1: Geometric SVG Emblem + CamelCase EveGallery Wordmark */}
          <a
            href={getPathForTab('timeline')}
            onClick={(event) => handleTabLinkClick(event, 'timeline')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] rounded-full min-h-[44px] py-1 px-1"
            aria-label="EveGallery Home"
          >
            <EveGalleryEmblem width={34} height={22} />
            <span className="font-mona text-lg sm:text-[22px] font-bold tracking-[-0.02em] text-[#F4F4F6]">
              EveGallery
            </span>
          </a>

          {/* Zone 2: Center Navigation Tabs (Desktop >= 768px) */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-1 lg:gap-1.5 overflow-x-auto no-scrollbar min-w-0"
          >
            {enabledTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <a
                  key={tab.id}
                  href={getPathForTab(tab.id)}
                  onClick={(event) => handleTabLinkClick(event, tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3.5 py-1.5 text-xs lg:text-sm font-medium rounded-full whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                    isActive
                      ? 'bg-[#131318] text-[#F4F4F6] border border-[#3F3F4E]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6] border border-transparent'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === 'deadlines' && urgentDeadlineCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#F43F5E]/20 border border-[#F43F5E]/40 text-[10px] font-bold text-[#FDA4AF] leading-none tabular-nums">
                      {urgentDeadlineCount}
                    </span>
                  )}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Primary Upload Pill CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] md:min-h-0 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors whitespace-nowrap shrink-0 shadow-[0_0_24px_rgba(244,63,94,0.24)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="md:hidden">Add</span>
              <span className="hidden md:inline">Add Event</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Sticky Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Mobile Navigation"
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0A0A0C]/95 backdrop-blur-md border-t border-[#262630] grid ${mobileGridColsClass} items-center px-1`}
      >
        {mobilePrimaryTabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const Icon = tab.Icon;
          return (
            <a
              key={tab.id}
              href={getPathForTab(tab.id)}
              onClick={(event) => handleTabLinkClick(event, tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[44px] min-w-[44px] h-full flex flex-col items-center justify-center gap-1 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                isActive
                  ? 'text-[#F43F5E]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5 shrink-0" />
                {tab.id === 'deadlines' && urgentDeadlineCount > 0 && (
                  <span
                    aria-label={`${urgentDeadlineCount} closing soon`}
                    className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[#F43F5E] text-[9px] font-bold text-white flex items-center justify-center leading-none tabular-nums"
                  >
                    {urgentDeadlineCount}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] font-medium leading-none tracking-tight whitespace-nowrap ${
                  isActive ? 'text-[#F4F4F6] font-semibold' : 'text-[#A1A1AA]'
                }`}
              >
                {tab.mobileLabel}
              </span>
            </a>
          );
        })}

        {mobileMoreTabs.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreSheetOpen((prev) => !prev)}
            aria-expanded={moreSheetOpen}
            aria-label="More navigation tabs"
            className={`min-h-[44px] min-w-[44px] h-full flex flex-col items-center justify-center gap-1 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
              isMoreActive || moreSheetOpen
                ? 'text-[#F59E0B]'
                : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
            }`}
          >
            <MoreHorizontal className="w-5 h-5 shrink-0" />
            <span
              className={`text-[10px] font-medium leading-none tracking-tight whitespace-nowrap ${
                isMoreActive || moreSheetOpen
                  ? 'text-[#F4F4F6] font-semibold'
                  : 'text-[#A1A1AA]'
              }`}
            >
              More
            </span>
          </button>
        )}
      </nav>

      {/* Mobile "More" Bottom Sheet */}
      {moreSheetOpen && mobileMoreTabs.length > 0 && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end"
          onClick={() => setMoreSheetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="More EveGallery Sections"
        >
          <div
            className="w-full bg-[#131318] border-t border-[#262630] rounded-t-3xl p-5 pb-8 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-[#3F3F4E] mx-auto" />
            <div className="flex items-center justify-between">
              <h2 className="font-mona text-lg font-bold tracking-[-0.02em] text-[#F4F4F6]">
                More Sections
              </h2>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                aria-label="Close menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#A1A1AA] hover:text-white hover:bg-[#262630]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {mobileMoreTabs.map((item) => {
                const Icon = item.Icon;
                const isActive = activeTab === item.id;
                return (
                  <a
                    key={item.id}
                    href={getPathForTab(item.id)}
                    onClick={(event) => handleTabLinkClick(event, item.id)}
                    className={`w-full min-h-[56px] p-3.5 rounded-2xl border flex items-center gap-3.5 text-left transition-colors ${
                      isActive
                        ? 'bg-[#1B1822] border-[#F43F5E]/60 text-[#F4F4F6]'
                        : 'bg-[#0A0A0C] border-[#262630] text-[#F4F4F6] hover:border-[#3F3F4E]'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-[#F43F5E]/20 text-[#F43F5E]'
                          : 'bg-[#131318] text-[#F59E0B]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-mona text-sm font-bold text-[#F4F4F6]">
                        {item.id === 'memories' ? 'Hall of Memories' : item.label}
                      </div>
                      <div className="text-xs text-[#A1A1AA] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
