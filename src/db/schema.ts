// Phase 0 tables: identity, roles, organisations and the Mirpur-10 directory data.
// Later phases add their tables here with new migrations (see docs/ARCHITECTURE.md §5).
import {
  pgTable, pgEnum, uuid, text, integer, boolean, timestamp, doublePrecision,
  date, jsonb, numeric, primaryKey, index, uniqueIndex, check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const roleEnum = pgEnum("role", [
  "patient", "doctor", "hospital_staff", "hospital_admin", "pharmacy",
  "blood_bank", "donor", "ambulance", "ngo_admin", "chw", "admin",
]);

export const orgTypeEnum = pgEnum("org_type", [
  "gov_hospital", "private_hospital", "ngo_hospital", "charitable_hospital",
  "uhc", "community_clinic", "pharmacy", "blood_bank", "diagnostic", "ambulance_service",
]);

export const bloodGroupEnum = pgEnum("blood_group", ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]);

export const ambulanceStatusEnum = pgEnum("ambulance_status", ["available", "dispatched", "offline"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

// user_id is the Neon Auth user id (text).
export const profiles = pgTable("profiles", {
  userId: text("user_id").primaryKey(),
  fullName: text("full_name").notNull(),
  phone: text("phone").unique(),
  locale: text("locale").notNull().default("en"),
  area: text("area"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
});

export const userRoles = pgTable("user_roles", {
  userId: text("user_id").notNull().references(() => profiles.userId, { onDelete: "cascade" }),
  role: roleEnum("role").notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.role] })]);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  nameBn: text("name_bn"),
  type: orgTypeEnum("type").notNull(),
  address: text("address").notNull(),
  phone: text("phone"),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("organizations_type_idx").on(t.type), index("organizations_geo_idx").on(t.lat, t.lng)]);

export const orgMembers = pgTable("org_members", {
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => profiles.userId, { onDelete: "cascade" }),
  memberRole: text("member_role").notNull(),
}, (t) => [primaryKey({ columns: [t.orgId, t.userId] })]);

export const hospitals = pgTable("hospitals", {
  orgId: uuid("org_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  accreditation: text("accreditation"),
  ratingAvg: numeric("rating_avg", { precision: 2, scale: 1 }).notNull().default("0"),
  ratingCount: integer("rating_count").notNull().default(0),
  specialties: text("specialties").array().notNull().default(sql`'{}'::text[]`),
  bedsTotal: integer("beds_total").notNull().default(0),
  bedsFree: integer("beds_free").notNull().default(0),
  icuTotal: integer("icu_total").notNull().default(0),
  icuFree: integer("icu_free").notNull().default(0),
  // When the hospital last reported capacity: shown in UI, never labelled "live".
  capacityUpdatedAt: timestamp("capacity_updated_at", { withTimezone: true }),
  emergency: boolean("emergency").notNull().default(false),
  freeServices: text("free_services"),
}, (t) => [
  check("hospitals_icu_ck", sql`${t.icuFree} between 0 and ${t.icuTotal}`),
  check("hospitals_beds_ck", sql`${t.bedsFree} between 0 and ${t.bedsTotal}`),
]);

export const pharmacies = pgTable("pharmacies", {
  orgId: uuid("org_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  licenseNo: text("license_no"),
  // { "mon": ["09:00","22:00"], ... } local Dhaka time; null day = closed
  openHours: jsonb("open_hours").$type<Record<string, [string, string] | null>>(),
  is24h: boolean("is_24h").notNull().default(false),
  categories: text("categories").array().notNull().default(sql`'{}'::text[]`),
});

export const ambulances = pgTable("ambulances", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
  regNo: text("reg_no").notNull().unique(),
  driverName: text("driver_name").notNull(),
  driverPhone: text("driver_phone"),
  kind: text("kind").notNull().default("basic"), // basic | icu
  status: ambulanceStatusEnum("status").notNull().default("available"),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  locationUpdatedAt: timestamp("location_updated_at", { withTimezone: true }).defaultNow().notNull(),
  isDemo: boolean("is_demo").notNull().default(false),
}, (t) => [index("ambulances_status_idx").on(t.status)]);

export const bloodDonors = pgTable("blood_donors", {
  userId: text("user_id").primaryKey().references(() => profiles.userId, { onDelete: "cascade" }),
  bloodGroup: bloodGroupEnum("blood_group").notNull(),
  area: text("area").notNull(), // general area only
  // Rounded to ~1 km so exact homes are never exposed.
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  lastDonationAt: date("last_donation_at"),
  available: boolean("available").notNull().default(true),
  contactConsent: boolean("contact_consent").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("blood_donors_group_idx").on(t.bloodGroup, t.available)]);

export const patients = pgTable("patients", {
  userId: text("user_id").primaryKey().references(() => profiles.userId, { onDelete: "cascade" }),
  dob: date("dob"),
  sex: text("sex"),
  bloodGroup: bloodGroupEnum("blood_group"),
  nidHash: text("nid_hash"),
  district: text("district"),
  upazila: text("upazila"),
}, (t) => [uniqueIndex("patients_nid_hash_uq").on(t.nidHash)]);

export const doctors = pgTable("doctors", {
  userId: text("user_id").primaryKey().references(() => profiles.userId, { onDelete: "cascade" }),
  bmdcRegNo: text("bmdc_reg_no").notNull().unique(),
  specialty: text("specialty").notNull(),
  qualifications: text("qualifications"),
  feeBdt: integer("fee_bdt").notNull().default(500),
  bio: text("bio"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
}, (t) => [index("doctors_specialty_idx").on(t.specialty)]);

// ── Phase 2: Health Card & consent (docs/ARCHITECTURE.md §3) ──

export const accessRequestStatusEnum = pgEnum("access_request_status", ["pending", "approved", "denied", "expired"]);

export const healthCards = pgTable("health_cards", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: text("patient_id").notNull().unique().references(() => patients.userId, { onDelete: "cascade" }),
  healthId: text("health_id").notNull().unique(), // SS-XXXX-XXXX-XXXX, last digit Luhn
  allergies: text("allergies").array().notNull().default(sql`'{}'::text[]`),
  chronicConditions: text("chronic_conditions").array().notNull().default(sql`'{}'::text[]`),
  currentMedicines: text("current_medicines").array().notNull().default(sql`'{}'::text[]`),
  emergencyContactName: text("emergency_contact_name"),
  emergencyContactPhone: text("emergency_contact_phone"),
  // Random 128-bit token for the public emergency page; the patient can rotate it.
  emergencyToken: text("emergency_token").notNull().unique(),
  createdAt: createdAt(),
});

export const accessRequests = pgTable("access_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  cardId: uuid("card_id").notNull().references(() => healthCards.id, { onDelete: "cascade" }),
  requestedBy: text("requested_by").notNull().references(() => profiles.userId, { onDelete: "cascade" }),
  forDoctorId: text("for_doctor_id").notNull().references(() => profiles.userId, { onDelete: "cascade" }),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  scopes: text("scopes").array().notNull(),
  durationHours: integer("duration_hours").notNull(),
  // HMAC of the 6-digit code shown to the patient (simulated SMS); never sent to browsers.
  otpHash: text("otp_hash").notNull(),
  otpAttempts: integer("otp_attempts").notNull().default(0),
  status: accessRequestStatusEnum("status").notNull().default("pending"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), // request (and OTP) validity
  createdAt: createdAt(),
}, (t) => [index("access_requests_card_status_idx").on(t.cardId, t.status)]);

export const accessGrants = pgTable("access_grants", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id").notNull().unique().references(() => accessRequests.id, { onDelete: "cascade" }),
  patientId: text("patient_id").notNull().references(() => patients.userId, { onDelete: "cascade" }),
  granteeUserId: text("grantee_user_id").notNull().references(() => profiles.userId, { onDelete: "cascade" }),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  scopes: text("scopes").array().notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (t) => [
  index("access_grants_grantee_idx").on(t.granteeUserId, t.endsAt),
  check("access_grants_window_ck", sql`${t.endsAt} > ${t.startsAt}`),
]);

export const accessLogs = pgTable("access_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: text("patient_id").notNull().references(() => patients.userId, { onDelete: "cascade" }),
  actorUserId: text("actor_user_id"), // null for anonymous emergency-page views
  grantId: uuid("grant_id").references(() => accessGrants.id, { onDelete: "set null" }),
  action: text("action").notNull(), // checkin_lookup | read | emergency_view
  resource: text("resource").notNull(), // summary | identity | emergency
  ip: text("ip"),
  at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("access_logs_patient_at_idx").on(t.patientId, t.at.desc()), index("access_logs_ip_at_idx").on(t.ip, t.at)]);

// In-app inbox. Until an SMS provider exists, OTP "SMS" messages land here, labelled as simulated.
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => profiles.userId, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // sms_simulated | access_request | ...
  title: text("title").notNull(),
  body: text("body").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("notifications_user_read_idx").on(t.userId, t.readAt)]);

// ── Phase 3: doctors, sessions, booking, payment ──

export const sessionModeEnum = pgEnum("session_mode", ["in_person", "tele"]);
export const appointmentStatusEnum = pgEnum("appointment_status", ["booked", "cancelled", "completed", "no_show"]);
export const paymentMethodEnum = pgEnum("payment_method", ["bkash", "nagad", "card", "banglaqr", "cash", "polar"]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "paid", "failed", "refunded"]);

export const doctorAffiliations = pgTable("doctor_affiliations", {
  id: uuid("id").primaryKey().defaultRandom(),
  doctorId: text("doctor_id").notNull().references(() => doctors.userId, { onDelete: "cascade" }),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
}, (t) => [uniqueIndex("doctor_affiliations_uq").on(t.doctorId, t.orgId)]);

export const doctorSessions = pgTable("doctor_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  affiliationId: uuid("affiliation_id").notNull().references(() => doctorAffiliations.id, { onDelete: "cascade" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  capacity: integer("capacity").notNull(),
  mode: sessionModeEnum("mode").notNull().default("in_person"),
}, (t) => [
  index("doctor_sessions_starts_idx").on(t.affiliationId, t.startsAt),
  check("doctor_sessions_window_ck", sql`${t.endsAt} > ${t.startsAt}`),
  check("doctor_sessions_capacity_ck", sql`${t.capacity} between 1 and 200`),
]);

export const appointments = pgTable("appointments", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id").notNull().references(() => doctorSessions.id, { onDelete: "cascade" }),
  patientId: text("patient_id").notNull().references(() => patients.userId, { onDelete: "cascade" }),
  serialNo: integer("serial_no").notNull(), // queue number within the session
  status: appointmentStatusEnum("status").notNull().default("booked"),
  reason: text("reason"),
  createdAt: createdAt(),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
}, (t) => [
  uniqueIndex("appointments_serial_uq").on(t.sessionId, t.serialNo),
  // One active booking per patient per session.
  uniqueIndex("appointments_one_booked_uq").on(t.sessionId, t.patientId).where(sql`${t.status} = 'booked'`),
  index("appointments_patient_idx").on(t.patientId),
]);

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  appointmentId: uuid("appointment_id").notNull().references(() => appointments.id, { onDelete: "cascade" }),
  amountBdt: numeric("amount_bdt", { precision: 10, scale: 2 }).notNull(),
  method: paymentMethodEnum("method").notNull(),
  provider: text("provider").notNull().default("mock"), // mock | polar
  providerRef: text("provider_ref"),
  status: paymentStatusEnum("status").notNull().default("pending"),
  receiptNo: text("receipt_no").unique(),
  createdAt: createdAt(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  refundedAt: timestamp("refunded_at", { withTimezone: true }),
}, (t) => [
  // At most one live (pending or paid) payment per appointment; a failed one can be retried.
  uniqueIndex("payments_one_live_uq").on(t.appointmentId).where(sql`${t.status} in ('pending', 'paid')`),
]);

// ── Phase 4: records, prescriptions, reports, AI summaries ──

export const medicalRecords = pgTable("medical_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: text("patient_id").notNull().references(() => patients.userId, { onDelete: "cascade" }),
  doctorId: text("doctor_id").notNull().references(() => doctors.userId, { onDelete: "cascade" }),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  grantId: uuid("grant_id").references(() => accessGrants.id, { onDelete: "set null" }), // consent it was written under
  visitAt: timestamp("visit_at", { withTimezone: true }).defaultNow().notNull(),
  notes: text("notes"),
  diagnosisText: text("diagnosis_text"), // written by the doctor, never by AI
  createdAt: createdAt(),
}, (t) => [index("medical_records_patient_idx").on(t.patientId, t.visitAt.desc())]);

export const prescriptions = pgTable("prescriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  recordId: uuid("record_id").notNull().references(() => medicalRecords.id, { onDelete: "cascade" }),
  advice: text("advice"),
  createdAt: createdAt(),
});

export const prescriptionItems = pgTable("prescription_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id, { onDelete: "cascade" }),
  medicineName: text("medicine_name").notNull(), // free text until the Phase 7 medicines catalogue
  dose: text("dose").notNull(),
  frequency: text("frequency").notNull(),
  days: integer("days").notNull(),
}, (t) => [check("prescription_items_days_ck", sql`${t.days} between 1 and 365`)]);

export const diagnosticReports = pgTable("diagnostic_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  patientId: text("patient_id").notNull().references(() => patients.userId, { onDelete: "cascade" }),
  orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }), // null = uploaded by the patient
  uploadedBy: text("uploaded_by").notNull(),
  title: text("title").notNull(),
  kind: text("kind").notNull(), // lab | imaging | prescription_scan | other
  fileKey: text("file_key").notNull().unique(), // never sent to browsers
  mime: text("mime").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  sha256: text("sha256").notNull(),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [
  index("diagnostic_reports_patient_idx").on(t.patientId, t.createdAt.desc()),
  check("diagnostic_reports_size_ck", sql`${t.sizeBytes} between 1 and 10485760`),
]);

export const reportSummaries = pgTable("report_summaries", {
  id: uuid("id").primaryKey().defaultRandom(),
  reportId: uuid("report_id").notNull().references(() => diagnosticReports.id, { onDelete: "cascade" }),
  lang: text("lang").notNull(), // bn | en
  summaryMd: text("summary_md").notNull(),
  flaggedValues: jsonb("flagged_values").$type<{ name: string; value: number; unit: string; low: number | null; high: number | null; flag: "low" | "high" | "normal" | "unknown" }[]>().notNull(),
  model: text("model").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("report_summaries_report_lang_uq").on(t.reportId, t.lang)]);
