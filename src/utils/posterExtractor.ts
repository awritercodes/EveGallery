import { SEED_CLUB_LOGOS } from '../data/seedClubLogos';
import { isLocalSandboxActive } from '../lib/localSandbox';
import {
  ClubLogoRecord,
  ExtractedPosterResult,
  LogoMatchCandidate,
} from '../types/evegallery';
import { compressImageMax1200 } from './imageCompress';
import { runTesseractPosterOcr } from './ocrFallback';
import { extractQrUrlsFromDataUrl } from './qrDecoder';
import {
  findClubLogosForOrganizerName,
  prepareClubLogoVisionPayloads,
} from './svgLogoUtils';

export const OFFLINE_MOCK_EXTRACTION: ExtractedPosterResult = {
  title: 'Winter Hardware & Embedded Systems Jam',
  organizer: 'Robotics & Mechatronics Club',
  eventType: 'Hackathon',
  mode: 'In-Person',
  startDate: '2026-12-20',
  endDate: '2026-12-21',
  timeString: '09:30 AM – 05:30 PM',
  registrationDeadline: '2026-12-18',
  venue: 'Engineering Block B, Robotics Hall',
  feeType: 'paid',
  feeAmountNRs: 350,
  registrationLink: 'https://example.edu/winter-hardware/register',
  guidelinesLink: 'https://example.edu/winter-hardware/guidelines',
  notes:
    'Offline Sandbox Mock Extraction · Original BS Date: 2083 Poush 05–06 (converted to 2026-12-20 AD).',
  matchedLogoIds: ['logo_robotics_mechatronics'],
  matchedClubNames: ['Robotics & Mechatronics Club'],
  logoConfidence: 'high',
};

export interface PosterExtractionPipelineResult {
  extracted: ExtractedPosterResult;
  extractorUsed: 'gemini' | 'tesseract';
  extractorDetail: string;
  previewDataUrl: string;
  posterUrl: string;
  imageDims: string;
}

export async function extractPosterFromSource(
  source: File | Blob | string,
  options?: {
    shouldUpload?: boolean;
    fixedPosterUrl?: string;
    clubLogos?: ClubLogoRecord[];
    onPhase?: (phase: 'gemini' | 'tesseract') => void;
    onOcrProgress?: (pct: number) => void;
  }
): Promise<PosterExtractionPipelineResult> {
  const shouldUpload = options?.shouldUpload ?? true;
  const activeClubLogos: ClubLogoRecord[] =
    options?.clubLogos && options.clubLogos.length > 0
      ? options.clubLogos
      : SEED_CLUB_LOGOS.map((item) => ({ ...item, createdBy: 'preconfigured' }));

  options?.onPhase?.('gemini');

  const compressed = await compressImageMax1200(source, 1200, 0.85);
  const [qrUrls, logoReferences] = await Promise.all([
    extractQrUrlsFromDataUrl(compressed.dataUrl),
    prepareClubLogoVisionPayloads(activeClubLogos, 12),
  ]);
  const imageDims = `${compressed.width}×${compressed.height}px`;
  let resolvedPosterUrl = options?.fixedPosterUrl ?? '';

  const fallbackTesseract = async (
    reason?: string
  ): Promise<PosterExtractionPipelineResult> => {
    options?.onPhase?.('tesseract');
    options?.onOcrProgress?.(0);
    try {
      const { extracted } = await runTesseractPosterOcr(
        compressed.dataUrl,
        (pct) => {
          options?.onOcrProgress?.(pct);
        },
        qrUrls,
        activeClubLogos
      );
      const matchedCount = extracted.matchedClubNames?.length ?? 0;
      const logoSuffix = matchedCount > 0 ? ` + ${matchedCount} Club Logo Match` : '';
      return {
        extracted,
        extractorUsed: 'tesseract',
        extractorDetail: reason
          ? `Fallback: Extracted in-browser via Tesseract.js${qrUrls.length ? ' + QR Decoder' : ''}${logoSuffix} (${reason})`
          : `Fallback: Extracted in-browser via Tesseract.js${qrUrls.length ? ' + QR Decoder' : ''}${logoSuffix}`,
        previewDataUrl: compressed.dataUrl,
        posterUrl: resolvedPosterUrl,
        imageDims,
      };
    } catch (ocrErr) {
      if (!import.meta.env.PROD && isLocalSandboxActive()) {
        return {
          extracted: { ...OFFLINE_MOCK_EXTRACTION },
          extractorUsed: 'tesseract',
          extractorDetail:
            'Offline Sandbox Mock Extraction (OCR unavailable; populated sample)',
          previewDataUrl: compressed.dataUrl,
          posterUrl: resolvedPosterUrl,
          imageDims,
        };
      }
      throw ocrErr;
    }
  };

  try {
    const extractPromise = fetch('/api/extract-poster', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: compressed.dataUrl,
        mimeType: compressed.mimeType,
        referenceYear: 2026,
        qrUrls,
        logoReferences,
      }),
    });

    const uploadPromise = shouldUpload
      ? fetch('/api/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: compressed.dataUrl,
            mimeType: compressed.mimeType,
          }),
        }).catch(() => null)
      : Promise.resolve(null);

    const [extractRes, uploadRes] = await Promise.all([extractPromise, uploadPromise]);

    if (uploadRes && uploadRes.ok) {
      const upJson = await uploadRes.json();
      if (upJson.url) {
        resolvedPosterUrl = upJson.url;
      }
    }

    if (!extractRes.ok) {
      const errJson = await extractRes.json().catch(() => ({}));
      const reason = errJson.error || `HTTP ${extractRes.status}`;
      return await fallbackTesseract(reason);
    }

    const data = await extractRes.json();
    if (!data?.extracted) {
      return await fallbackTesseract('Empty AI response');
    }

    const aiExtracted = data.extracted as ExtractedPosterResult;
    if (!aiExtracted.registrationLink && qrUrls.length > 0) {
      const qrCandidate = qrUrls.find((u) => u !== aiExtracted.guidelinesLink);
      if (qrCandidate) {
        aiExtracted.registrationLink = qrCandidate;
      }
    }

    // Reconcile matched club logos cleanly from Gemini output or organizer alias fallback
    const matchedLogosFromAi: ClubLogoRecord[] = [];
    if (Array.isArray(aiExtracted.matchedLogoIds) && aiExtracted.matchedLogoIds.length > 0) {
      for (const id of aiExtracted.matchedLogoIds) {
        const found = activeClubLogos.find((l) => l.id === id);
        if (found) matchedLogosFromAi.push(found);
      }
    }
    if (matchedLogosFromAi.length === 0 && aiExtracted.organizer) {
      matchedLogosFromAi.push(...findClubLogosForOrganizerName(aiExtracted.organizer, activeClubLogos));
    }

    if (matchedLogosFromAi.length > 0) {
      aiExtracted.matchedLogoIds = matchedLogosFromAi.map((l) => l.id);
      aiExtracted.matchedClubNames = matchedLogosFromAi.map((l) => l.clubName);
      if (!aiExtracted.logoConfidence) {
        aiExtracted.logoConfidence = 'high';
      }
      const confScore =
        aiExtracted.logoConfidence === 'high'
          ? 0.96
          : aiExtracted.logoConfidence === 'medium'
            ? 0.76
            : 0.56;
      const candidates: LogoMatchCandidate[] = matchedLogosFromAi.map((l) => ({
        logoId: l.id,
        clubName: l.clubName,
        confidence: aiExtracted.logoConfidence ?? 'high',
        score: confScore,
        matchedVia: 'vision',
      }));
      aiExtracted.logoMatchCandidates = candidates;
    }

    const matchedBadgeSummary =
      matchedLogosFromAi.length > 0
        ? ` + Matched ${matchedLogosFromAi.map((l) => l.clubName).join(' · ')} Logo`
        : '';

    return {
      extracted: aiExtracted,
      extractorUsed: 'gemini',
      extractorDetail: `Extracted with Gemini AI${qrUrls.length ? ' + QR Decoder' : ''}${matchedBadgeSummary}`,
      previewDataUrl: compressed.dataUrl,
      posterUrl: resolvedPosterUrl,
      imageDims,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return await fallbackTesseract(reason);
  }
}
