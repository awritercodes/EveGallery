import { describe, expect, it } from 'vitest';
import {
  createSandboxEvent,
  fetchSandboxAllEvents,
  fetchSandboxPublicEvents,
  resetSandboxData,
  updateSandboxEventStatus,
} from '../src/lib/localSandbox';
import { CampusEvent, EventTracking } from '../src/types/evegallery';
import {
  classifyFeeDisplay,
  filterCampusEvents,
  formatFeePill,
  transitionEventStatus,
} from '../src/utils/eventUtils';
import { getNowInTimezone, isEventCompleted } from '../src/utils/timezone';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('EveGallery Local Smoke Tests', () => {
  it('handles 12:00 AM NPT (Asia/Kathmandu UTC+5:45) midnight rollover accurately', () => {
    // 2026-12-14 18:14:59 UTC === 2026-12-14 23:59:59 NPT (1 second before midnight)
    const oneSecBeforeMidnight = new Date('2026-12-14T18:14:59.000Z');
    const before = getNowInTimezone('Asia/Kathmandu', oneSecBeforeMidnight);

    expect(before.shortCode).toBe('NPT');
    expect(before.dateStr).toBe('2026-12-14');
    expect(before.timeStr).toBe('23:59:59');
    expect(before.secondsUntilMidnight).toBe(1);
    expect(isEventCompleted('2026-12-14', undefined, before.dateStr)).toBe(false);

    // 1 second later: 2026-12-14 18:15:00 UTC === 2026-12-15 00:00:00 NPT (Midnight Rollover)
    const exactMidnightNpt = new Date('2026-12-14T18:15:00.000Z');
    const after = getNowInTimezone('Asia/Kathmandu', exactMidnightNpt);

    expect(after.dateStr).toBe('2026-12-15');
    expect(after.timeStr).toBe('00:00:00');
    expect(after.secondsUntilMidnight).toBe(86400);
    expect(isEventCompleted('2026-12-14', undefined, after.dateStr)).toBe(true);
    // Multi-day event ending on 2026-12-15 remains active on 2026-12-15
    expect(isEventCompleted('2026-12-14', '2026-12-15', after.dateStr)).toBe(false);
  });

  it('formats and classifies NRs, Free, and --- fee pills consistently', () => {
    expect(formatFeePill('free', null)).toBe('Free');
    expect(formatFeePill('paid', 500)).toBe('NRs. 500');
    expect(formatFeePill('paid', 249.6)).toBe('NRs. 250');
    expect(formatFeePill('unspecified', null)).toBe('---');

    expect(classifyFeeDisplay('Free')).toEqual({ kind: 'free', label: 'Free' });
    expect(classifyFeeDisplay('NRs. 500')).toEqual({ kind: 'paid', label: 'NRs. 500' });
    expect(classifyFeeDisplay('---')).toEqual({ kind: 'unspecified', label: '---' });
    expect(classifyFeeDisplay('')).toEqual({ kind: 'unspecified', label: '---' });
  });

  it('evaluates combined search, club, type, mode, status, and admin tracking filters', () => {
    const sampleEvents: CampusEvent[] = [
      {
        id: 'e1',
        title: 'KU HackFest 2026',
        organizingClub: 'KUCC',
        eventType: 'Hackathon',
        mode: 'In-Person',
        date: '2026-12-15',
        endDate: '2026-12-17',
        time: '09:00 AM',
        fee: 'NRs. 500',
        venue: 'CV Raman Auditorium',
        status: 'approved',
        createdBy: 'admin',
      },
      {
        id: 'e2',
        title: 'Edge Systems Summit',
        organizingClub: 'Open Source Society',
        eventType: 'Seminar',
        mode: 'Online',
        date: '2026-12-14',
        time: '07:00 PM',
        fee: 'Free',
        venue: 'Discord',
        status: 'approved',
        createdBy: 'admin',
      },
      {
        id: 'e3',
        title: 'Autumn Code Sprint',
        organizingClub: 'KUCC',
        eventType: 'Hackathon',
        mode: 'In-Person',
        date: '2026-11-18',
        time: '08:30 AM',
        fee: 'NRs. 400',
        venue: 'Central Auditorium',
        status: 'approved',
        createdBy: 'admin',
      },
    ];

    const trackingMap: Record<string, EventTracking> = {
      e1: { eventId: 'e1', registered: true, attended: false },
      e3: { eventId: 'e3', registered: true, attended: true },
    };

    const upcomingKuccInPerson = filterCampusEvents(
      sampleEvents,
      {
        selectedClub: 'KUCC',
        selectedType: 'Hackathon',
        modeFilter: 'In-Person',
        statusFilter: 'Upcoming',
      },
      '2026-12-10'
    );
    expect(upcomingKuccInPerson.map((e) => e.id)).toEqual(['e1']);

    const searchVenue = filterCampusEvents(
      sampleEvents,
      { searchQuery: 'discord' },
      '2026-12-10'
    );
    expect(searchVenue.map((e) => e.id)).toEqual(['e2']);

    const adminAttendedOnly = filterCampusEvents(
      sampleEvents,
      { onlyRegistered: true, onlyAttended: true },
      '2026-12-10',
      true,
      trackingMap
    );
    expect(adminAttendedOnly.map((e) => e.id)).toEqual(['e3']);

    const freeOnly = filterCampusEvents(
      sampleEvents,
      { onlyFree: true },
      '2026-12-10'
    );
    expect(freeOnly.map((e) => e.id)).toEqual(['e2']);
  });

  it('transitions visitor submissions from pending_approval to approved across local sandbox storage', () => {
    const pureList: CampusEvent[] = [
      {
        id: 'p1',
        title: 'Pending Poster',
        organizingClub: 'AI Circle',
        eventType: 'Workshop',
        mode: 'Online',
        date: '2026-12-20',
        time: '06:00 PM',
        fee: 'Free',
        status: 'pending_approval',
        createdBy: 'public_visitor',
      },
    ];

    const approvedList = transitionEventStatus(pureList, 'p1', 'approved');
    expect(approvedList[0].status).toBe('approved');
    expect(transitionEventStatus(approvedList, 'p1', 'rejected')).toHaveLength(0);

    // End-to-end sandbox storage workflow
    const memStorage = createMemoryStorage();
    resetSandboxData(memStorage);

    const created = createSandboxEvent(
      {
        title: 'Visitor Robotics Jam',
        organizingClub: 'Maker Lab',
        eventType: 'Competition',
        mode: 'In-Person',
        date: '2026-12-23',
        time: '10:00 AM – 04:00 PM',
        fee: 'NRs. 200',
        venue: 'Block 11',
      },
      null,
      'pending_approval',
      memStorage
    );

    expect(fetchSandboxPublicEvents(memStorage).some((e) => e.id === created.id)).toBe(false);
    expect(fetchSandboxAllEvents(memStorage).some((e) => e.id === created.id)).toBe(true);

    updateSandboxEventStatus(created.id, 'approved', memStorage);

    const published = fetchSandboxPublicEvents(memStorage).find((e) => e.id === created.id);
    expect(published?.status).toBe('approved');
    expect(published?.fee).toBe('NRs. 200');
  });

  it('generates Google Calendar URLs, RFC 5545 .ics files, and 72-hour deadline statuses', async () => {
    const {
      buildGoogleCalendarUrl,
      generateIcsContent,
      getDeadlineStatus,
    } = await import('../src/utils/calendarExport');

    const evt: CampusEvent = {
      id: 'cal-1',
      title: 'AI & Robotics Expo',
      organizingClub: 'Robotics Club',
      eventType: 'Competition',
      mode: 'In-Person',
      date: '2026-12-18',
      time: '09:30 AM – 04:00 PM',
      registrationDeadline: '2026-12-16',
      fee: 'NRs. 300',
      venue: 'CV Raman Block, Main Hall',
      registerUrl: 'https://example.edu/register',
      status: 'approved',
      createdBy: 'admin',
    };

    const gUrl = buildGoogleCalendarUrl(evt, 'Asia/Kathmandu');
    expect(gUrl).toContain('https://www.google.com/calendar/render?action=TEMPLATE');
    expect(gUrl).toContain('20261218T093000%2F20261218T160000');

    const ics = generateIcsContent(evt, 'Asia/Kathmandu');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:AI & Robotics Expo');
    expect(ics).toContain('LOCATION:CV Raman Block\\, Main Hall');
    expect(ics).toContain('DTSTART;TZID=Asia/Kathmandu:20261218T093000');
    expect(ics).toContain('DTEND;TZID=Asia/Kathmandu:20261218T160000');

    expect(getDeadlineStatus('2026-12-16', '2026-12-14').isUrgent72h).toBe(true);
    expect(getDeadlineStatus('2026-12-16', '2026-12-13').isUrgent72h).toBe(true);
    expect(getDeadlineStatus('2026-12-16', '2026-12-12').isUrgent72h).toBe(false);
    expect(getDeadlineStatus('2026-12-16', '2026-12-17').isPast).toBe(true);
  });

  it('detects duplicate events, computes campus stats excluding Free/--- fees, and escapes CSV cells', async () => {
    const { findDuplicateEvents } = await import('../src/utils/duplicateCheck');
    const {
      buildBackupJson,
      buildEventsCsv,
      computeCampusStats,
      escapeCsvCell,
    } = await import('../src/utils/statsAndBackup');

    const events: CampusEvent[] = [
      {
        id: 'e1',
        title: 'KU HackFest 2026',
        organizingClub: 'KUCC',
        eventType: 'Hackathon',
        mode: 'In-Person',
        date: '2026-12-15',
        time: '09:00 AM',
        fee: 'NRs. 500',
        status: 'approved',
        createdBy: 'admin',
      },
      {
        id: 'e2',
        title: 'Design Systems Workshop',
        organizingClub: 'ACM Student Chapter',
        eventType: 'Workshop',
        mode: 'Online',
        date: '2026-12-16',
        time: '06:00 PM',
        fee: 'Free',
        status: 'approved',
        createdBy: 'admin',
      },
      {
        id: 'e3',
        title: 'Hardware Sprint',
        organizingClub: 'KUCC',
        eventType: 'Competition',
        mode: 'In-Person',
        date: '2026-12-19',
        time: '10:00 AM',
        fee: '---',
        status: 'approved',
        createdBy: 'admin',
      },
    ];

    const dupes = findDuplicateEvents('KU Hackfest, 2026', '2026-12-16', events);
    expect(dupes.map((d) => d.id)).toEqual(['e1']);
    expect(findDuplicateEvents('Completely Different', '2026-12-15', events)).toEqual([]);

    const tracking: Record<string, EventTracking> = {
      e1: { eventId: 'e1', registered: true, attended: true },
      e2: { eventId: 'e2', registered: true, attended: false },
      e3: { eventId: 'e3', registered: false, attended: true },
    };

    const stats = computeCampusStats(events, tracking);
    expect(stats.attendedCount).toBe(2);
    expect(stats.registeredCount).toBe(2);
    expect(stats.totalFeesNRs).toBe(500);
    expect(stats.topClub).toBe('KUCC');

    expect(escapeCsvCell('Hello, "Campus"')).toBe('"Hello, ""Campus"""');
    const csv = buildEventsCsv(events);
    expect(csv).toContain('KU HackFest 2026');
    const json = JSON.parse(buildBackupJson(events, []));
    expect(json.counts.events).toBe(3);
    expect(json.platform).toBe('EveGallery');
  });

  it('persists customizable navigation tab visibility and display preferences in Settings', async () => {
    const {
      getDefaultUserSettings,
      loadUserSettings,
      resetUserSettings,
      saveUserSettings,
    } = await import('../src/utils/userSettings');

    const memStorage = createMemoryStorage();
    const initial = loadUserSettings('uid_student_1', memStorage);
    expect(initial).toEqual(getDefaultUserSettings());
    expect(initial.visibleTabs.deadlines).toBe(true);
    expect(initial.visibleTabs.calendar).toBe(true);
    expect(initial.autoExtractPosters).toBe(false);

    const updated = {
      ...initial,
      visibleTabs: {
        ...initial.visibleTabs,
        deadlines: false,
        calendar: false,
      },
      showClosingSoonAlert: false,
      autoExtractPosters: true,
    };
    saveUserSettings(updated, 'uid_student_1', memStorage);

    const reloaded = loadUserSettings('uid_student_1', memStorage);
    expect(reloaded.visibleTabs.deadlines).toBe(false);
    expect(reloaded.visibleTabs.calendar).toBe(false);
    expect(reloaded.visibleTabs.posters).toBe(true);
    expect(reloaded.showClosingSoonAlert).toBe(false);
    expect(reloaded.autoExtractPosters).toBe(true);

    // Other users remain unaffected
    expect(loadUserSettings('uid_student_2', memStorage).visibleTabs.calendar).toBe(true);
    expect(loadUserSettings('uid_student_2', memStorage).autoExtractPosters).toBe(false);

    const reset = resetUserSettings('uid_student_1', memStorage);
    expect(reset.visibleTabs.deadlines).toBe(true);
    expect(reset.visibleTabs.calendar).toBe(true);
    expect(reset.autoExtractPosters).toBe(false);
  });

  it('supports User self-submissions, Admin role management, and Superadmin destructive purges in sandbox', async () => {
    const {
      addSandboxAdmin,
      clearSandboxArchiveData,
      fetchSandboxAdmins,
      fetchSandboxAllEvents,
      fetchSandboxMyEvents,
      getSandboxAuthSnapshot,
      purgeSandboxRejectedEvents,
      removeSandboxAdmin,
      setSandboxRole,
      updateSandboxAdminRole,
    } = await import('../src/lib/localSandbox');

    const memStorage = createMemoryStorage();
    resetSandboxData(memStorage);

    // Verify 4 roles
    setSandboxRole('user', memStorage);
    const userSnap = getSandboxAuthSnapshot(memStorage);
    expect(userSnap.role).toBe('user');
    expect(userSnap.isAdmin).toBe(false);
    expect(userSnap.isSuperAdmin).toBe(false);

    // User creates a pending submission and sees it under My Submitted Events
    const memberDraft = createSandboxEvent(
      {
        title: 'Member Tech Talk',
        organizingClub: 'AI Circle',
        eventType: 'Seminar',
        mode: 'Online',
        date: '2026-12-28',
        time: '06:00 PM',
        fee: 'Free',
      },
      userSnap.user?.uid ?? null,
      'pending_approval',
      memStorage
    );
    expect(
      fetchSandboxMyEvents('local-sandbox-user', memStorage).some(
        (e) => e.id === memberDraft.id
      )
    ).toBe(true);

    // Admin role vs Superadmin role checks
    setSandboxRole('admin', memStorage);
    const adminSnap = getSandboxAuthSnapshot(memStorage);
    expect(adminSnap.isAdmin).toBe(true);
    expect(adminSnap.isSuperAdmin).toBe(false);

    setSandboxRole('superadmin', memStorage);
    const superSnap = getSandboxAuthSnapshot(memStorage);
    expect(superSnap.isAdmin).toBe(true);
    expect(superSnap.isSuperAdmin).toBe(true);

    // Superadmin adds, promotes, and revokes admins
    addSandboxAdmin(
      'uid_new_coord',
      'new.coord@example.edu',
      'New Coord',
      'admin',
      'local-sandbox-superadmin',
      memStorage
    );
    expect(
      fetchSandboxAdmins(memStorage).find((a) => a.uid === 'uid_new_coord')?.role
    ).toBe('admin');

    updateSandboxAdminRole('uid_new_coord', 'superadmin', memStorage);
    expect(
      fetchSandboxAdmins(memStorage).find((a) => a.uid === 'uid_new_coord')?.role
    ).toBe('superadmin');

    removeSandboxAdmin('uid_new_coord', memStorage);
    expect(fetchSandboxAdmins(memStorage).some((a) => a.uid === 'uid_new_coord')).toBe(
      false
    );

    // Admin declines -> status becomes rejected; Superadmin purges rejected
    updateSandboxEventStatus(memberDraft.id, 'rejected', memStorage);
    expect(
      fetchSandboxAllEvents(memStorage).find((e) => e.id === memberDraft.id)?.status
    ).toBe('rejected');

    purgeSandboxRejectedEvents(memStorage);
    expect(
      fetchSandboxAllEvents(memStorage).some((e) => e.id === memberDraft.id)
    ).toBe(false);

    // Superadmin clears archive cleanly
    clearSandboxArchiveData(memStorage);
    expect(fetchSandboxAllEvents(memStorage)).toHaveLength(0);
  });

  it('accurately parses Zerone/LOCUS competition posters without mistaking Prize Pool for entry fee', async () => {
    const { parsePosterOcrText } = await import('../src/utils/ocrFallback');
    const { SEED_EVENTS } = await import('../src/data/seedData');

    const twcOcrText = `
THE ZERONE | LOCUS 2027
23rd National Technological Festival
Technical Writing Competition
'Zero to One and Beyond'
Deadline: 20 Dec
Guidelines: https://bitly/ZeroneTWC2027Guidelines
Prize Pool 17K
First: Rs. 8000/- Second: Rs. 6000/-
Popular Choice: Rs. 3000/-
ioezerone@gmail.com
    `;
    const twcParsed = parsePosterOcrText(twcOcrText, [
      'https://medium.com/zerone-magazine/the-zerone-technical-article-writing-competition-twc-2027-guidelines-4c966fbe378e',
    ]);
    expect(twcParsed.title).toBe('Technical Writing Competition');
    expect(twcParsed.organizer).toBe('The Zerone · LOCUS 2027');
    expect(twcParsed.eventType).toBe('Competition');
    expect(twcParsed.mode).toBe('Online');
    expect(twcParsed.startDate).toBe('2026-12-20');
    expect(twcParsed.registrationDeadline).toBe('2026-12-20');
    expect(twcParsed.feeType).toBe('unspecified');
    expect(twcParsed.feeAmountNRs).toBeNull();
    expect(twcParsed.guidelinesLink).toBe('https://bit.ly/ZeroneTWC2027Guidelines');
    expect(twcParsed.registrationLink).toContain('medium.com/zerone-magazine');

    const oawcOcrText = `
THE ZERONE | LOCUS 2027
23rd National Technological Festival
ONLINE COMPETITION
Deadline: November 23, 2026
Prize Pool: Rs. 20,000
Rs. 8,000 for each category
Rs. 4,000 for Popular Choice Award
Guidelines: OAWC 2027
https://bitly/ZeroneOAWC2027Guidelines
    `;
    const oawcParsed = parsePosterOcrText(oawcOcrText, ['https://qrfy.io/GuKNTj3jyW']);
    expect(oawcParsed.title).toContain('Online Article Writing Competition');
    expect(oawcParsed.organizer).toBe('The Zerone · LOCUS 2027');
    expect(oawcParsed.eventType).toBe('Competition');
    expect(oawcParsed.mode).toBe('Online');
    expect(oawcParsed.startDate).toBe('2026-11-23');
    expect(oawcParsed.registrationDeadline).toBe('2026-11-23');
    expect(oawcParsed.feeType).toBe('unspecified');
    expect(oawcParsed.feeAmountNRs).toBeNull();
    expect(oawcParsed.guidelinesLink).toBe('https://bit.ly/ZeroneOAWC2027Guidelines');
    expect(oawcParsed.registrationLink).toBe('https://qrfy.io/GuKNTj3jyW');

    // Both attached posters are present in SEED_EVENTS
    expect(
      SEED_EVENTS.some((e) => e.posterUrl === '/assets/aistudio/image_16da4f7c.png')
    ).toBe(true);
    expect(
      SEED_EVENTS.some((e) => e.posterUrl === '/assets/aistudio/image_feae8d59.png')
    ).toBe(true);
  });

  it('sanitizes user SVG club logos, differentiates registered clubs, and persists custom logos in sandbox', async () => {
    const {
      MAX_SVG_MARKUP_CHARS,
      findClubLogosForOrganizerName,
      matchClubLogosOffline,
      sanitizeSvgMarkup,
    } = await import('../src/utils/svgLogoUtils');
    const { SEED_CLUB_LOGOS } = await import('../src/data/seedClubLogos');
    const {
      deleteSandboxClubLogo,
      fetchSandboxClubLogos,
      resetSandboxClubLogos,
      saveSandboxClubLogo,
    } = await import('../src/lib/localSandbox');

    // 1. SVG sanitization removes XSS payloads & enforces size/validity constraints
    const dirtySvg =
      '<?xml version="1.0"?><svg viewBox="0 0 64 64" onload="alert(1)"><script>fetch("/x")</script><foreignObject><div>xss</div></foreignObject><a href="javascript:alert(2)"><circle cx="32" cy="32" r="20" onclick="evil()" /></a></svg>';
    const cleanSvg = sanitizeSvgMarkup(dirtySvg);
    expect(cleanSvg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(cleanSvg.toLowerCase()).not.toContain('<script');
    expect(cleanSvg.toLowerCase()).not.toContain('<foreignobject');
    expect(cleanSvg.toLowerCase()).not.toContain('onload=');
    expect(cleanSvg.toLowerCase()).not.toContain('onclick=');
    expect(cleanSvg.toLowerCase()).not.toContain('javascript:');

    expect(() => sanitizeSvgMarkup('<div>not an svg</div>')).toThrow();
    expect(() =>
      sanitizeSvgMarkup(`<svg>${'x'.repeat(MAX_SVG_MARKUP_CHARS + 50)}</svg>`)
    ).toThrow();

    // 2. Differentiates custom manually added clubs via visual signature scores AND aliases
    const customClubs = [
      ...SEED_CLUB_LOGOS.map((l) => ({ ...l, createdBy: 'system' })),
      {
        id: 'custom_astro_guild',
        clubName: 'Astrophysics Guild',
        aliases: ['Astro Guild', 'Stargazers KU'],
        visualDescription: 'Crescent moon encircling ringed Saturn emblem',
        svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="18"/></svg>',
        isPreconfigured: false,
        createdBy: 'local-sandbox-admin',
      },
      {
        id: 'custom_biotech_lab',
        clubName: 'BioTech Society',
        aliases: ['KUBS', 'Helix BioTech'],
        visualDescription: 'Double helix emerald emblem inside hexagon',
        svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="12" y="12" width="40" height="40"/></svg>',
        isPreconfigured: false,
        createdBy: 'local-sandbox-admin',
      },
    ];

    // Pure visual differentiation (empty OCR text, distinct visual similarity score)
    const visualOnlyMatches = matchClubLogosOffline('', customClubs, {
      custom_astro_guild: 0.72,
      custom_biotech_lab: 0.21,
      logo_the_zerone: 0.14,
    });
    expect(visualOnlyMatches).toHaveLength(1);
    expect(visualOnlyMatches[0].clubName).toBe('Astrophysics Guild');
    expect(visualOnlyMatches[0].matchedVia).toBe('visual-signature');

    // Alias + co-host resolution
    const aliasMatches = matchClubLogosOffline(
      'Annual Bio-Engineering Summit hosted by Helix BioTech & KUCC',
      customClubs
    );
    expect(aliasMatches.map((m) => m.clubName)).toContain('BioTech Society');
    expect(aliasMatches.map((m) => m.clubName)).toContain(
      'Kathmandu University Computer Club (KUCC)'
    );

    const coHostLogos = findClubLogosForOrganizerName('The Zerone · LOCUS 2027', customClubs);
    expect(coHostLogos.map((l) => l.id)).toEqual(
      expect.arrayContaining(['logo_the_zerone', 'logo_locus_2027'])
    );

    // 3. LocalSandbox club logo CRUD persistence
    const memStorage = createMemoryStorage();
    resetSandboxClubLogos(memStorage);
    const initialCount = fetchSandboxClubLogos(memStorage).length;
    expect(initialCount).toBe(SEED_CLUB_LOGOS.length);

    const added = saveSandboxClubLogo(
      {
        clubName: 'Photonic Arts Club',
        aliases: ['PAC', 'Photonic'],
        visualDescription: 'Prism triangle refracting cyan beam',
        svgMarkup: cleanSvg,
      },
      'local-sandbox-admin',
      undefined,
      memStorage
    );
    expect(fetchSandboxClubLogos(memStorage)).toHaveLength(initialCount + 1);
    expect(fetchSandboxClubLogos(memStorage).some((l) => l.id === added.id)).toBe(true);

    const edited = saveSandboxClubLogo(
      {
        clubName: 'Photonic & Media Arts Club',
        aliases: ['PMAC', 'Photonic'],
        visualDescription: 'Prism triangle refracting violet beam',
        svgMarkup: cleanSvg,
      },
      'local-sandbox-admin',
      added.id,
      memStorage
    );
    expect(edited.clubName).toBe('Photonic & Media Arts Club');
    expect(
      fetchSandboxClubLogos(memStorage).find((l) => l.id === added.id)?.clubName
    ).toBe('Photonic & Media Arts Club');

    deleteSandboxClubLogo(added.id, memStorage);
    expect(fetchSandboxClubLogos(memStorage)).toHaveLength(initialCount);
  });

  it('extracts ONLY registration and guidelines links without AI via QR URLs and mentioned links', async () => {
    const {
      classifyExtractedLinks,
      extractMentionedUrlsFromText,
      sanitizeSafeHttpUrl,
    } = await import('../src/utils/linkExtractor');

    expect(sanitizeSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeSafeHttpUrl('data:text/html,<script>1</script>')).toBeNull();
    expect(sanitizeSafeHttpUrl('https://bitly/ZeroneTWC2027Guidelines')).toBe(
      'https://bit.ly/ZeroneTWC2027Guidelines'
    );

    const rawAnnouncement = `
      Technical Writing Competition
      Guidelines: https://bitly/ZeroneTWC2027Guidelines
      Register form: forms.gle/campusForm2027
      Ignore malicious: javascript:void(0)
    `;

    const mentioned = extractMentionedUrlsFromText(rawAnnouncement);
    expect(mentioned).toEqual([
      'https://bit.ly/ZeroneTWC2027Guidelines',
      'https://forms.gle/campusForm2027',
    ]);

    const result = classifyExtractedLinks(
      mentioned,
      ['https://qrfy.io/GuKNTj3jyW'],
      rawAnnouncement
    );

    expect(result.extractor).toBe('non-ai-qr-and-links');
    expect(result.guidelinesLink).toBe('https://bit.ly/ZeroneTWC2027Guidelines');
    expect(result.registrationLink).toBe('https://forms.gle/campusForm2027');
    expect(result.qrUrls).toEqual(['https://qrfy.io/GuKNTj3jyW']);

    // When only a QR code is present and no text form URL exists, QR becomes registrationLink
    const qrOnly = classifyExtractedLinks([], ['https://qrfy.io/GuKNTj3jyW'], '');
    expect(qrOnly.registrationLink).toBe('https://qrfy.io/GuKNTj3jyW');
    expect(qrOnly.guidelinesLink).toBe('');
  });

  it('enforces RBAC status forcing and input sanitization on Mobile Sync payloads', async () => {
    const {
      validateMobileEventInput,
      validateMobileTrackingInput,
    } = await import('../src/server/mobileSyncAdapter');

    // Member attempting to pass status: 'approved' is forced to 'pending_approval'
    const memberAttempt = validateMobileEventInput(
      {
        title: 'Campus Builders Meetup',
        organizingClub: 'KUCC',
        eventType: 'Workshop',
        mode: 'In-Person',
        date: '2026-12-22',
        time: '02:00 PM',
        fee: 'Free',
        registerUrl: 'javascript:alert(1)',
        guidelinesUrl: 'https://example.edu/rules',
        status: 'approved',
      },
      'user',
      'uid_member_1'
    );
    expect(memberAttempt.status).toBe('pending_approval');
    expect(memberAttempt.registerUrl).toBeUndefined();
    expect(memberAttempt.guidelinesUrl).toBe('https://example.edu/rules');
    expect(memberAttempt.createdBy).toBe('uid_member_1');

    // Verified admin can publish 'approved' directly
    const adminAttempt = validateMobileEventInput(
      {
        title: 'Campus Builders Meetup',
        organizingClub: 'KUCC',
        eventType: 'Workshop',
        mode: 'In-Person',
        date: '2026-12-22',
        status: 'approved',
      },
      'admin',
      'uid_admin_1'
    );
    expect(adminAttempt.status).toBe('approved');

    expect(() =>
      validateMobileTrackingInput({ eventId: '../bad/id', registered: true, attended: false })
    ).toThrow();
    expect(
      validateMobileTrackingInput({ eventId: 'evt_123', registered: true, attended: false })
    ).toEqual({
      eventId: 'evt_123',
      registered: true,
      attended: false,
      notes: undefined,
    });
  });
});




