import { createWorker } from 'tesseract.js';
import { SEED_CLUB_LOGOS } from '../data/seedClubLogos';
import {
  ClubLogoRecord,
  EventMode,
  EventType,
  ExtractedPosterResult,
  FeeType,
} from '../types/evegallery';
import {
  computePosterVisualLogoScores,
  matchClubLogosOffline,
} from './svgLogoUtils';

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

// Nepali Bikram Sambat month start dates in Gregorian AD for 2081-2084 BS
const BS_MONTH_INDEX: Record<string, number> = {
  baisakh: 0,
  baishakh: 0,
  jestha: 1,
  jeth: 1,
  asar: 2,
  ashadh: 2,
  ashad: 2,
  shrawan: 3,
  shravan: 3,
  sawan: 3,
  bhadra: 4,
  bhadau: 4,
  ashwin: 5,
  ashoj: 5,
  kartik: 6,
  mangsir: 7,
  margashirsha: 7,
  poush: 8,
  push: 8,
  magh: 9,
  falgun: 10,
  phalgun: 10,
  chaitra: 11,
};

const BS_NEW_YEAR_ANCHOR: Record<number, string> = {
  2080: '2023-04-14',
  2081: '2024-04-13',
  2082: '2025-04-14',
  2083: '2026-04-14',
  2084: '2027-04-14',
  2085: '2028-04-13',
};

const BS_AVG_MONTH_DAYS = [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30];

function convertBsToAd(bsYear: number, bsMonthIdx: number, bsDay: number): string {
  const anchor = BS_NEW_YEAR_ANCHOR[bsYear];
  if (!anchor) {
    const approxYear = bsYear - 57;
    return `${approxYear}-${String(Math.min(12, Math.max(1, ((bsMonthIdx + 3) % 12) + 1))).padStart(2, '0')}-${String(Math.min(28, Math.max(1, bsDay))).padStart(2, '0')}`;
  }
  let offsetDays = bsDay - 1;
  for (let i = 0; i < bsMonthIdx; i++) {
    offsetDays += BS_AVG_MONTH_DAYS[i] ?? 30;
  }
  const dt = new Date(`${anchor}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeOcrUrl(raw: string): string {
  return raw
    .replace(/[.,;!?)]+$/, '')
    .replace(/^(https?:\/\/)bitly\//i, '$1bit.ly/');
}

function extractGregorianDate(segment: string, defaultYear = 2026): { startDate: string; endDate: string } | null {
  const isoMatch = segment.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const yr = Number(isoMatch[1]);
    if (yr < 2075) {
      return {
        startDate: `${yr}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`,
        endDate: '',
      };
    }
  }

  const monthNames = Object.keys(MONTH_MAP).join('|');
  // Pattern A: "November 23, 2026" or "Dec 20-21"
  const monthFirstRegex = new RegExp(
    `\\b(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[-–]\\s*(\\d{1,2})(?:st|nd|rd|th)?)?(?:,?\\s*(20\\d{2}))?\\b`,
    'i'
  );
  const mFirst = segment.match(monthFirstRegex);
  if (mFirst) {
    const mNum = MONTH_MAP[mFirst[1].toLowerCase()] ?? 12;
    const dStart = Number(mFirst[2]);
    const dEnd = mFirst[3] ? Number(mFirst[3]) : null;
    const yr = mFirst[4] ? Number(mFirst[4]) : defaultYear;
    if (dStart >= 1 && dStart <= 31) {
      return {
        startDate: `${yr}-${pad2(mNum)}-${pad2(dStart)}`,
        endDate: dEnd && dEnd >= dStart && dEnd <= 31 ? `${yr}-${pad2(mNum)}-${pad2(dEnd)}` : '',
      };
    }
  }

  // Pattern B: "20 Dec" or "20th December, 2026"
  const dayFirstRegex = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[-–]\\s*(\\d{1,2})(?:st|nd|rd|th)?)?\\s+(${monthNames})(?:,?\\s*(20\\d{2}))?\\b`,
    'i'
  );
  const dFirst = segment.match(dayFirstRegex);
  if (dFirst) {
    const dStart = Number(dFirst[1]);
    const dEnd = dFirst[2] ? Number(dFirst[2]) : null;
    const mNum = MONTH_MAP[dFirst[3].toLowerCase()] ?? 12;
    const yr = dFirst[4] ? Number(dFirst[4]) : defaultYear;
    if (dStart >= 1 && dStart <= 31) {
      return {
        startDate: `${yr}-${pad2(mNum)}-${pad2(dStart)}`,
        endDate: dEnd && dEnd >= dStart && dEnd <= 31 ? `${yr}-${pad2(mNum)}-${pad2(dEnd)}` : '',
      };
    }
  }

  return null;
}

const PRIZE_LINE_REGEX =
  /\b(prize|pool|award|winner|winners|cash\s*prize|popular\s*choice|1st|2nd|3rd|first|second|third|runner[\s-]?up|category|worth)\b/i;

export function parsePosterOcrText(
  rawText: string,
  qrUrls: string[] = [],
  clubLogos: ClubLogoRecord[] = SEED_CLUB_LOGOS.map((item) => ({
    ...item,
    createdBy: 'preconfigured',
  })),
  visualScores: Record<string, number> = {}
): ExtractedPosterResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const fullLower = rawText.toLowerCase();

  // 1. URLs (fix common "https://bitly/" OCR drop + merge QR code URLs)
  const rawUrls = rawText.match(/https?:\/\/[^\s)>"']+/gi) ?? [];
  const bareBitly = rawText.match(/\bbit\.?ly\/[a-zA-Z0-9_-]+/gi) ?? [];
  const textUrls = Array.from(
    new Set([
      ...rawUrls.map(normalizeOcrUrl),
      ...bareBitly.map((b) =>
        `https://${b.replace(/^bitly\//i, 'bit.ly/')}`
      ),
    ])
  );
  const cleanQrUrls = Array.from(
    new Set(qrUrls.map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u)))
  );

  let registrationLink = '';
  let guidelinesLink = '';

  // Map printed URLs first
  for (const url of textUrls) {
    const uLower = url.toLowerCase();
    if (
      !guidelinesLink &&
      /(guideline|rule|faq|doc|pdf|notion|brochure|handbook)/.test(uLower)
    ) {
      guidelinesLink = url;
    } else if (!registrationLink) {
      registrationLink = url;
    } else if (!guidelinesLink) {
      guidelinesLink = url;
    }
  }

  // Merge decoded QR URLs cleanly (QR codes typically point to Register / Full details)
  for (const qUrl of cleanQrUrls) {
    if (qUrl === registrationLink || qUrl === guidelinesLink) continue;
    const qLower = qUrl.toLowerCase();
    if (!registrationLink) {
      registrationLink = qUrl;
    } else if (
      !guidelinesLink &&
      /(guideline|rule|medium\.com|doc|notion|pdf)/.test(qLower)
    ) {
      guidelinesLink = qUrl;
    } else if (!guidelinesLink) {
      guidelinesLink = qUrl;
    }
  }

  // 2. Fee detection (ignore Prize Pool / Winner / Award lines so prizes NEVER become entry fees)
  let feeType: FeeType = 'unspecified';
  let feeAmountNRs: number | null = null;
  let inPrizeSection = false;
  const prizeNoteLines: string[] = [];

  for (const line of lines) {
    if (/\bprize\s*pool\b/i.test(line)) {
      inPrizeSection = true;
      prizeNoteLines.push(line);
      continue;
    }
    if (PRIZE_LINE_REGEX.test(line)) {
      prizeNoteLines.push(line);
      continue;
    }
    if (inPrizeSection && /\b(rs\.?|nrs\.?|npr)\s*[:\-]?\s*\d/i.test(line)) {
      prizeNoteLines.push(line);
      continue;
    }
    inPrizeSection = false;

    const linePaidMatch =
      line.match(/(?:nrs\.?|npr|rs\.?)\s*[:\-]?\s*(\d[\d,]*)/i) ||
      line.match(/(\d[\d,]*)\s*(?:nrs|npr|rs\.?)\b/i);
    if (linePaidMatch) {
      const rawNum = (linePaidMatch[1] || linePaidMatch[2] || '').replace(/,/g, '');
      const parsedNum = Number(rawNum);
      if (Number.isFinite(parsedNum) && parsedNum > 0) {
        feeType = 'paid';
        feeAmountNRs = parsedNum;
        break;
      }
    }
  }

  if (
    feeType === 'unspecified' &&
    /\b(free entry|free registration|no fee|no registration fee|gratis|entry:\s*free|fee:\s*free)\b/i.test(
      rawText
    )
  ) {
    feeType = 'free';
    feeAmountNRs = null;
  }

  // 3. Mode detection (Zoom/Online/Virtual OR Online Submission Competition without physical hall)
  const hasPhysicalVenue = /\b(auditorium|hall|room|block|lab|amphitheater|hangar|ground|stage)\b/i.test(
    rawText
  );
  const mode: EventMode =
    /\b(zoom|discord|google meet|online|virtual|webinar|youtube live|teams)\b/i.test(
      rawText
    ) ||
    (!hasPhysicalVenue && /\b(article writing|technical writing)\b/i.test(rawText))
      ? 'Online'
      : 'In-Person';

  // 4. Event Type detection
  let eventType: EventType = 'Other';
  if (/\b(hackathon|hackfest|buildathon|codefest)\b/i.test(rawText)) {
    eventType = 'Hackathon';
  } else if (/\b(workshop|bootcamp|hands-on|clinic)\b/i.test(rawText)) {
    eventType = 'Workshop';
  } else if (/\b(seminar|symposium|colloquium|talk|summit|conference)\b/i.test(rawText)) {
    eventType = 'Seminar';
  } else if (/\b(competition|contest|cup|olympiad|trials|tournament|championship|oawc|twc)\b/i.test(rawText)) {
    eventType = 'Competition';
  } else if (/\b(cultural|fest|music|acoustic|night|concert|art night)\b/i.test(rawText)) {
    eventType = 'Cultural';
  }

  // 5. Dates (BS + AD + Deadline-aware parsing)
  const noteExtras: string[] = [];
  let startDate = '';
  let endDate = '';
  let registrationDeadline = '';

  const bsMonthNames = Object.keys(BS_MONTH_INDEX).join('|');
  const bsRegex = new RegExp(
    `\\b(208\\d)\\s+(${bsMonthNames})\\s+(\\d{1,2})(?:\\s*[-–]\\s*(\\d{1,2}))?\\b`,
    'i'
  );
  const bsMatch = rawText.match(bsRegex);

  if (bsMatch) {
    const bsYear = Number(bsMatch[1]);
    const bsMonthName = bsMatch[2].toLowerCase();
    const bsDayStart = Number(bsMatch[3]);
    const bsDayEnd = bsMatch[4] ? Number(bsMatch[4]) : null;
    const bsMonthIdx = BS_MONTH_INDEX[bsMonthName] ?? 0;

    startDate = convertBsToAd(bsYear, bsMonthIdx, bsDayStart);
    if (bsDayEnd && bsDayEnd >= bsDayStart) {
      endDate = convertBsToAd(bsYear, bsMonthIdx, bsDayEnd);
    }
    noteExtras.push(`Original BS Date detected: ${bsMatch[0]}`);
  } else {
    // Check deadline lines specifically first
    for (const line of lines) {
      if (/\b(deadline|last date|due|closes|submit by)\b/i.test(line)) {
        const parsedDeadline = extractGregorianDate(line, 2026);
        if (parsedDeadline) {
          registrationDeadline = parsedDeadline.startDate;
          break;
        }
      }
    }

    // Check non-deadline lines for event date
    for (const line of lines) {
      if (/\b(deadline|last date|due|closes|submit by)\b/i.test(line)) continue;
      if (/\b(208\d)\b/.test(line)) continue;
      const parsedEvtDate = extractGregorianDate(line, 2026);
      if (parsedEvtDate) {
        startDate = parsedEvtDate.startDate;
        endDate = parsedEvtDate.endDate;
        break;
      }
    }

    // Fallback: whole-text match (supports deadline-only posters like "Deadline: November 23, 2026" or "Deadline 20 Dec")
    if (!startDate && registrationDeadline) {
      startDate = registrationDeadline;
    } else if (!startDate) {
      const fallbackAd = extractGregorianDate(rawText, 2026);
      if (fallbackAd) {
        startDate = fallbackAd.startDate;
        endDate = fallbackAd.endDate;
      }
    }
  }

  if (!startDate) {
    startDate = new Date().toISOString().slice(0, 10);
  }

  // 6. Time extraction
  const timeMatch = rawText.match(
    /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)(?:\s*(?:[-–]|to)\s*\d{1,2}(?::\d{2})?\s*(?:am|pm))?)\b/i
  );
  const timeString = timeMatch
    ? timeMatch[1].toUpperCase()
    : registrationDeadline && startDate === registrationDeadline
      ? '11:59 PM (Submission Deadline)'
      : 'TBD';

  // 7. Organizer & Venue & Title heuristics (using dynamic club logo registry first)
  const logoCandidates = matchClubLogosOffline(rawText, clubLogos, visualScores);
  const topLogos =
    logoCandidates.length >= 2 &&
    logoCandidates[1].score >= 0.6 &&
    logoCandidates[0].score - logoCandidates[1].score <= 0.25
      ? logoCandidates.slice(0, 2)
      : logoCandidates.slice(0, 1);

  const hasZerone =
    topLogos.some((m) => m.clubName === 'The Zerone') ||
    /\b(the\s+zerone|zerone|zeadne|oawc|twc|zerone\w*)\b/i.test(rawText);
  const hasLocus =
    topLogos.some((m) => m.clubName.startsWith('LOCUS')) ||
    /\blocus\s*(?:20\d{2})?\b/i.test(rawText);

  const organizerLine = lines.find((l) =>
    /\b(club|society|association|chapter|council|collective|guild|department|organized by|presented by)\b/i.test(
      l
    )
  );

  let derivedOrganizer = (organizerLine ?? 'Campus Student Organization').replace(
    /^(organized by|presented by)\s*[:\-]?\s*/i,
    ''
  );
  if (topLogos.length > 0) {
    derivedOrganizer = topLogos.map((m) => m.clubName).join(' · ');
  } else if (hasZerone && hasLocus) {
    derivedOrganizer = 'The Zerone · LOCUS 2027';
  } else if (hasZerone) {
    derivedOrganizer = 'The Zerone';
  } else if (hasLocus) {
    derivedOrganizer = 'LOCUS 2027';
  }

  const venueLine = lines.find((l) =>
    /\b(auditorium|hall|room|block|lab|amphitheater|zoom|discord|meet)\b/i.test(l)
  );

  const isHeaderNoiseLine = (line: string): boolean => {
    if (line.length < 4 || line.length > 90) return true;
    if (/^https?:\/\//i.test(line)) return true;
    if (line === organizerLine) return true;
    if (
      topLogos.some((m) => {
        const cleanClub = m.clubName.toLowerCase();
        return line.toLowerCase() === cleanClub;
      })
    ) {
      return true;
    }
    if (/^\s*(the\s+zerone|the\s+zeadne|locus\s+20\d{2}|23rd\s+national|national\s+technological)/i.test(line)) {
      return true;
    }
    if (/^(deadline|prize\s*pool|guidelines|register\s*now|categories)/i.test(line)) {
      return true;
    }
    if (/@gmail\.com/i.test(line)) return true;
    const alnumCount = (line.match(/[a-zA-Z0-9]/g) ?? []).length;
    if (alnumCount < 5 || alnumCount / line.length < 0.5) return true;
    return false;
  };

  let derivedTitle =
    lines.find((l) => !isHeaderNoiseLine(l)) ??
    lines.find(
      (l) => l.length >= 4 && l.length <= 80 && !/^https?:\/\//i.test(l)
    ) ??
    'Scanned Campus Event';

  // Handle OAWC shorthand when artistic display font splits "Article Writing"
  if (/oawc\s*2027/i.test(rawText) && /online/i.test(rawText) && derivedTitle.length < 22) {
    derivedTitle = 'Online Article Writing Competition (OAWC 2027)';
  }

  const notesSections: string[] = [];
  if (topLogos.length > 0) {
    notesSections.push(
      `Recognized Club Logo(s): ${topLogos
        .map((m) => `${m.clubName} (${m.matchedVia}, ${Math.round(m.score * 100)}%)`)
        .join(', ')}`
    );
  }
  if (prizeNoteLines.length > 0) {
    notesSections.push(`Prizes Noted:\n${prizeNoteLines.join(' · ')}`);
  }
  if (noteExtras.length > 0) {
    notesSections.push(noteExtras.join('\n'));
  }
  if (cleanQrUrls.length > 0) {
    notesSections.push(`Decoded QR URL(s): ${cleanQrUrls.join(', ')}`);
  }
  if (rawText.trim()) {
    notesSections.push(`Raw OCR Text:\n${rawText.trim()}`);
  } else if (fullLower.length === 0) {
    notesSections.push('No readable text detected by browser OCR.');
  }

  const defaultVenue =
    mode === 'Online'
      ? hasLocus
        ? 'Online Submission · LOCUS 2027'
        : 'Online / Virtual'
      : 'Main Campus';

  return {
    title: derivedTitle.slice(0, 140),
    organizer: derivedOrganizer.slice(0, 100),
    eventType,
    mode,
    startDate,
    endDate,
    timeString: timeString.slice(0, 60),
    registrationDeadline,
    venue: (venueLine ?? defaultVenue).slice(0, 140),
    feeType,
    feeAmountNRs,
    registrationLink,
    guidelinesLink,
    notes: notesSections.join('\n\n').slice(0, 2400),
    matchedLogoIds: topLogos.map((m) => m.logoId),
    matchedClubNames: topLogos.map((m) => m.clubName),
    logoConfidence: topLogos[0]?.confidence,
    logoMatchCandidates: logoCandidates.slice(0, 5),
  };
}

export async function runTesseractPosterOcr(
  imageSource: string,
  onProgress?: (percent: number) => void,
  qrUrls: string[] = [],
  clubLogos: ClubLogoRecord[] = SEED_CLUB_LOGOS.map((item) => ({
    ...item,
    createdBy: 'preconfigured',
  }))
): Promise<{ extracted: ExtractedPosterResult; rawText: string }> {
  const visualScoresPromise = computePosterVisualLogoScores(imageSource, clubLogos);
  const worker = await createWorker('eng', 1, {
    logger: (msg) => {
      if (
        msg.status === 'recognizing text' &&
        typeof msg.progress === 'number' &&
        onProgress
      ) {
        onProgress(Math.min(100, Math.max(0, Math.round(msg.progress * 100))));
      }
    },
  });

  try {
    const [{ data }, visualScores] = await Promise.all([
      worker.recognize(imageSource),
      visualScoresPromise,
    ]);
    const rawText = data?.text ?? '';
    const extracted = parsePosterOcrText(rawText, qrUrls, clubLogos, visualScores);
    return { extracted, rawText };
  } finally {
    await worker.terminate();
  }
}
