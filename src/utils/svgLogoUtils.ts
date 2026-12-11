import { ClubLogoRecord, LogoMatchCandidate } from '../types/evegallery';

export const MAX_SVG_MARKUP_CHARS = 12000;

/**
 * Strips scripts, event handlers, foreignObject, and unsafe URLs from user-supplied SVG markup
 * so SVGs are safe to store and render via sandboxed <img src="data:image/svg+xml..." />.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = rawSvg
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .trim();

  if (!trimmed) {
    throw new Error('SVG markup cannot be empty.');
  }

  const svgMatch = trimmed.match(/<svg[\s\S]*<\/svg>/i);
  if (!svgMatch) {
    throw new Error('Invalid SVG markup: must contain an <svg>...</svg> element.');
  }

  let clean = svgMatch[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|applet)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|applet)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:href|xlink:href)\s*=\s*(?:"(?:javascript:|data:text\/html|https?:)[^"]*"|'(?:javascript:|data:text\/html|https?:)[^']*')/gi, '')
    .replace(/javascript\s*:/gi, '');

  if (!/\bxmlns\s*=/i.test(clean)) {
    clean = clean.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  if (clean.length > MAX_SVG_MARKUP_CHARS) {
    throw new Error(
      `SVG markup is too large (${clean.length.toLocaleString()} chars). Keep inline SVG under ${MAX_SVG_MARKUP_CHARS.toLocaleString()} characters or upload PNG/SVG asset.`
    );
  }

  return clean;
}

export function svgMarkupToDataUrl(svgMarkup: string): string {
  const clean = svgMarkup.trim();
  if (!clean) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
}

export function resolveClubLogoSrc(
  logo: Pick<ClubLogoRecord, 'svgMarkup' | 'logoUrl'>
): string {
  if (logo.svgMarkup && logo.svgMarkup.trim()) {
    return svgMarkupToDataUrl(logo.svgMarkup);
  }
  return logo.logoUrl?.trim() || '';
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Unable to decode logo image: ${src.slice(0, 64)}`));
    img.src = src;
  });
}

/**
 * Renders any SVG or bitmap logo onto a compact 128x128 PNG canvas so multimodal
 * vision APIs (which require raster PNG/JPEG rather than raw SVG XML) can inspect it directly.
 */
export async function rasterizeLogoSrcToPngBase64(
  src: string,
  size = 128
): Promise<{ imageBase64: string; mimeType: 'image/png' } | null> {
  if (!src || typeof document === 'undefined') return null;
  try {
    const img = await loadImageElement(src);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#0B0D12';
    ctx.fillRect(0, 0, size, size);

    const w = img.naturalWidth || img.width || size;
    const h = img.naturalHeight || img.height || size;
    const padding = 8;
    const avail = size - padding * 2;
    const scale = Math.min(avail / w, avail / h);
    const drawW = w * scale;
    const drawH = h * scale;
    const offsetX = (size - drawW) / 2;
    const offsetY = (size - drawH) / 2;
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    return {
      imageBase64: canvas.toDataURL('image/png'),
      mimeType: 'image/png',
    };
  } catch {
    return null;
  }
}

export async function prepareClubLogoVisionPayloads(
  clubLogos: ClubLogoRecord[],
  maxCount = 12
): Promise<
  Array<{
    id: string;
    clubName: string;
    aliases: string[];
    visualDescription: string;
    imageBase64: string;
    mimeType: 'image/png';
  }>
> {
  const candidates = clubLogos.slice(0, maxCount);
  const rendered = await Promise.all(
    candidates.map(async (logo) => {
      const src = resolveClubLogoSrc(logo);
      const raster = await rasterizeLogoSrcToPngBase64(src, 128);
      if (!raster) return null;
      return {
        id: logo.id,
        clubName: logo.clubName,
        aliases: logo.aliases,
        visualDescription: logo.visualDescription,
        imageBase64: raster.imageBase64,
        mimeType: raster.mimeType,
      };
    })
  );
  return rendered.filter((item): item is NonNullable<typeof item> => item !== null);
}

/**
 * Extracts a normalized 24x24 spatial edge/contrast descriptor vector from pixel RGBA data
 * over a rectangular region [rx, ry, rw, rh]. Zero-mean unit-norm allows contrasting both
 * light-on-dark and dark-on-light emblems using |cosineSimilarity|.
 */
export function extractGridDescriptor(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  grid = 20
): number[] {
  const vec = new Array<number>(grid * grid).fill(0);
  if (rw <= 0 || rh <= 0 || imgW <= 0 || imgH <= 0) return vec;

  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(imgW, Math.floor(rx + rw));
  const y1 = Math.min(imgH, Math.floor(ry + rh));
  const spanW = Math.max(1, x1 - x0);
  const spanH = Math.max(1, y1 - y0);

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const sx0 = x0 + Math.floor((gx * spanW) / grid);
      const sx1 = Math.max(sx0 + 1, x0 + Math.floor(((gx + 1) * spanW) / grid));
      const sy0 = y0 + Math.floor((gy * spanH) / grid);
      const sy1 = Math.max(sy0 + 1, y0 + Math.floor(((gy + 1) * spanH) / grid));

      let sumLum = 0;
      let count = 0;
      for (let y = sy0; y < sy1 && y < imgH; y++) {
        for (let x = sx0; x < sx1 && x < imgW; x++) {
          const idx = (y * imgW + x) * 4;
          const a = rgba[idx + 3] / 255;
          const lum =
            (0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]) * a;
          sumLum += lum;
          count++;
        }
      }
      vec[gy * grid + gx] = count > 0 ? sumLum / count : 0;
    }
  }

  let mean = 0;
  for (let i = 0; i < vec.length; i++) mean += vec[i];
  mean /= vec.length;

  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    vec[i] -= mean;
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm > 1e-6) {
    for (let i = 0; i < vec.length; i++) {
      vec[i] /= norm;
    }
  }
  return vec;
}

export function cosineSimilarityAbs(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
  }
  return Math.abs(dot);
}

/**
 * Computes visual similarity scores [0..1] between each configured club logo and
 * candidate badge/header zones on the uploaded poster (top-left, top-right, top-center,
 * bottom corners) across 1:1 and 5:2 aspect boxes.
 */
export async function computePosterVisualLogoScores(
  posterDataUrl: string,
  clubLogos: ClubLogoRecord[]
): Promise<Record<string, number>> {
  const scores: Record<string, number> = {};
  if (!posterDataUrl || clubLogos.length === 0 || typeof document === 'undefined') {
    return scores;
  }

  try {
    const posterImg = await loadImageElement(posterDataUrl);
    const canvas = document.createElement('canvas');
    const targetW = 360;
    const scale = targetW / Math.max(1, posterImg.naturalWidth || posterImg.width);
    const targetH = Math.max(120, Math.round((posterImg.naturalHeight || posterImg.height) * scale));
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return scores;

    ctx.drawImage(posterImg, 0, 0, targetW, targetH);
    const posterData = ctx.getImageData(0, 0, targetW, targetH).data;

    // Candidate badge/emblem windows in standard event poster header/footer zones
    const zones = [
      { rx: targetW * 0.04, ry: targetH * 0.03, rw: targetW * 0.28, rh: targetH * 0.11 }, // Top-left wide
      { rx: targetW * 0.06, ry: targetH * 0.03, rw: targetW * 0.16, rh: targetH * 0.12 }, // Top-left square
      { rx: targetW * 0.52, ry: targetH * 0.03, rw: targetW * 0.22, rh: targetH * 0.12 }, // Top-right emblem
      { rx: targetW * 0.72, ry: targetH * 0.03, rw: targetW * 0.22, rh: targetH * 0.12 }, // Top-far-right
      { rx: targetW * 0.36, ry: targetH * 0.02, rw: targetW * 0.28, rh: targetH * 0.12 }, // Top-center crest
      { rx: targetW * 0.05, ry: targetH * 0.85, rw: targetW * 0.22, rh: targetH * 0.11 }, // Bottom-left
      { rx: targetW * 0.72, ry: targetH * 0.85, rw: targetW * 0.22, rh: targetH * 0.11 }, // Bottom-right
    ];

    const zoneDescriptors = zones.map((z) =>
      extractGridDescriptor(posterData, targetW, targetH, z.rx, z.ry, z.rw, z.rh, 20)
    );

    const logoCanvas = document.createElement('canvas');
    logoCanvas.width = 64;
    logoCanvas.height = 64;
    const lCtx = logoCanvas.getContext('2d');
    if (!lCtx) return scores;

    for (const logo of clubLogos) {
      const src = resolveClubLogoSrc(logo);
      if (!src) continue;
      try {
        const logoImg = await loadImageElement(src);
        lCtx.clearRect(0, 0, 64, 64);
        lCtx.drawImage(logoImg, 0, 0, 64, 64);
        const logoRgba = lCtx.getImageData(0, 0, 64, 64).data;
        const logoDesc = extractGridDescriptor(logoRgba, 64, 64, 0, 0, 64, 64, 20);

        let bestSim = 0;
        for (const zDesc of zoneDescriptors) {
          const sim = cosineSimilarityAbs(logoDesc, zDesc);
          if (sim > bestSim) bestSim = sim;
        }
        scores[logo.id] = Number(bestSim.toFixed(3));
      } catch {
        // Ignore single broken logo asset
      }
    }
  } catch {
    return scores;
  }

  return scores;
}

function normalizeTokenText(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9@]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Combines OCR text + alias signals AND visual patch similarity scores against the configured
 * club logo registry to match and differentiate clubs cleanly offline.
 */
export function matchClubLogosOffline(
  rawText: string,
  clubLogos: ClubLogoRecord[],
  visualScores: Record<string, number> = {}
): LogoMatchCandidate[] {
  const normalizedOcr = normalizeTokenText(rawText);
  const candidates: LogoMatchCandidate[] = [];

  for (const logo of clubLogos) {
    const terms = Array.from(
      new Set([logo.clubName, ...(logo.aliases || [])].map((t) => t.trim()).filter(Boolean))
    );

    let textScore = 0;
    for (const term of terms) {
      const normTerm = normalizeTokenText(term);
      if (!normTerm) continue;
      if (normalizedOcr.includes(normTerm)) {
        const weight = normTerm.length >= 8 ? 0.92 : normTerm.length >= 4 ? 0.8 : 0.65;
        if (weight > textScore) textScore = weight;
      } else if (normTerm.includes(' ')) {
        // Partial multi-word token overlap
        const words = normTerm.split(' ').filter((w) => w.length >= 4);
        if (words.length >= 2) {
          const matchedWords = words.filter((w) => normalizedOcr.includes(w)).length;
          if (matchedWords === words.length) {
            textScore = Math.max(textScore, 0.78);
          }
        }
      }
    }

    const visualScore = visualScores[logo.id] ?? 0;
    const weightedVisual = visualScore >= 0.42 ? Math.min(0.9, visualScore * 1.15) : visualScore * 0.45;
    const combinedScore = Number(Math.max(textScore, weightedVisual).toFixed(3));

    if (textScore >= 0.6 || visualScore >= 0.46) {
      const confidence: LogoMatchCandidate['confidence'] =
        combinedScore >= 0.78 ? 'high' : combinedScore >= 0.56 ? 'medium' : 'low';
      const matchedVia: LogoMatchCandidate['matchedVia'] =
        textScore >= weightedVisual ? 'ocr-alias' : 'visual-signature';
      candidates.push({
        logoId: logo.id,
        clubName: logo.clubName,
        confidence,
        score: combinedScore,
        matchedVia,
      });
    }
  }

  return candidates.sort((a, b) => b.score - a.score);
}

/**
 * Matches an organizingClub label (which may list co-organizers like "The Zerone · LOCUS 2027")
 * against the registered club logos so UI views can render the right SVG badge(s).
 */
export function findClubLogosForOrganizerName(
  organizerName: string,
  clubLogos: ClubLogoRecord[]
): ClubLogoRecord[] {
  const normOrg = normalizeTokenText(organizerName);
  if (!normOrg || clubLogos.length === 0) return [];

  const matched: ClubLogoRecord[] = [];
  for (const logo of clubLogos) {
    const terms = [logo.clubName, ...(logo.aliases || [])]
      .map(normalizeTokenText)
      .filter((t) => t.length >= 2);
    if (terms.some((term) => normOrg === term || normOrg.includes(term) || term.includes(normOrg))) {
      matched.push(logo);
    }
  }
  return matched;
}
