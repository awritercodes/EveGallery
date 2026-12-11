import jsQR from 'jsqr';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

export interface NonAiLinkExtractionResult {
  registrationLink: string;
  guidelinesLink: string;
  qrUrls: string[];
  mentionedUrls: string[];
  allUrls: string[];
  extractor: 'non-ai-qr-and-links';
}

const MAX_URL_LENGTH = 500;

/**
 * Normalizes and validates URLs strictly to http:// or https://,
 * rejecting javascript:, data:, file:, or malformed values.
 */
export function sanitizeSafeHttpUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let candidate = raw.trim().replace(/[.,;!?)]+$/, '').replace(/^["'<]+|["'>]+$/g, '');
  if (!candidate) return null;

  // Repair common poster print / OCR omissions
  candidate = candidate.replace(/^(https?:\/\/)bitly\//i, '$1bit.ly/');
  if (/^(bitly|bit\.ly|forms\.gle|qrfy\.io|tinyurl\.com|t\.co|lu\.ma|luma\.co|docs\.google\.com|drive\.google\.com|medium\.com)\//i.test(candidate)) {
    candidate = `https://${candidate.replace(/^bitly\//i, 'bit.ly/')}`;
  }

  if (!/^https?:\/\//i.test(candidate)) {
    return null;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    const finalUrl = parsed.toString();
    return finalUrl.length <= MAX_URL_LENGTH ? finalUrl : finalUrl.slice(0, MAX_URL_LENGTH);
  } catch {
    return null;
  }
}

/**
 * Deterministically extracts all mentioned HTTP/HTTPS URLs and known bare short-links
 * from poster caption text, on-device OCR text, or copy-pasted event announcements.
 */
export function extractMentionedUrlsFromText(rawText: string): string[] {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];

  const fullUrls = rawText.match(/https?:\/\/[^\s)>"'<]+/gi) ?? [];
  const bareShortLinks =
    rawText.match(
      /\b(?:bitly|bit\.ly|forms\.gle|qrfy\.io|tinyurl\.com|docs\.google\.com|drive\.google\.com|medium\.com)\/[^\s)>"'<]+/gi
    ) ?? [];

  const deduped = new Set<string>();
  for (const candidate of [...fullUrls, ...bareShortLinks]) {
    const clean = sanitizeSafeHttpUrl(candidate);
    if (clean) deduped.add(clean);
  }
  return Array.from(deduped);
}

const GUIDELINES_CONTEXT_REGEX = /\b(guideline|guidelines|rulebook|rules|handbook|brochure|syllabus|faq|detail|details|info|medium)\b/i;
const REGISTRATION_CONTEXT_REGEX = /\b(register|registration|rsvp|apply|application|form|ticket|tickets|enroll|join|sign\s*up|submit)\b/i;
const GUIDELINES_URL_REGEX = /(guideline|rulebook|rules|faq|doc|pdf|notion|brochure|handbook|medium\.com)/i;
const REGISTRATION_URL_REGEX = /(register|rsvp|forms\.gle|docs\.google\.com\/forms|apply|qrfy|ticket|enroll|signup|lu\.ma)/i;

function inferUrlContextIntent(url: string, lines: string[]): 'guidelines' | 'registration' | 'neutral' {
  const lower = url.toLowerCase();
  const normalizedShort = lower.replace(/^https?:\/\//, '');

  for (let i = 0; i < lines.length; i++) {
    const lineLower = lines[i].toLowerCase();
    const prevLower = i > 0 ? lines[i - 1].toLowerCase() : '';
    const repairedLine = lineLower.replace(/bitly\//g, 'bit.ly/');

    if (
      lineLower.includes(lower) ||
      lineLower.includes(normalizedShort) ||
      repairedLine.includes(normalizedShort)
    ) {
      const windowText = `${prevLower} ${lineLower}`;
      if (GUIDELINES_CONTEXT_REGEX.test(windowText) && !REGISTRATION_CONTEXT_REGEX.test(windowText)) {
        return 'guidelines';
      }
      if (REGISTRATION_CONTEXT_REGEX.test(windowText) && !GUIDELINES_CONTEXT_REGEX.test(windowText)) {
        return 'registration';
      }
    }
  }

  if (GUIDELINES_URL_REGEX.test(lower)) return 'guidelines';
  if (REGISTRATION_URL_REGEX.test(lower)) return 'registration';
  return 'neutral';
}

/**
 * Pure non-AI classifier separating decoded QR URLs and mentioned links into
 * registrationLink and guidelinesLink.
 */
export function classifyExtractedLinks(
  mentionedUrls: string[],
  qrUrls: string[],
  rawText = ''
): NonAiLinkExtractionResult {
  const cleanMentioned = Array.from(
    new Set(mentionedUrls.map((u) => sanitizeSafeHttpUrl(u)).filter((u): u is string => Boolean(u)))
  );
  const cleanQr = Array.from(
    new Set(qrUrls.map((u) => sanitizeSafeHttpUrl(u)).filter((u): u is string => Boolean(u)))
  );

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let registrationLink = '';
  let guidelinesLink = '';

  // Pass 1: Classify explicit context matches from mentioned text URLs first
  for (const url of cleanMentioned) {
    const intent = inferUrlContextIntent(url, lines);
    if (intent === 'guidelines' && !guidelinesLink) {
      guidelinesLink = url;
    } else if (intent === 'registration' && !registrationLink) {
      registrationLink = url;
    }
  }

  // Pass 2: Classify QR URLs (QR codes are commonly registration forms, unless clearly a guideline link)
  for (const qUrl of cleanQr) {
    if (qUrl === registrationLink || qUrl === guidelinesLink) continue;
    const intent = inferUrlContextIntent(qUrl, lines);
    if (intent === 'guidelines' && !guidelinesLink) {
      guidelinesLink = qUrl;
    } else if (!registrationLink) {
      registrationLink = qUrl;
    } else if (!guidelinesLink) {
      guidelinesLink = qUrl;
    }
  }

  // Pass 3: Assign remaining neutral mentioned URLs into empty slots
  for (const url of cleanMentioned) {
    if (url === registrationLink || url === guidelinesLink) continue;
    if (!registrationLink) {
      registrationLink = url;
    } else if (!guidelinesLink) {
      guidelinesLink = url;
    }
  }

  const allUrls = Array.from(new Set([...cleanQr, ...cleanMentioned]));
  return {
    registrationLink,
    guidelinesLink,
    qrUrls: cleanQr,
    mentionedUrls: cleanMentioned,
    allUrls,
    extractor: 'non-ai-qr-and-links',
  };
}

function cropRgbaRegion(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  x: number,
  y: number,
  w: number,
  h: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const srcStart = ((y + row) * srcWidth + x) * 4;
    const srcEnd = srcStart + w * 4;
    out.set(rgba.subarray(srcStart, srcEnd), row * w * 4);
  }
  return out;
}

/**
 * Decodes QR code URLs from a PNG or JPEG image buffer on Node.js using pure JS decoders + jsQR
 * (zero AI / zero external calls).
 */
export function decodeQrUrlsFromImageBuffer(buffer: Buffer, mimeType: string): string[] {
  if (!buffer || buffer.length === 0) return [];

  let width = 0;
  let height = 0;
  let rgba: Uint8ClampedArray;

  const normalizedMime = mimeType.toLowerCase();
  try {
    if (normalizedMime === 'image/png') {
      const parsed = PNG.sync.read(buffer);
      width = parsed.width;
      height = parsed.height;
      rgba = new Uint8ClampedArray(parsed.data.buffer, parsed.data.byteOffset, parsed.data.byteLength);
    } else if (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') {
      const parsed = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
      width = parsed.width;
      height = parsed.height;
      rgba = new Uint8ClampedArray(parsed.data.buffer, parsed.data.byteOffset, parsed.data.byteLength);
    } else {
      return [];
    }
  } catch {
    return [];
  }

  if (width < 24 || height < 24 || rgba.length < width * height * 4) {
    return [];
  }

  const regions: Array<[number, number, number, number]> = [
    [0, 0, width, height],
    [0, Math.floor(height * 0.45), width, Math.ceil(height * 0.55)],
    [Math.floor(width * 0.45), Math.floor(height * 0.45), Math.ceil(width * 0.55), Math.ceil(height * 0.55)],
    [0, Math.floor(height * 0.45), Math.ceil(width * 0.55), Math.ceil(height * 0.55)],
    [Math.floor(width * 0.45), 0, Math.ceil(width * 0.55), Math.ceil(height * 0.55)],
  ];

  const found = new Set<string>();
  for (const [rx, ry, rw, rh] of regions) {
    if (rw < 24 || rh < 24 || rx + rw > width || ry + rh > height) continue;
    const regionPixels =
      rx === 0 && ry === 0 && rw === width && rh === height
        ? rgba
        : cropRgbaRegion(rgba, width, rx, ry, rw, rh);
    const decoded = jsQR(regionPixels, rw, rh, { inversionAttempts: 'attemptBoth' });
    if (decoded?.data) {
      const safe = sanitizeSafeHttpUrl(decoded.data);
      if (safe) found.add(safe);
    }
  }

  return Array.from(found);
}
