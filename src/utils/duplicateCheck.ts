import { CampusEvent } from '../types/evegallery';

export function normalizeEventTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTitleTokens(normalizedTitle: string): string[] {
  return normalizedTitle
    .split(' ')
    .filter((token) => token.length >= 2);
}

export function daysBetweenYmd(dateA: string, dateB: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateA) || !/^\d{4}-\d{2}-\d{2}$/.test(dateB)) {
    return null;
  }
  const [ay, am, ad] = dateA.split('-').map(Number);
  const [by, bm, bd] = dateB.split('-').map(Number);
  const utcA = Date.UTC(ay, am - 1, ad);
  const utcB = Date.UTC(by, bm - 1, bd);
  return Math.abs(Math.round((utcA - utcB) / 86_400_000));
}

export function findDuplicateEvents(
  title: string,
  startDate: string,
  existingEvents: CampusEvent[],
  ignoreId?: string
): CampusEvent[] {
  const normInput = normalizeEventTitle(title);
  if (normInput.length < 3) return [];

  const inputTokens = new Set(getTitleTokens(normInput));

  return existingEvents.filter((evt) => {
    if (ignoreId && evt.id === ignoreId) return false;

    const normExisting = normalizeEventTitle(evt.title);
    if (!normExisting) return false;

    const dayDiff = daysBetweenYmd(startDate.trim(), evt.date.trim());
    const isNearDate = dayDiff === null || dayDiff <= 3;
    const isWithinTwoWeeks = dayDiff === null || dayDiff <= 14;

    if (normInput === normExisting && isWithinTwoWeeks) {
      return true;
    }

    if (!isNearDate) return false;

    if (
      normInput.length >= 6 &&
      normExisting.length >= 6 &&
      (normExisting.includes(normInput) || normInput.includes(normExisting))
    ) {
      return true;
    }

    const existingTokens = new Set(getTitleTokens(normExisting));
    if (inputTokens.size === 0 || existingTokens.size === 0) return false;

    let intersection = 0;
    inputTokens.forEach((token) => {
      if (existingTokens.has(token)) intersection++;
    });

    const union = new Set([...inputTokens, ...existingTokens]).size;
    const jaccard = union > 0 ? intersection / union : 0;
    const minCoverage =
      intersection / Math.min(inputTokens.size, existingTokens.size);

    return jaccard >= 0.5 || (intersection >= 2 && minCoverage >= 0.65);
  });
}
