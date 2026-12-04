# ShasthyoSetu (স্বাস্থ্য সেতু)

**Track. Care. Connect.** One Health ID that links patients with public, private, NGO and charitable care in Bangladesh.

ShasthyoSetu ("health bridge") is a web platform where a patient owns one Health ID and one record. Hospitals, doctors, pharmacies, blood banks, ambulances and community health workers work on top of that record, and only with the patient's consent.

The pilot area is Mirpur-10, Dhaka.

---

## The problem

- Health records are scattered on paper across every clinic a patient visits, so tests are repeated and history is lost.
- Specialists, ICU beds and ambulances are hard to find in an emergency; families phone around.
- Local pharmacies are not connected, so nobody knows who has a medicine in stock.
- Urgent blood requests are posted on social media, often exposing donors' phone numbers.
- Chronic, maternal and child care depends on people remembering doses, check-ups and vaccine dates.

## What it does

| Area | Features |
|---|---|
| **Health Card & consent** | Health ID with QR code. Reception scans the QR and sees only name, photo and age. The doctor gets record access only after the patient approves (in-app or a 6-digit OTP), for chosen scopes and a set time (24 h by default). Every read is logged; the patient can revoke access at any time. A separate emergency QR shows only blood group, allergies, conditions, medicines and an emergency contact. |
| **Find care** | Map of hospitals, pharmacies, ambulances and donors; ICU and bed availability; hospital ranking by distance, capacity and type; doctor search and profiles. |
| **Booking & payment** | Doctor sessions, booking, cancellation and receipts. Payment methods (bKash, Nagad, card, BanglaQR, cash) run through a mock gateway until real merchant accounts exist. |
| **Records & AI report explanations** | Hospitals and patients upload reports and prescriptions; doctors add notes. AI explains a lab report in Bangla or English and flags values outside the lab's own range. |
| **Health tracking** | Medicine reminders and dose log, mood and symptoms, blood pressure and sugar trends, pregnancy schedule (WHO 8 antenatal contacts), child vaccines on the Bangladesh EPI schedule. |
| **Community health workers** | Home-visit records for pregnant women and children. |
| **Emergency ambulance** | One-tap SOS with GPS pickup, nearest available ambulance, a destination hospital with free ICU or beds, and a live status timeline. Emergency numbers 999 and 16263 are shown wherever help is needed. |
| **Medicine network** | Search a generic medicine by distance; hold units at a pharmacy for 2 hours; pharmacies update stock and mark holds collected. |
| **Blood network** | Blood bank inventory, donor registration with contact consent, urgent blood requests from patients and hospitals, donation drives. A donor's phone number is shown only to the requester of an active request, and only if the donor agreed. |

### Roles

`patient`, `doctor`, `hospital_staff` (reception), `hospital_admin`, `pharmacy`, `blood_bank`, `donor`, `ambulance`, `ngo_admin`, `chw` (community health worker) and `admin`. Each role gets its own dashboard, and every API route checks the role and the resource it touches.

## UN Sustainable Development Goals

Every target below maps to features that are already built, with a measure the platform can record.

| SDG target | Indicator | What ShasthyoSetu measures | Features |
|---|---|---|---|
| **3.8** Universal health coverage | 3.8.1 Coverage of essential health services | Bookings completed; minutes from ambulance request to arrival; medicine and blood requests filled near the patient | Doctors, hospitals and ICU beds, ambulance, medicines, blood |
| **3.1** Maternal health | 3.1.2 Births attended by skilled health personnel | Antenatal contacts kept against the WHO schedule of 8; pregnancies followed by a health worker at home | Pregnancy tracker, CHW visits |
| **3.b** Vaccines | 3.b.1 Population covered by all vaccines in the national programme | EPI doses given on time for each registered child | Child vaccine schedule |
| **3.4** Non-communicable diseases | 3.4.1 Mortality from cardiovascular disease, cancer, diabetes or chronic respiratory disease | Medicine adherence (doses taken ÷ doses due); regular BP and sugar readings | Reminders, BP and sugar tracker, records |

## How the AI works

The AI is one step inside a pipeline the app controls, not a chat window over a model.

1. **Structured extraction:** AI runs in JSON mode with a fixed schema. It only reads test names, values, units and the lab's printed reference range.
2. **Rules in code:** the app, not the model, decides whether each value is above or below range.
3. **Output guard:** the response is schema-checked. Any summary containing diagnosis or dosing words (English or Bangla) is replaced with a safe fallback, and every answer ends with advice to consult a doctor.
4. **Data control:** with the free API tier, only fictional sample reports are sent.

Separately, symptom notes in the health tracker are checked for emergency phrases in Bangla and English (chest pain, can't breathe, unconscious and others); a match shows the 999 / ambulance prompt.

The code is in [src/server/ai-guard.ts](src/server/ai-guard.ts), [src/lib/ai.ts](src/lib/ai.ts) and [src/server/records.ts](src/server/records.ts). Hospital ranking, ambulance matching and medicine search use the app's own scoring by distance, capacity and opening hours ([src/server/ranking.ts](src/server/ranking.ts)).

## Architecture

```mermaid
flowchart LR
  W[Web dashboards<br/>11 roles] --> UI[Next.js server components]
  E[Emergency QR page<br/>no login] --> API
  UI --> SVC
  API["REST /api/v1/*<br/>Zod + role guard"] --> SVC[Domain services<br/>consent · booking · ranking · ambulance · medicine · blood · AI guard]
  SVC --> PG[(Neon Postgres)]
  API --> AUTH[Neon Auth]
  SVC --> OBJ[(Object storage)]
  SVC --> RT[Neon Realtime] --> W
  SVC --> GEM[Google Gemini]
  W --> OSM[OpenStreetMap tiles]
```

Every request goes through: **authenticate → authorise (role + ownership + active consent grant) → validate (Zod) → service → audit log** for any read of patient data.

The full design (ER diagram, schema, consent flow, roadmap) is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Tech stack

| Layer | Choice |
|---|---|
| Web app and REST API | Next.js 16 (App Router, TypeScript), React 19 |
| Database | Neon Postgres, Drizzle ORM, SQL migrations in [drizzle/](drizzle/) |
| Auth | Neon Auth (Better Auth) plus our own `user_roles` table |
| Files | Neon Object Storage (S3 API), private bucket, 5-minute signed URLs |
| Realtime | Neon Realtime (ambulance status, consent prompts) |
| AI | Google Gemini API (`gemini-3.5-flash-lite` by default) |
| Maps | Leaflet + OpenStreetMap |
| QR | `qrcode` (generate), `@zxing/browser` (scan) |
| UI | shadcn/ui, Tailwind CSS v4, Motion, Plus Jakarta Sans + Hind Siliguri |
| Validation | Zod at every API boundary; `@t3-oss/env-nextjs` for env vars |
| Monitoring | Sentry |
| Tests | Vitest unit tests and an end-to-end smoke script |

## Getting started

Requirements: Node.js 20+, npm, and a Neon account (the `neon` CLI).

```bash
npm install
neon login                      # once
neon deploy --env .env.local    # provisions the services in neon.ts and writes env vars to .env.local
npm run db:migrate
npm run db:seed                 # seed data for the Mirpur-10 pilot area, safe to re-run
npm run db:demo-users           # one sign-in per role
npm run dev                     # http://localhost:3000
```

### Environment variables

All variables live in `.env.local`, which is gitignored. `neon deploy` writes most of them; add the rest by hand.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres connection |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` | Neon Auth (cookie secret: 32+ random characters) |
| `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Object storage |
| `NEON_REALTIME_URL`, `NEON_REALTIME_SECRET` | Realtime events |
| `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX` | Neon branch and functions |
| `OTP_PEPPER` | Secret used to hash consent OTPs |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_PAID_TIER` | AI report explanations (optional; the app runs without them) |

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm run start` | Production build and server |
| `npm test` | Unit tests (ranking, consent, booking, records, tracker, ambulance, medicine and blood rules) |
| `npm run smoke` | End-to-end check against a running server: database, auth, storage, functions, realtime, AI, and each feature flow |
| `npm run lint` | ESLint |
| `npm run db:generate` / `db:migrate` / `db:seed` | Schema migrations and seed data |

## Deployment

- **Vercel** (primary): [vercel.json](vercel.json) deploys to region `sin1`, next to the Neon database in Singapore. Add the env vars above in the Vercel project settings.
- **Railway** (alternative): [railway.json](railway.json) builds with `npm run build` and starts with `npm run start`.

Run `npm run db:migrate` against the production database before the first deploy.

## Project structure

```
src/
  app/              pages per role (card, doctor, checkin, records, tracker, sos, pharmacy, donor, blood-bank, ...)
    (public)/       pages without sign-in: map, ICU, doctors, pharmacies, medicines, blood, donors
    api/v1/         REST API route handlers
    e/              emergency QR page
  server/           domain services: consent, booking, ranking, records, ambulance, medicine, blood
  db/               Drizzle schema and seed data
  lib/              auth guard, roles, AI client, storage, realtime, env
  components/       shared UI and shadcn/ui components
drizzle/            SQL migrations
scripts/            smoke test and demo users
tests/              Vitest unit tests
docs/               architecture and design notes
```

## Safety and privacy

- **No false live data:** bed counts, medicine stock and blood units are shown as "reported … ago, call to confirm", never as live figures.
- **Seed data is fictional:** pilot-area hospitals, pharmacies and donors use invented names, so no real hospital is shown with made-up capacity. Seed rows carry an `is_demo` flag.
- **Data minimisation:** reception never sees medical data; doctors see only the scopes the patient approved, until the grant expires.
- **Privacy:** NID is stored only as a salted hash; files use short-lived signed URLs; every read of patient records is logged and visible to the patient.

## Third-party services and tools

- **Services:** Neon (Postgres, Auth, Object Storage, Realtime, Functions), Google Gemini API, OpenStreetMap tiles, Sentry, Vercel.
- **Open-source libraries:** listed in [package.json](package.json); the main ones are Next.js, React, Drizzle ORM, Better Auth, shadcn/ui, Tailwind CSS, Leaflet, Motion, Zod, Recharts, `qrcode` and `@zxing/browser`.
- **AI-assisted development:** parts of the code and documentation were written with AI coding assistants (Claude Code) and reviewed by the team.

## License

Released under the [MIT License](LICENSE).
