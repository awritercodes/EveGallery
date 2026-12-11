import { OptionalTabKey, UserViewPreferences } from '../types/evegallery';
import { DEFAULT_TIMEZONE } from './timezone';

const SETTINGS_STORAGE_PREFIX = 'evegallery_user_settings_v1';

export const OPTIONAL_TAB_LIST: {
  key: OptionalTabKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'posters',
    label: 'Posters',
    description: 'High-resolution poster wall masonry gallery with status & fee filters.',
  },
  {
    key: 'clubs',
    label: 'Clubs',
    description: 'Organizers directory grouping events hosted by campus clubs and societies.',
  },
  {
    key: 'deadlines',
    label: 'Deadlines',
    description: 'Closing Soon Radar sorting registration cutoffs within the next 72 hours.',
  },
  {
    key: 'calendar',
    label: 'Calendar',
    description: 'Interactive Month, Week, and Day calendar schedule with day drawer.',
  },
  {
    key: 'memories',
    label: 'Hall of Memories',
    description: 'Photo archive and campus event reflection journal.',
  },
];

export function getDefaultUserSettings(): UserViewPreferences {
  return {
    visibleTabs: {
      posters: true,
      clubs: true,
      deadlines: true,
      calendar: true,
      memories: true,
    },
    showClosingSoonAlert: true,
    defaultTimezone: DEFAULT_TIMEZONE,
    memoriesDarkCards: true,
    autoExtractPosters: false,
  };
}

function resolveSettingsKey(uid?: string | null): string {
  const cleanUid = uid?.trim();
  return cleanUid ? `${SETTINGS_STORAGE_PREFIX}:${cleanUid}` : `${SETTINGS_STORAGE_PREFIX}:guest`;
}

export function loadUserSettings(
  uid?: string | null,
  storage?: Storage
): UserViewPreferences {
  const defaults = getDefaultUserSettings();
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return defaults;

  try {
    const raw =
      store.getItem(resolveSettingsKey(uid)) ??
      store.getItem(`${SETTINGS_STORAGE_PREFIX}:guest`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UserViewPreferences>;
    return {
      visibleTabs: {
        posters: parsed.visibleTabs?.posters ?? defaults.visibleTabs.posters,
        clubs: parsed.visibleTabs?.clubs ?? defaults.visibleTabs.clubs,
        deadlines: parsed.visibleTabs?.deadlines ?? defaults.visibleTabs.deadlines,
        calendar: parsed.visibleTabs?.calendar ?? defaults.visibleTabs.calendar,
        memories: parsed.visibleTabs?.memories ?? defaults.visibleTabs.memories,
      },
      showClosingSoonAlert:
        typeof parsed.showClosingSoonAlert === 'boolean'
          ? parsed.showClosingSoonAlert
          : defaults.showClosingSoonAlert,
      defaultTimezone:
        typeof parsed.defaultTimezone === 'string' && parsed.defaultTimezone.trim()
          ? parsed.defaultTimezone.trim()
          : defaults.defaultTimezone,
      memoriesDarkCards:
        typeof parsed.memoriesDarkCards === 'boolean'
          ? parsed.memoriesDarkCards
          : defaults.memoriesDarkCards,
      autoExtractPosters:
        typeof parsed.autoExtractPosters === 'boolean'
          ? parsed.autoExtractPosters
          : defaults.autoExtractPosters,
    };
  } catch {
    return defaults;
  }
}

export function saveUserSettings(
  prefs: UserViewPreferences,
  uid?: string | null,
  storage?: Storage
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;

  try {
    store.setItem(resolveSettingsKey(uid), JSON.stringify(prefs));
    store.setItem('evegallery_timezone', prefs.defaultTimezone);
    store.setItem(
      'evegallery_memories_card_theme',
      prefs.memoriesDarkCards ? 'dark' : 'paper'
    );
  } catch {
    // Ignore quota errors
  }
}

export function resetUserSettings(
  uid?: string | null,
  storage?: Storage
): UserViewPreferences {
  const defaults = getDefaultUserSettings();
  saveUserSettings(defaults, uid, storage);
  return defaults;
}
