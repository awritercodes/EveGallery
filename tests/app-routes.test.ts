import { describe, expect, it } from 'vitest';
import { getPathForTab, resolveAppRoute } from '../src/lib/appRoutes';

describe('app routes', () => {
  it('maps each main tab to a reloadable browser path', () => {
    expect(getPathForTab('timeline')).toBe('/');
    expect(getPathForTab('posters')).toBe('/posters');
    expect(getPathForTab('profile')).toBe('/profile');
    expect(resolveAppRoute('/calendar/')).toEqual({
      tab: 'calendar',
      eventId: null,
      isNotFound: false,
    });
  });

  it('resolves event detail paths and legacy event query links', () => {
    expect(resolveAppRoute('/event/event%2F123')).toEqual({
      tab: 'timeline',
      eventId: 'event/123',
      isNotFound: false,
    });
    expect(resolveAppRoute('/posters', '?event=poster-event')).toEqual({
      tab: 'posters',
      eventId: 'poster-event',
      isNotFound: false,
    });
  });

  it('marks unknown paths for redirect to the timeline', () => {
    expect(resolveAppRoute('/missing')).toEqual({
      tab: 'timeline',
      eventId: null,
      isNotFound: true,
    });
  });
});
