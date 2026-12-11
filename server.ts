import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import {
  classifyExtractedLinks,
  decodeQrUrlsFromImageBuffer,
  extractMentionedUrlsFromText,
} from './src/utils/linkExtractor';
import {
  createMobileClubLogo,
  createMobileEvent,
  detectMobileSyncProvider,
  getMobileBootstrapSnapshot,
  resolveMobileAuth,
  updateMobileEventStatus,
  upsertMobileTracking,
} from './src/server/mobileSyncAdapter';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(__dirname, 'public', 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // Serve uploaded posters and archival memory photos
  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Upload poster or memory image locally so Firestore docs stay compact
  app.post('/api/upload-image', (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body ?? {};
      if (typeof imageBase64 !== 'string' || typeof mimeType !== 'string') {
        return res.status(400).json({ error: 'imageBase64 and mimeType are required.' });
      }
      const ext = ALLOWED_IMAGE_MIME[mimeType.toLowerCase()];
      if (!ext) {
        return res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPEG, or WebP.' });
      }
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
        return res.status(400).json({ error: 'Image must be between 1 byte and 6 MB.' });
      }

      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.join(UPLOADS_DIR, filename);
      fs.writeFileSync(targetPath, buffer);
      return res.json({ url: `/uploads/${filename}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to store uploaded image.';
      return res.status(500).json({ error: message });
    }
  });

  // Gemini AI Event Poster Extractor
  const handleExtractPoster = async (req: express.Request, res: express.Response) => {
    try {
      const { imageBase64, mimeType, referenceYear, qrUrls, logoReferences } = req.body ?? {};
      if (typeof imageBase64 !== 'string' || typeof mimeType !== 'string') {
        return res.status(400).json({ error: 'imageBase64 and mimeType are required.' });
      }
      if (!ALLOWED_IMAGE_MIME[mimeType.toLowerCase()]) {
        return res.status(400).json({ error: 'Unsupported image MIME type. Use PNG, JPEG, or WebP.' });
      }

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      if (!cleanBase64 || cleanBase64.length > 10_000_000) {
        return res.status(400).json({ error: 'Poster image payload is invalid or exceeds 7 MB.' });
      }

      const validQrUrls = Array.isArray(qrUrls)
        ? qrUrls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 5)
        : [];
      const qrHint =
        validQrUrls.length > 0
          ? `\n8. Decoded QR code URL(s) found on this poster: ${validQrUrls.join(', ')}. Use them verbatim for 'registrationLink' (e.g. registration form / QR landing page) or 'guidelinesLink' when appropriate without inventing URLs.`
          : '';

      interface IncomingLogoRef {
        id: string;
        clubName: string;
        aliases: string[];
        visualDescription: string;
        imageBase64: string;
        mimeType: string;
      }

      const validLogoRefs: IncomingLogoRef[] = Array.isArray(logoReferences)
        ? logoReferences
          .filter((item): item is IncomingLogoRef => {
            if (!item || typeof item !== 'object') return false;
            const rec = item as Record<string, unknown>;
            if (
              typeof rec.id !== 'string' ||
              typeof rec.clubName !== 'string' ||
              typeof rec.imageBase64 !== 'string' ||
              typeof rec.mimeType !== 'string'
            ) {
              return false;
            }
            const refMime = rec.mimeType.toLowerCase();
            if (!ALLOWED_IMAGE_MIME[refMime]) return false;
            const cleaned = rec.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
            return cleaned.length > 0 && cleaned.length <= 200_000;
          })
          .slice(0, 12)
        : [];

      const parts: Array<
        | { inlineData: { mimeType: string; data: string } }
        | { text: string }
      > = [
          {
            inlineData: {
              mimeType: mimeType.toLowerCase(),
              data: cleanBase64,
            },
          },
        ];

      const currentYear =
        typeof referenceYear === 'number' ? referenceYear : new Date().getFullYear();

      let logoRuleHint = '';
      if (validLogoRefs.length > 0) {
        validLogoRefs.forEach((ref, idx) => {
          const cleanRefBase64 = ref.imageBase64.replace(
            /^data:image\/[a-zA-Z0-9+.-]+;base64,/,
            ''
          );
          const aliases = Array.isArray(ref.aliases)
            ? ref.aliases.filter((a): a is string => typeof a === 'string').slice(0, 8)
            : [];
          parts.push({
            text: `Configured Reference Club Logo #${idx + 1} | id="${ref.id}" | clubName="${ref.clubName}" | aliases=${JSON.stringify(aliases)} | visualCues="${typeof ref.visualDescription === 'string' ? ref.visualDescription : ''}"`,
          });
          parts.push({
            inlineData: {
              mimeType: ref.mimeType.toLowerCase(),
              data: cleanRefBase64,
            },
          });
        });

        logoRuleHint = `\n${validQrUrls.length > 0 ? '9' : '8'}. Pre-configured & custom Club Logo Recognition: Compare any emblems, crests, geometric marks, or wordmarks in the poster's headers, corners, or footers against the Configured Reference Club Logo images above. Carefully differentiate among similar logos. Populate 'matchedLogoIds' with the exact id(s) and 'matchedClubNames' with the exact registered clubName(s) that appear on the poster, and set 'logoConfidence' ("high", "medium", or "low"). Whenever one or more reference logos match, use their registered 'clubName'(s) verbatim in 'organizer' (joining co-organizers cleanly with " · ", e.g. "The Zerone · LOCUS 2027"). If none match visually or by alias, return [] for 'matchedLogoIds' and 'matchedClubNames'.`;
      }

      parts.push({
        text: `Analyze the first image (the college/university event poster) carefully and extract structured event details.
Rules:
1. Convert any Nepali Bikram Sambat (BS) dates (e.g., 2083 Poush 01, 2083/09/01, Baisakh-Chaitra) into Gregorian AD dates formatted strictly as YYYY-MM-DD for 'startDate', 'endDate', and 'registrationDeadline'. Whenever a BS date is converted, preserve the original BS date string verbatim inside 'notes' (e.g. "Original BS Date: 2083 Poush 01").
2. If a Gregorian year is omitted on the poster, assume ${currentYear}. If the poster prints only a submission/registration deadline (e.g. "Deadline: 20 Dec" or "Deadline: November 23, 2026") without a separate event day or clock time, set BOTH 'startDate' and 'registrationDeadline' to that YYYY-MM-DD deadline, set 'endDate' to "", and set 'timeString' to "11:59 PM (Submission Deadline)". Otherwise, if it is a single-day event set 'endDate' to "", and if no registration deadline is shown set 'registrationDeadline' to "".
3. Classify 'eventType' strictly as one of: Hackathon, Seminar, Workshop, Competition, Cultural, Other. For co-organizers in the banner (e.g. a magazine/club and festival like "The Zerone" + "LOCUS 2027"), combine cleanly in 'organizer' (e.g. "The Zerone · LOCUS 2027").
4. Classify 'mode' strictly as 'In-Person' (physical campus hall, auditorium, lab, or venue) or 'Online' (Zoom, Discord, Google Meet, virtual workshop, or online article/writing submission competition without a physical venue).
5. For registration fee extraction — NEVER confuse prize money with registration fees:
   - Prize Pool, Cash Prize, Award, 1st/2nd/3rd Prize, or Popular Choice Award amounts are NOT registration fees. Put prize details into 'notes' instead.
   - If explicitly free ("Free", "Free Entry", "No Registration Fee"), set feeType to "free" and feeAmountNRs to null.
   - Only if a registration/entry/ticket fee in NRs/NPR/Rs is explicitly printed, set feeType to "paid" and feeAmountNRs to that numeric amount (e.g. 500).
   - If registration fee is not mentioned (even when Prize Pool is printed), set feeType to "unspecified" and feeAmountNRs to null.
6. Extract 'registrationLink' and 'guidelinesLink' only from explicit printed URLs or decoded QR URLs; preserve exact URLs verbatim and otherwise return "".
7. Summarize key details, themes/categories, prize pools, eligibility, contact email, matched club logos, or original BS date strings in 'notes'.${qrHint}${logoRuleHint}`,
      });

      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts,
        },
        config: {
          systemInstruction:
            'You are an accurate campus event archivist extracting structured metadata and visually matching organizing club logos from college event posters. Return valid JSON matching the schema without inventing URLs or unprinted details.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Event title' },
              organizer: { type: Type.STRING, description: 'Organizing club, society, or department' },
              matchedLogoIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Matched IDs from Configured Reference Club Logos appearing on this poster',
              },
              matchedClubNames: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Matched club names from Configured Reference Club Logos',
              },
              logoConfidence: {
                type: Type.STRING,
                enum: ['high', 'medium', 'low'],
                description: 'Confidence level of visual/alias club logo match',
              },
              eventType: {
                type: Type.STRING,
                enum: ['Hackathon', 'Seminar', 'Workshop', 'Competition', 'Cultural', 'Other'],
              },
              mode: {
                type: Type.STRING,
                enum: ['In-Person', 'Online'],
              },
              startDate: { type: Type.STRING, description: 'Start date in Gregorian AD YYYY-MM-DD format' },
              endDate: { type: Type.STRING, description: 'End date in Gregorian AD YYYY-MM-DD or empty string' },
              timeString: { type: Type.STRING, description: 'Event time range, e.g. 10:00 AM - 04:00 PM' },
              registrationDeadline: { type: Type.STRING, description: 'Registration deadline in YYYY-MM-DD or empty string' },
              venue: { type: Type.STRING, description: 'Physical campus venue or online platform' },
              feeType: {
                type: Type.STRING,
                enum: ['free', 'paid', 'unspecified'],
              },
              feeAmountNRs: {
                type: Type.NUMBER,
                nullable: true,
                description: 'Numeric registration fee in NRs when feeType is paid, else null',
              },
              registrationLink: { type: Type.STRING, description: 'Registration URL if printed, else empty string' },
              guidelinesLink: { type: Type.STRING, description: 'Guidelines URL if printed, else empty string' },
              notes: { type: Type.STRING, description: 'Original BS dates if converted, plus summary notes' },
            },
            required: ['title', 'organizer', 'eventType', 'mode', 'startDate', 'timeString', 'feeType'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      return res.json({ extracted: parsed, extractor: 'gemini' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Poster extraction failed.';
      console.error('Poster extraction error:', err);
      const status =
        message.includes('API_KEY_INVALID') || message.includes('GEMINI_API_KEY')
          ? 400
          : message.includes('PERMISSION_DENIED')
            ? 403
            : message.includes('RESOURCE_EXHAUSTED')
              ? 429
              : 500;
      return res.status(status).json({ error: message });
    }
  };

  app.post('/api/extract-poster', handleExtractPoster);
  app.post('/api/scan-poster', handleExtractPoster);

  // -------------------------------------------------------------------------
  // Mobile Companion Sync API (Zero AI — QR & Mentioned Link Extraction Only)
  // -------------------------------------------------------------------------
  const mapMobileErrorStatus = (msg: string): number => {
    if (/token|identity|sign-in is required/i.test(msg)) return 401;
    if (/authorization|superadmin|admin/i.test(msg)) return 403;
    if (/must be|required|invalid|characters|formatted|at least|not found/i.test(msg)) return 400;
    return 500;
  };

  // Non-AI link extractor: extracts ONLY registration & guidelines links from QR codes + mentioned URLs
  app.post('/api/mobile/extract-links', (req, res) => {
    try {
      const { imageBase64, mimeType, rawText, qrUrls } = req.body ?? {};
      const safeRawText = typeof rawText === 'string' ? rawText.slice(0, 25_000) : '';
      const clientQrUrls = Array.isArray(qrUrls)
        ? qrUrls.filter((u): u is string => typeof u === 'string').slice(0, 15)
        : [];

      let imageQrUrls: string[] = [];
      if (typeof imageBase64 === 'string' && imageBase64.trim()) {
        const cleanMime = typeof mimeType === 'string' ? mimeType.toLowerCase() : 'image/png';
        if (!['image/png', 'image/jpeg', 'image/jpg'].includes(cleanMime)) {
          return res.status(400).json({
            error: 'For server QR scanning, use image/png or image/jpeg (or pass decoded qrUrls / rawText).',
          });
        }
        const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        const buffer = Buffer.from(cleanBase64, 'base64');
        if (buffer.length > 6 * 1024 * 1024) {
          return res.status(400).json({ error: 'Poster image exceeds 6 MB limit.' });
        }
        imageQrUrls = decodeQrUrlsFromImageBuffer(buffer, cleanMime);
      }

      const mentionedUrls = extractMentionedUrlsFromText(safeRawText);
      const mergedQrUrls = Array.from(new Set([...imageQrUrls, ...clientQrUrls]));
      const result = classifyExtractedLinks(mentionedUrls, mergedQrUrls, safeRawText);
      return res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to extract links from input.';
      return res.status(400).json({ error: msg });
    }
  });

  app.get('/api/mobile/bootstrap', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));
      const snapshot = await getMobileBootstrapSnapshot(provider, auth);
      return res.json(snapshot);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Mobile bootstrap failed.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  app.get('/api/mobile/events', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));
      const snapshot = await getMobileBootstrapSnapshot(provider, auth);
      return res.json({
        serverTime: snapshot.serverTime,
        timezone: snapshot.timezone,
        events: snapshot.events,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch events.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  app.post('/api/mobile/events', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));
      const body = (req.body ?? {}) as Record<string, unknown>;
      const created = await createMobileEvent(provider, auth, body);
      return res.status(201).json({ ok: true, ...created });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create event.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  app.patch('/api/mobile/events/:id', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));
      const nextStatus = String((req.body ?? {}).status ?? '') as
        | 'approved'
        | 'pending_approval'
        | 'rejected';
      await updateMobileEventStatus(provider, auth, req.params.id, nextStatus);
      return res.json({ ok: true, id: req.params.id, status: nextStatus });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update event status.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  app.post('/api/mobile/tracking', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));
      const saved = await upsertMobileTracking(
        provider,
        auth,
        (req.body ?? {}) as Record<string, unknown>
      );
      return res.json({ ok: true, tracking: saved });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update tracking.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  app.get('/api/mobile/memories', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));
      const snapshot = await getMobileBootstrapSnapshot(provider, auth);
      return res.json({
        serverTime: snapshot.serverTime,
        memories: snapshot.memories,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch memories.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  app.get('/api/mobile/club-logos', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));
      const snapshot = await getMobileBootstrapSnapshot(provider, auth);
      return res.json({
        serverTime: snapshot.serverTime,
        clubLogos: snapshot.clubLogos,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch club logos.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  app.post('/api/mobile/club-logos', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));
      const id = await createMobileClubLogo(
        provider,
        auth,
        (req.body ?? {}) as Record<string, unknown>
      );
      return res.status(201).json({ ok: true, id });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save club logo.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  // Bidirectional batch sync: pushes offline mobile queue, then returns latest snapshot
  app.post('/api/mobile/sync', async (req, res) => {
    try {
      const modeHeader = req.header('x-evegallery-mobile-mode');
      const provider = detectMobileSyncProvider(modeHeader);
      const auth = await resolveMobileAuth(provider, req.header('authorization'));

      const body = (req.body ?? {}) as Record<string, unknown>;
      const eventsToCreate = Array.isArray(body.eventsToCreate)
        ? body.eventsToCreate.slice(0, 20)
        : [];
      const trackingUpdates = Array.isArray(body.trackingUpdates)
        ? body.trackingUpdates.slice(0, 50)
        : [];
      const statusUpdates = Array.isArray(body.statusUpdates)
        ? body.statusUpdates.slice(0, 20)
        : [];
      const clubLogosToCreate = Array.isArray(body.clubLogosToCreate)
        ? body.clubLogosToCreate.slice(0, 10)
        : [];

      const errors: string[] = [];
      let eventsCreated = 0;
      let trackingUpdated = 0;
      let statusesUpdated = 0;
      let clubLogosCreated = 0;

      for (const item of eventsToCreate) {
        if (!item || typeof item !== 'object') continue;
        try {
          await createMobileEvent(provider, auth, item as Record<string, unknown>);
          eventsCreated++;
        } catch (err) {
          errors.push(`event: ${err instanceof Error ? err.message : 'invalid payload'}`);
        }
      }

      for (const item of trackingUpdates) {
        if (!item || typeof item !== 'object') continue;
        try {
          await upsertMobileTracking(provider, auth, item as Record<string, unknown>);
          trackingUpdated++;
        } catch (err) {
          errors.push(`tracking: ${err instanceof Error ? err.message : 'invalid payload'}`);
        }
      }

      for (const item of statusUpdates) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        try {
          await updateMobileEventStatus(
            provider,
            auth,
            String(rec.id ?? ''),
            String(rec.status ?? '') as 'approved' | 'pending_approval' | 'rejected'
          );
          statusesUpdated++;
        } catch (err) {
          errors.push(`status: ${err instanceof Error ? err.message : 'unauthorized'}`);
        }
      }

      for (const item of clubLogosToCreate) {
        if (!item || typeof item !== 'object') continue;
        try {
          await createMobileClubLogo(provider, auth, item as Record<string, unknown>);
          clubLogosCreated++;
        } catch (err) {
          errors.push(`clubLogo: ${err instanceof Error ? err.message : 'invalid payload'}`);
        }
      }

      const snapshot = await getMobileBootstrapSnapshot(provider, auth);
      return res.json({
        syncedAt: snapshot.serverTime,
        applied: {
          eventsCreated,
          trackingUpdated,
          statusesUpdated,
          clubLogosCreated,
        },
        errors,
        snapshot,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Mobile sync failed.';
      return res.status(mapMobileErrorStatus(msg)).json({ error: msg });
    }
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
  const HOST = process.env.HOST || '127.0.0.1';

  app.listen(PORT, HOST, () => {
    console.log(`EveGallery server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
