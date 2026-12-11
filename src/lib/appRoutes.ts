import { ViewTab } from '../types/evegallery';

export const TAB_PATHS: Record<ViewTab, string> = {
  timeline: '/',
  posters: '/posters',
  clubs: '/clubs',
  deadlines: '/deadlines',
  calendar: '/calendar',
  memories: '/memories',
  settings: '/settings',
  profile: '/profile',
};

const TABS_BY_PATH: Record<string, ViewTab> = {
  '/': 'timeline',
  '/timeline': 'timeline',
  '/posters': 'posters',
  '/clubs': 'clubs',
  '/deadlines': 'deadlines',
  '/calendar': 'calendar',
  '/memories': 'memories',
  '/settings': 'settings',
  '/profile': 'profile',
};

export interface AppRoute {
  tab: ViewTab;
  eventId: string | null;
  isNotFound: boolean;
}

function decodeRouteSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function getPathForTab(tab: ViewTab): string {
  return TAB_PATHS[tab];
}

export function resolveAppRoute(pathname: string, search = ''): AppRoute {
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  const eventMatch = normalizedPath.match(/^\/event\/([^/]+)$/);
  if (eventMatch?.[1]) {
    return {
      tab: 'timeline',
      eventId: decodeRouteSegment(eventMatch[1]),
      isNotFound: false,
    };
  }

  const tab = TABS_BY_PATH[normalizedPath];
  if (tab) {
    const queryEventId = new URLSearchParams(search).get('event')?.trim() || null;
    return { tab, eventId: queryEventId, isNotFound: false };
  }

  return { tab: 'timeline', eventId: null, isNotFound: true };
}
