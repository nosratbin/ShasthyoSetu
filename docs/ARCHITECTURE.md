# ShasthyoSetu — System Architecture & Roadmap (Phase 0)

*Track. Care. Connect.* — one Health ID connecting patients with public, private, NGO and charitable care in Bangladesh.

Status legend: ✅ done · 🟡 in progress · ⬜ pending · 🧪 mock/demo (clearly labelled in UI)

---

## 1. Technology decisions

| Layer | Choice | Why |
|---|---|---|
| Web dashboards + REST API | **Next.js 15 (App Router, TypeScript)** in one app | One codebase, one deploy to Vercel. API lives at `/api/v1/*` (Route Handlers), dashboards are server components. |
| Database | **Neon Postgres** + **Drizzle ORM** + `pg` (node-postgres) with `attachDatabasePool` | Neon's recommended driver on Vercel Fluid compute; typed schema and SQL migrations in git. |
| Auth | **Neon Auth** (Better Auth under the hood), provisioned by `neon init` | Sessions and password hashing handled by a maintained library; users live in the same Postgres, so roles join directly to our tables. Fallback: Better Auth self-hosted (same API shape). |
| Role-based access | Own `user_roles` table + a `requireRole()` guard on every API route and dashboard layout | Auth provider says *who*; our DB says *what they may do*. |
| File storage | **Neon Object Storage** (reports, prescriptions) | Private bucket, short-lived signed URLs, size/MIME checks on upload. |
| Realtime | **Neon Realtime** (ambulance status, access-approval prompts) | Patient sees "Doctor X requests access" without polling. Falls back to 5 s polling. |
| AI | **Google Gemini API** (`gemini-3.5-flash-lite` by default, `GEMINI_MODEL` to change) for the summarizer and assistant | One key, server-side only. Free tier: only fictional sample reports are sent (Google may read free-tier data); real patients' files need a paid key (`GEMINI_PAID_TIER=true`). Safety layer in our code (see §7). Neon AI Gateway was the first plan; dropped because it needs paid credits. |
| Maps | **Leaflet + OpenStreetMap** tiles | Free, no key; Google Maps can be swapped later. Directions open the device's maps app. |
| QR | `qrcode` (generate), `@zxing/browser` (web scan), `mobile_scanner` (Flutter) | |
| Payments | **Mock gateway** (default) + **Polar sandbox** when a Polar token is present | bKash / Nagad / BanglaQR / card / cash appear as methods; all are simulated and labelled 🧪 until real merchant credentials exist. Polar is a card checkout prototype only; it cannot settle BDT mobile-money. |
| Notifications | `notifications` table + in-app inbox now; **Web Push** (service worker + VAPID keys, no Firebase) in Phase 10; FCM only if the Flutter app is built | |
| Voice | Browser Web Speech API (STT/TTS, `bn-BD` / `en-US`) on web; `speech_to_text` + `flutter_tts` on mobile | No extra service. Bangla STT quality depends on the device. |
| Mobile (patient) | **Flutter** app consuming the same REST API | **Deferred** (Phase 12, not built for now). Flutter is not installed on this machine. |
| Tests | **Vitest** (unit: ranking, consent expiry, AI guard, validation) + API smoke script against a running server | |
| Validation | **Zod** at every API boundary, shared by forms | |
| UI | shadcn/ui (Base UI preset) + beUI and ObsidianUI registries, Tailwind CSS v4; colours and fonts from `docs/DESIGN.md`, everything else from `docs/APPLE_DESIGN.md` | See §8. |
| Auth UI | Better Auth UI (shadcn registry) on top of `@neon/auth` | Sign-in, sign-up, reset password without hand-rolled forms. |
| Env validation | `@t3-oss/env-nextjs` + `server-only` | Missing secrets fail at startup; server modules can't leak into the browser bundle. |

**Hosting:** Vercel (web + API, `vercel.json`, region `sin1` next to the Neon database in Singapore) and Neon (DB, auth, storage, AI gateway, realtime). `railway.json` is kept as an alternative host for the same app.

---

## 2. System architecture

```mermaid
flowchart LR
  subgraph Clients
    W[Web dashboards<br/>8 roles]
    M[Flutter patient app]
    E[Emergency QR page<br/>no login]
  end
  subgraph Vercel["Next.js on Vercel"]
    UI[Server components / pages]
    API["REST /api/v1/*<br/>Zod + requireRole()"]
    SVC[Domain services<br/>consent · booking · ranking · referral · ambulance-match · ai-guard]
  end
  GEM[Google Gemini API]
  subgraph Neon
    PG[(Postgres)]
    AUTH[Neon Auth]
    OBJ[(Object storage)]
    RT[Realtime]
  end
  PAY[Mock pay / Polar sandbox]
  OSM[OpenStreetMap tiles]
  FCM[Firebase CM - later]

  W --> UI --> SVC
  M --> API --> SVC
  E --> API
  SVC --> PG
  API --> AUTH
  SVC --> OBJ
  SVC --> RT --> W & M
  SVC --> GEM
  SVC --> PAY
  W & M --> OSM
  SVC -.-> FCM
```

Every request: **authenticate (Neon Auth session) → authorize (role + resource ownership + active consent grant) → validate (Zod) → service → audit log (for any patient-data read)**.

---

## 3. Roles and the QR-access decision

Roles: `patient`, `doctor`, `hospital_staff` (receptionist), `hospital_admin`, `pharmacy`, `blood_bank`, `donor`, `ambulance`, `ngo_admin`, `chw` (community health worker), `admin`.

**Who scans the Health Card QR? → The receptionist scans; the doctor gets the access.**

1. Receptionist scans the QR. They see only name, photo, Health ID and age — enough to check the patient in. No medical data.
2. Check-in creates an **access request** naming the treating doctor (and their hospital), the scopes (e.g. `summary`, `reports`, `prescriptions`), and a duration (default 24 h, max 7 days).
3. Patient gets an approval prompt (in-app, realtime) or a 6-digit OTP to tell the receptionist if they have no smartphone at hand.
4. On approval an **access grant** is issued to *that doctor at that hospital*, for those scopes, until the expiry time. Hospital-admin uploads of reports go to the patient's record but they cannot browse it.
5. Every read through a grant writes an **access log** row; the patient sees "who saw what, when" and can revoke any grant early.

Why: receptionists handle the queue but should not read medical records (data minimisation); doctors need the records but should not be slowed by scanning. A doctor may also scan directly (same flow, request names themselves).

**Emergency QR** is a separate token printed on the card/lock-screen. Opening it shows only blood group, allergies, chronic conditions, current medicines and emergency contact, logs the view (IP, time), and is rate-limited. It never reveals reports or history. The patient can rotate the token.

---

## 4. ER diagram

```mermaid
erDiagram
  users ||--o{ user_roles : has
  users ||--o| patients : "is"
  users ||--o| doctors : "is"
  users ||--o{ org_members : "works at"
  organizations ||--o{ org_members : employs
  organizations ||--o| hospitals : "type=hospital/ngo/clinic/uhc"
  organizations ||--o| pharmacies : "type=pharmacy"
  organizations ||--o{ ambulances : operates
  organizations ||--o{ subsidy_programs : offers

  patients ||--|| health_cards : owns
  health_cards ||--o{ access_requests : receives
  access_requests ||--o| access_grants : "approved as"
  access_grants ||--o{ access_logs : "used in"
  patients ||--o{ access_logs : "audited for"

  doctors ||--o{ doctor_affiliations : at
  hospitals ||--o{ doctor_affiliations : has
  doctor_affiliations ||--o{ doctor_sessions : schedules
  doctor_sessions ||--o{ appointments : booked
  patients ||--o{ appointments : books
  appointments ||--o{ payments : "paid by"

  patients ||--o{ medical_records : has
  medical_records ||--o{ prescriptions : contains
  prescriptions ||--o{ prescription_items : lists
  medicines ||--o{ prescription_items : "prescribed as"
  patients ||--o{ diagnostic_reports : has
  diagnostic_reports ||--o| report_summaries : "AI summary"

  pharmacies ||--o{ medicine_inventory : stocks
  medicines ||--o{ medicine_inventory : "stocked as"
  medicine_inventory ||--o{ medicine_reservations : reserved

  organizations ||--o{ blood_inventory : "holds (type=blood_bank)"
  users ||--o| blood_donors : "registers as"
  blood_requests ||--o{ blood_request_responses : gets
  blood_donors ||--o{ blood_request_responses : sends

  ambulances ||--o{ ambulance_requests : assigned
  patients ||--o{ ambulance_requests : raises
  hospitals ||--o{ ambulance_requests : destination

  referrals }o--|| patients : for
  referrals }o--|| hospitals : "from / to"
  subsidy_programs ||--o{ subsidy_enrollments : enrolls
  patients ||--o{ subsidy_enrollments : in

  patients ||--o{ medication_schedules : takes
  medication_schedules ||--o{ dose_logs : logs
  patients ||--o{ health_logs : "mood / symptom / vitals"
  patients ||--o{ pregnancies : tracks
  patients ||--o{ vaccinations : receives
  patients ||--o{ chw_visits : visited

  users ||--o{ notifications : receives
  users ||--o{ feedback : gives
  users ||--o{ complaints : files
  ai_conversations ||--o{ ai_messages : contains
  users ||--o{ audit_events : "acts in"
```

---

## 5. Database schema (summary)

All ids are `uuid` (`gen_random_uuid()`), all tables have `created_at timestamptz default now()`. Enums are Postgres enums. Full DDL lives in `src/db/schema/*.ts` (Drizzle) and generated SQL in `drizzle/`.

| Table | Key columns | Constraints / indexes |
|---|---|---|
| `users` | managed by Neon Auth (`neon_auth.users_sync`) — we reference `user_id text` | |
| `profiles` | user_id PK, full_name, phone, locale (`bn`/`en`), photo_key | unique(phone) |
| `user_roles` | user_id, role enum | PK(user_id, role) |
| `organizations` | name, type enum(`gov_hospital, private_hospital, ngo_hospital, charitable_hospital, uhc, community_clinic, pharmacy, blood_bank, diagnostic, ambulance_service`), lat, lng, address, phone, verified_at, is_demo | gist-free index on (lat,lng); idx(type) |
| `org_members` | org_id FK, user_id, member_role | PK(org_id,user_id) |
| `hospitals` | org_id PK/FK, accreditation, rating_avg, rating_count, specialties text[], beds_total, beds_free, icu_total, icu_free, capacity_updated_at, emergency bool, free_services text | check(icu_free between 0 and icu_total) |
| `patients` | user_id PK, dob, sex, blood_group enum, nid_hash (sha256+pepper), address, lat, lng, district, upazila | unique(nid_hash) |
| `health_cards` | patient_id unique FK, health_id unique (`SS-XXXX-XXXX-XXXX`, Luhn digit), allergies text[], chronic_conditions text[], current_medicines text[], emergency_contact_name/phone, emergency_token unique, share_tracker bool, insurance_or_subsidy | |
| `access_requests` | card_id FK, requested_by (user), for_doctor_id FK, org_id FK, scopes text[], duration_hours, otp_hash, status enum(`pending,approved,denied,expired`), expires_at | idx(card_id,status) |
| `access_grants` | request_id unique FK, patient_id, grantee_user_id, org_id, scopes, starts_at, ends_at, revoked_at | idx(grantee_user_id, ends_at) |
| `access_logs` | patient_id, actor_user_id (nullable for emergency), grant_id, action, resource, ip, at | idx(patient_id, at desc) |
| `doctors` | user_id PK, bmdc_reg_no unique, specialty, qualifications, bio, fee_bdt, verified_at | idx(specialty) |
| `doctor_affiliations` | doctor_id, org_id | unique(doctor_id, org_id) |
| `doctor_sessions` | affiliation_id, starts_at, ends_at, capacity, mode(`in_person`,`tele`) | check(ends_at > starts_at) |
| `appointments` | session_id, patient_id, serial_no, status enum(`booked,cancelled,completed,no_show`), reason | unique(session_id, serial_no); partial unique(session_id, patient_id) where status='booked' |
| `payments` | appointment_id, amount_bdt numeric(10,2), method enum(`bkash,nagad,card,banglaqr,cash,polar`), provider(`mock`,`polar`), provider_ref, status enum(`pending,paid,failed,refunded`), receipt_no unique | |
| `medical_records` | patient_id, doctor_id, org_id, visit_at, notes, diagnosis_text | idx(patient_id, visit_at desc) |
| `prescriptions` / `prescription_items` | record_id; medicine_id, dose, frequency, days | |
| `diagnostic_reports` | patient_id, org_id, uploaded_by, title, kind, file_key, mime, size_bytes, sha256 | check(size_bytes <= 10 MB) |
| `report_summaries` | report_id unique, lang, summary_md, flagged_values jsonb, model, created_at | |
| `medicines` | generic_name, strength, form, category (generic only, no brand names) | unique(generic_name, strength, form), idx(lower(generic_name)) |
| `pharmacies` | org_id PK, license_no, open_hours jsonb (per weekday), is_24h, categories text[] | |
| `medicine_inventory` | pharmacy_id, medicine_id, on_hand (≥ 0), price_bdt, updated_at | unique(pharmacy_id, medicine_id). on_hand is the pharmacy's own count and reserving never changes it: free units = on_hand − live holds (held and unexpired), so expiry needs no job. Collecting a hold lowers on_hand in the same transaction; a stock edit below held units is refused. No `source` column: demo rows are flagged on the organisation. |
| `medicine_reservations` | inventory_id, patient_id, qty (1–10), status(`held,collected,cancelled`), expires_at (2 h), collected_at | Reserve locks the inventory row; one live hold per item, max 5, only at a pharmacy open now. |
| `blood_inventory` | bank_id (organization of type blood_bank; no separate blood_banks table), blood_group, units, updated_at | PK(bank_id, blood_group) |
| `blood_donors` | user_id PK, blood_group, area (general, not exact), lat/lng (rounded to ~1 km), last_donation_at, available bool, contact_consent bool | idx(blood_group, available) |
| `blood_requests` / `blood_request_responses` | requester_id, org_id (set for hospital posts), hospital_id (where blood is needed, from the list), blood_group, units, urgency, needed_by (≤ 7 days), status; donor_id, response | Max 3 open per requester. Donors see no patient identity. A donor's phone is read through `canSeeDonorContact` on every request (consent + yes + owner + open) and never stored on the request. |
| `donation_drives` | org_id, title, starts_at (future only), address, created_by | Created by blood bank or hospital staff for their own org. |
| `ambulances` | org_id, reg_no unique, driver_name, driver_phone, kind(`basic`,`icu`), status(`available,dispatched,offline`), lat, lng, location_updated_at, is_demo | idx(status) |
| `ambulance_requests` | patient_id nullable, caller_phone, pickup_lat/lng, need_icu, ambulance_id, start_lat/lng, destination_org_id, status enum(`assigned,en_route,arrived,to_hospital,completed,cancelled`), assigned_at … cancelled_at, is_demo. A row exists only once an ambulance is assigned. `share_emergency_info` deferred to the crew view | idx(status), idx(patient_id, assigned_at), unique active per ambulance and per patient |
| `referrals` | patient_id, from_org_id, to_org_id, from_doctor_id, reason, urgency, status(`sent,accepted,rejected,completed`), grant_id (records travel with consent) | |
| `subsidy_programs` / `subsidy_enrollments` | org_id, kind(`gov_voucher,csr_slot,ngo_free,charity_low_cost`), slots_total, slots_used, eligibility; patient_id, status | check(slots_used <= slots_total) |
| `ngo_resources` | org_id, kind(`supply,volunteer,service`), description, qty, updated_at | |
| `medication_schedules` / `dose_logs` | patient_id, medicine name, times time[], start/end; scheduled_at, taken_at, status | |
| `health_logs` | patient_id, kind(`mood,symptom,bp,glucose,weight`), value jsonb, logged_at | idx(patient_id, kind, logged_at) |
| `pregnancies`, `vaccinations`, `child_growth` | maternal & child care | |
| `chw_visits` | chw_user_id, patient_id, notes, referred_org_id | |
| `notifications` | user_id, kind, title, body, data jsonb, read_at | idx(user_id, read_at) |
| `feedback` | user_id, target_type, target_id, rating 1–5, comment | check(rating between 1 and 5) |
| `complaints` | user_id, target_type, target_id, body, status(`open,in_review,resolved`), response, resolved_by | |
| `ai_conversations` / `ai_messages` | user_id, used_health_context bool; role, content, safety_flags | |
| `audit_events` | actor, action, entity, entity_id, meta jsonb | admin-side audit (verification, role changes) |

Analytics are SQL views over `appointments`, `referrals`, `health_logs` that **group by district and week and drop groups with fewer than 5 patients** (k-anonymity), never exposing patient ids.

---

## 6. Project folder structure

```
/                               Next.js app (web + API) — deployed to Vercel
├─ neon.ts                      Neon services (created by `neon init`)
├─ drizzle.config.ts
├─ drizzle/                     generated SQL migrations
├─ src/
│  ├─ app/
│  │  ├─ (public)/              landing, login, register, emergency/[token], map demo
│  │  ├─ patient/               health overview, card, bookings, reports, tracker, finder, ambulance, assistant…
│  │  ├─ doctor/  hospital/  pharmacy/  blood/  ambulance/  ngo/  chw/  admin/
│  │  └─ api/v1/                REST route handlers (one folder per resource)
│  ├─ db/  schema/*.ts  index.ts  seed/ (Mirpur-10 demo data)
│  ├─ server/                   domain services (consent, booking, payments, ranking, ambulance, referral, ai)
│  ├─ lib/                      auth guard, zod schemas, geo, health-id, storage, realtime
│  └─ components/ ui/  map/  card/  charts/
├─ tests/                       vitest unit tests + api smoke script
├─ mobile/                      Flutter patient app (Phase 12, deferred)
└─ docs/                        DESIGN.md, APPLE_DESIGN.md, ARCHITECTURE.md, API.md, TESTING.md, DEPLOY.md, USER_MANUAL.md, REPORT.md
```

---

## 7. Safety rules that are built in, not bolted on

- **No fake live data.** Every demo row has `is_demo` in data (never announced in the UI). Bed/ICU numbers, medicine stock and blood units say "reported … ago, call to confirm", never "live".
- **Demo organisations are fictional.** Mirpur-10 demo hospitals, pharmacies and donors use invented names at plausible coordinates, so we never publish made-up bed counts or phone numbers under a real hospital's name.
- **Emergency numbers are real and shown everywhere help is needed:** 999 (national emergency) and 16263 (Shasthyo Batayon health helpline).
- **AI guard (summarizer + assistant):** system prompt forbids diagnosis and prescribing; the model only extracts values and the lab's printed range, and code (not the model) marks values above/below range; output is schema-checked and any summary with diagnosis or dosing words (English + Bangla) is replaced by a safe fallback; a pre-check routes emergency phrases (chest pain, can't breathe, unconscious, heavy bleeding, stroke signs, suicidal thoughts — Bangla + English) straight to an emergency card with 999 / ambulance button before any model call; every answer ends with "consult a doctor"; patient health context is sent only if the patient toggled consent for that conversation.
- **Privacy:** NID stored only as salted hash; donor contact shown only when `contact_consent` and only to the requester of an active blood request; file downloads via signed URLs that expire in 5 minutes; every patient-record read is logged.

---

## 8. UI direction

Tokens come from `docs/DESIGN.md` (Plus Jakarta Sans + Hind Siliguri for Bangla, deep green `#006a4e` / `#07845d` on white, radii 8–18 px, 150–300 ms motion). Layout restraint comes from `docs/APPLE_DESIGN.md`: one accent colour for actions, generous whitespace, no decorative gradients, hairline cards, pill CTAs, 17 px body, large touch targets (≥ 44 px) for elderly users. Bangla/English toggle on every screen.

> Note: your brief says "blue and white", but `DESIGN.md` defines a green palette (Bangladesh-flag green). I follow the design file unless you say otherwise; emergency actions use red regardless.

---

## 9. Phased roadmap

Each phase ends with: unit tests passing, `npm run build` passing, a smoke run against the dev server, and this checklist updated.

| Phase | Scope | Exit test |
|---|---|---|
| **0 Foundation** | Next.js app, `neon init` + `neon deploy`, Drizzle schema + migrations, Neon Auth with role guard, design tokens, app shell for each role, Mirpur-10 seed (7 hospitals: 2 gov / 4 private / 1 NGO, 20 ambulances, 40 pharmacies, 10 donors, ≥5 demo users) | build passes; each Neon service round-trips (DB query, sign-up/sign-in, file put/get, AI call, realtime event) |
| **1 Mirpur-10 demo map & directories** | Interactive map (hospitals, ambulances, pharmacies, donors), ICU dashboard, pharmacy directory with open/closed, donor directory, hospital ranking + filters | ranking unit tests; map renders all 77 seeded points |
| **2 Health Card & consent** | Health ID + QR, receptionist check-in, access request → approve/OTP → grant → expiry, access log, revoke, emergency QR page | consent tests (expiry, scope, revoke, OTP) |
| **3 Care access & payment** | Doctor search, profiles, sessions, booking, cancellation, My Bookings, mock pay (bKash/Nagad/card/BanglaQR/cash) + Polar sandbox, receipts | double-booking & capacity tests; payment state machine tests |
| **4 Records & AI summarizer** | Hospital uploads reports/prescriptions, patient uploads, doctor notes & prescriptions, AI report summary (bn/en, flags out-of-range values) | upload validation tests; AI guard tests |
| **5 Tracking & chronic/maternal** | Pill reminders, dose logs, mood/symptom, BP/glucose trends, pregnancy & vaccination schedule, CHW visits | adherence calculation tests |
| **6 Emergency ambulance** | SOS button, GPS pickup, nearest-available match, destination hospital (ICU/bed), status timeline via realtime, simulated movement, 999/16263 | matching tests |
| **7 Medicine & blood networks** | Pharmacy inventory, medicine search by distance + reserve, blood inventory, donor consent, emergency blood requests, hospital urgent posts, donation drives | consent-gated contact test |
| **8 Collaboration** | Referrals with record grant, load-balancing suggestions, subsidy programs & eligibility by card scan, NGO resources, anonymized analytics | k-anonymity test |
| **9 Feedback, admin, AI assistant** | Ratings feed ranking, complaints workflow, admin verification/users/permissions, chat + voice assistant (bn/en) with tool actions (find doctor, hospital, ambulance) | emergency-routing tests |
| **10 Notifications, PWA & ambulance crew** | Web Push (service worker + VAPID) for dose, appointment and consent reminders that arrive with the page closed; installable PWA; ambulance crew view (crew accounts linked to ambulances, see assigned trips, update status; patient's emergency info only if they opt in, every read logged); trips advance server-side instead of only while the patient's page is open | reminder-schedule tests; crew-access test (own trips only, reads logged) |
| **11 Documentation** | API.md (OpenAPI), TESTING.md, DEPLOY.md, USER_MANUAL.md, REPORT.md, SRS + use-case diagram | — |
| **12 Flutter patient app (deferred)** | Not built for now. If revived: card + QR, approvals, bookings, tracker with FCM reminders, finder, SOS, assistant | `flutter test`, APK on test phone |

---

## 10. Feature checklist

| Area | Status |
|---|---|
| Architecture, ER, roadmap (this doc) | ✅ |
| Phase 0 Foundation | ✅ (AI Gateway wired but needs credits: models disabled until purchased) |
| Phase 1 Demo map & directories | ✅ |
| Phase 2 Health Card & consent | ✅ |
| Phase 3 Booking & payment | ✅ |
| Phase 4 Records & AI summarizer | ✅ (AI summaries for sample reports only until a paid Gemini key) |
| Phase 5 Tracking | ✅ (reminders are in-app/browser only until Phase 10 push) |
| Phase 6 Ambulance | ✅ (simulated trips; patients only; crew view in Phase 10) |
| Phase 7 Medicine & blood | ✅ (stock and units as reported, never live; donors see requests on /donor, no push until Phase 10) |
| Phase 8 Collaboration | ⬜ |
| Phase 9 Feedback, admin, assistant | ⬜ |
| Phase 10 Notifications, PWA & crew | ⬜ |
| Phase 11 Docs | ⬜ |
| Phase 12 Flutter app | deferred |
