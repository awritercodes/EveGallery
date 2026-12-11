# EveGallery

**EveGallery** is a full-stack college event tracking and archival platform designed to keep hackathons, seminars, workshops, competitions, and cultural showcases organized in one place.

---

## Core Features

- **Dual-Track Timeline (`Timeline`)**: Split Campus/In-Person (`#F59E0B` warm amber) and Online/Virtual (`#F43F5E` sunset coral) tracks with live timezone support (`Asia/Kathmandu` NPT default) and an automatic **12:00 AM midnight rollover** divider separating Upcoming from Completed events.
- **Interactive Calendar (`Calendar`)**: Switch between **Month**, **Week**, and **Day** views with track-colored event pills, emerald registration rings, and a **Selected Day Events** detail panel with clickable registration and guideline links.
- **Browser Routes**: Open sections at `/posters`, `/clubs`, `/deadlines`, `/calendar`, `/memories`, `/settings`, and `/profile`; event details have shareable `/event/:id` URLs with browser back/forward support.
- **Hall of Memories (`Hall of Memories`)**: Personal campus journal and multi-photo archive (up to 10 compressed photos per entry) with `Public` / `Private` visibility, Admin diary CRUD, a lightbox photo viewer, and a **Dark Mode Cards: ON / OFF** toggle between sleek charcoal (`#131318`) and warm archival paper (`#F7F5F0`).
- **AI Poster Upload & Extraction (`+ Upload Poster`)**: Client-side image compression (`<= 1200px`) followed by structured extraction via Gemini (`POST /api/extract-poster`), automatic Bikram Sambat (BS) to Gregorian (AD) date conversion, 3-way Registration Fee override (`Free`, `---`, or `Amount (NRs)`), and automatic in-browser **Tesseract.js OCR** fallback when the AI endpoint is unreachable.
- **Admin Dashboard & Moderation Queue (`Admin Dashboard`)**: Review visitor-submitted posters in the **Pending Approval Queue** (`Inspect & Edit`, `Approve & Publish`, `Reject`), manage event records, toggle personal `Registered` / `Attended` status, and curate memories.
- **Local Sandbox Mode (`localhost` only)**: Offline development and end-to-end testing seeded in `localStorage` with a floating `Visitor | Admin` role switcher and `Reset Seed Data` control—automatically disabled and tree-shaken out of production builds.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), History API routing, Lucide Icons, Motion
- **Typography**: Mona Sans (wordmark & page headers), Bricolage Grotesque (event & memory titles), Inter (metadata, NRs fee pills, diary copy)
- **Backend / API**: Node.js + Express (`server.ts`), `@google/genai` (`POST /api/extract-poster`), local image upload helper (`POST /api/upload-image`)
- **OCR Fallback**: `tesseract.js` in-browser OCR + offline mock sample helper
- **Persistence**: Dual-backend support for **$0 Supabase** (`@supabase/supabase-js` + PostgreSQL RLS + `evegallery-media` Storage) and **Firebase Firestore / Auth**, plus local `localStorage` sandbox on `localhost`
- **Testing**: Vitest (`tests/local-smoke.test.ts`)

---

## Project Structure

```text
├── index.html                  # HTML entry point, SEO meta tags, Google Fonts
├── server.ts                   # Express server, Vite middleware, Gemini poster extraction API
├── supabase_schema.sql         # PostgreSQL schema, triggers, and Row-Level Security (RLS)
├── firestore.rules             # Firebase security rules (if using Firestore backend)
├── src/
│   ├── App.tsx                 # Route-aware app shell, timezone clock, auth & data orchestration
│   ├── index.css               # Tailwind v4 import and @theme font tokens
│   ├── components/
│   │   ├── Navbar.tsx          # Sticky glassmorphic top navigation bar
│   │   ├── EveGalleryLogo.tsx  # Brand inline SVG emblem
│   │   ├── TimelineView.tsx    # Dual-track timeline & midnight rollover divider
│   │   ├── CalendarView.tsx    # Month / Week / Day calendar & selected day drawer
│   │   ├── MemoriesView.tsx    # Hall of Memories bento archive & Dark/Paper toggle
│   │   ├── MemoryModal.tsx     # Multi-photo memory editor modal
│   │   ├── UploadPosterModal.tsx # AI poster scanner, Tesseract fallback, fee controls
│   │   ├── EventDetailModal.tsx # Full event modal & registration links
│   │   ├── AdminView.tsx       # Pending queue, event/memory CRUD, admin auth
│   │   └── LocalSandboxBadge.tsx # Dev-only localhost role switcher & seed reset pill
│   ├── data/seedData.ts        # Starter campus events & memories
│   ├── lib/
│   │   ├── appRoutes.ts        # Browser URL to view/event route mapping
│   │   ├── dataService.ts      # Unified data/auth router (Sandbox / Supabase / Firebase)
│   │   ├── supabaseService.ts  # Supabase Postgres, Auth & Storage adapter
│   │   ├── firestoreService.ts # Firebase Firestore & Auth adapter
│   │   └── localSandbox.ts     # Localhost-only localStorage persistence & provider
│   ├── types/evegallery.ts     # Core TypeScript types, EVENT_TYPES, PRIMARY_ADMIN_EMAIL
│   └── utils/                  # Timezone rollover, BS/AD helpers, OCR & image compression
├── tests/
│   ├── local-smoke.test.ts     # Automated smoke tests for rollover, fees, filters & queue
│   └── app-routes.test.ts      # Browser route and deep-link tests
└── vercel.json                 # SPA rewrites for direct route access on Vercel
```

---

## Getting Started Locally

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy the example environment file:

```bash
cp .env.example .env.local
```

Available variables in `.env.example`:

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-side Gemini API key used by `POST /api/extract-poster` (never prefix with `VITE_`). Leave empty locally to test the `tesseract.js` OCR fallback. |
| `APP_URL` | Hosted application URL (used for callbacks/links in deployment). |
| `VITE_SUPABASE_URL` | Optional Supabase Project URL for live database persistence. |
| `VITE_SUPABASE_ANON_KEY` | Optional Supabase `anon` public key. |
| `VITE_LOCAL_SANDBOX` | Keep unset or `"false"` in production. Only applies in non-production builds on `localhost`/`127.0.0.1`. |

### 3. Run the Development Server

```bash
npm run dev
```

Open **http://localhost:3000**. Without Supabase credentials, EveGallery runs in **Local Sandbox Mode** on `localhost` so you can test the full visitor upload, admin approval, and Hall of Memories workflow immediately.

---

## Verification & Production Build

Run TypeScript type-checking, local smoke tests, and production bundling:

```bash
npm run lint
npm run test:local
npm run build
```

For production Node hosting:

```bash
npm run start
```
