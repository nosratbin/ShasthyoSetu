import "server-only";
import { and, desc, eq, gt, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  accessGrants, accessLogs, accessRequests, healthCards, notifications, orgMembers, organizations, patients, profiles, userRoles,
} from "@/db/schema";
import { HttpError, type Role } from "@/lib/auth/guard";
import {
  ageFrom, checkOtp, clampDuration, hashOtp, isGrantActive, MAX_OTP_ATTEMPTS, newEmergencyToken, newHealthId, newOtp,
  normalizeHealthId, REQUEST_TTL_MINUTES, type Scope,
} from "./consent-rules";

// Consent service (docs/ARCHITECTURE.md §3). Routes and pages call these; every patient-data read goes through readSummary().

type Actor = { id: string; roles: Role[] };
const STAFF_ROLES: Role[] = ["hospital_staff", "hospital_admin", "doctor"];
const pepper = () => {
  const p = process.env.OTP_PEPPER;
  if (!p || p.length < 32) throw new Error("OTP_PEPPER missing in .env.local");
  return p;
};

// ── Patient: card ──

/** Returns the patient's card, creating the patients row and card on first use. */
export async function ensureCard(userId: string) {
  const [existing] = await db.select().from(healthCards).where(eq(healthCards.patientId, userId));
  if (existing) return existing;
  await db.insert(patients).values({ userId }).onConflictDoNothing();
  for (let attempt = 0; attempt < 5; attempt++) {
    const [card] = await db.insert(healthCards)
      .values({ patientId: userId, healthId: newHealthId(), emergencyToken: newEmergencyToken() })
      .onConflictDoNothing()
      .returning();
    if (card) return card;
    const [raced] = await db.select().from(healthCards).where(eq(healthCards.patientId, userId));
    if (raced) return raced; // created by a parallel request
  }
  throw new Error("Could not allocate a Health ID");
}

export type CardUpdate = {
  bloodGroup?: (typeof patients.$inferSelect)["bloodGroup"];
  dob?: string | null;
  allergies?: string[]; chronicConditions?: string[]; currentMedicines?: string[];
  emergencyContactName?: string | null; emergencyContactPhone?: string | null;
};

export async function updateCard(userId: string, u: CardUpdate) {
  const card = await ensureCard(userId);
  const { bloodGroup, dob, ...cardFields } = u;
  await db.transaction(async (tx) => {
    if (bloodGroup !== undefined || dob !== undefined) {
      await tx.update(patients).set({ ...(bloodGroup !== undefined && { bloodGroup }), ...(dob !== undefined && { dob }) })
        .where(eq(patients.userId, userId));
    }
    if (Object.keys(cardFields).length) await tx.update(healthCards).set(cardFields).where(eq(healthCards.id, card.id));
  });
  return getMyCard(userId);
}

export async function rotateEmergencyToken(userId: string) {
  const card = await ensureCard(userId);
  const [r] = await db.update(healthCards).set({ emergencyToken: newEmergencyToken() }).where(eq(healthCards.id, card.id))
    .returning({ emergencyToken: healthCards.emergencyToken });
  return r.emergencyToken;
}

export async function getMyCard(userId: string) {
  const card = await ensureCard(userId);
  const [p] = await db.select({ fullName: profiles.fullName, dob: patients.dob, bloodGroup: patients.bloodGroup, sex: patients.sex })
    .from(patients).innerJoin(profiles, eq(profiles.userId, patients.userId)).where(eq(patients.userId, userId));
  return { ...card, ...p, age: ageFrom(p?.dob ?? null) };
}

// ── Patient: requests, grants, log ──

export async function myPendingRequests(userId: string) {
  const card = await ensureCard(userId);
  await expireStale(card.id);
  return db.select({
    id: accessRequests.id, scopes: accessRequests.scopes, durationHours: accessRequests.durationHours,
    expiresAt: accessRequests.expiresAt, createdAt: accessRequests.createdAt, orgName: organizations.name, doctorName: profiles.fullName,
  })
    .from(accessRequests)
    .innerJoin(organizations, eq(organizations.id, accessRequests.orgId))
    .innerJoin(profiles, eq(profiles.userId, accessRequests.forDoctorId))
    .where(and(eq(accessRequests.cardId, card.id), eq(accessRequests.status, "pending")))
    .orderBy(desc(accessRequests.createdAt));
}

const expireStale = (cardId: string) =>
  db.update(accessRequests).set({ status: "expired" })
    .where(and(eq(accessRequests.cardId, cardId), eq(accessRequests.status, "pending"), lte(accessRequests.expiresAt, new Date())));

/** Patient approves in the app. */
export async function approveAsPatient(userId: string, requestId: string) {
  const card = await ensureCard(userId);
  return issueGrant(requestId, card.id);
}

export async function denyAsPatient(userId: string, requestId: string) {
  const card = await ensureCard(userId);
  const [r] = await db.update(accessRequests).set({ status: "denied" })
    .where(and(eq(accessRequests.id, requestId), eq(accessRequests.cardId, card.id), eq(accessRequests.status, "pending")))
    .returning({ id: accessRequests.id });
  if (!r) throw new HttpError(409, "This request is no longer pending");
}

/** Atomic: only one pending, unexpired request can become one grant. */
async function issueGrant(requestId: string, cardId?: string) {
  return db.transaction(async (tx) => {
    const [r] = await tx.update(accessRequests).set({ status: "approved" })
      .where(and(
        eq(accessRequests.id, requestId), eq(accessRequests.status, "pending"), gt(accessRequests.expiresAt, new Date()),
        cardId ? eq(accessRequests.cardId, cardId) : undefined,
      ))
      .returning();
    if (!r) throw new HttpError(409, "This request is no longer pending or has expired");
    const [card] = await tx.select({ patientId: healthCards.patientId }).from(healthCards).where(eq(healthCards.id, r.cardId));
    const startsAt = new Date();
    const [g] = await tx.insert(accessGrants).values({
      requestId: r.id, patientId: card.patientId, granteeUserId: r.forDoctorId, orgId: r.orgId, scopes: r.scopes,
      startsAt, endsAt: new Date(startsAt.getTime() + r.durationHours * 3600_000),
    }).returning({ id: accessGrants.id, endsAt: accessGrants.endsAt });
    return g;
  });
}

export async function myGrants(userId: string) {
  return db.select({
    id: accessGrants.id, scopes: accessGrants.scopes, startsAt: accessGrants.startsAt, endsAt: accessGrants.endsAt,
    revokedAt: accessGrants.revokedAt, orgName: organizations.name, doctorName: profiles.fullName,
  })
    .from(accessGrants)
    .innerJoin(organizations, eq(organizations.id, accessGrants.orgId))
    .innerJoin(profiles, eq(profiles.userId, accessGrants.granteeUserId))
    .where(eq(accessGrants.patientId, userId))
    .orderBy(desc(accessGrants.startsAt))
    .limit(50);
}

export async function revokeGrant(userId: string, grantId: string) {
  const [g] = await db.update(accessGrants).set({ revokedAt: new Date() })
    .where(and(eq(accessGrants.id, grantId), eq(accessGrants.patientId, userId), isNull(accessGrants.revokedAt)))
    .returning({ id: accessGrants.id });
  if (!g) throw new HttpError(404, "No active grant with that id");
}

export async function myAccessLog(userId: string) {
  return db.select({
    id: accessLogs.id, action: accessLogs.action, resource: accessLogs.resource, at: accessLogs.at, actorName: profiles.fullName,
  })
    .from(accessLogs)
    .leftJoin(profiles, eq(profiles.userId, accessLogs.actorUserId))
    .where(eq(accessLogs.patientId, userId))
    .orderBy(desc(accessLogs.at))
    .limit(50);
}

export async function myNotifications(userId: string) {
  return db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(20);
}

// ── Staff: check-in ──

/** Hospitals the actor works at (any member role). */
export async function myOrgs(actor: Actor) {
  if (!actor.roles.some((r) => STAFF_ROLES.includes(r))) throw new HttpError(403, "Only hospital staff and doctors can check patients in");
  return db.select({ id: organizations.id, name: organizations.name })
    .from(orgMembers).innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, actor.id), inArray(organizations.type, ["gov_hospital", "private_hospital", "ngo_hospital", "charitable_hospital", "uhc", "community_clinic"])));
}

async function assertMember(actor: Actor, orgId: string) {
  const orgs = await myOrgs(actor);
  if (!orgs.some((o) => o.id === orgId)) throw new HttpError(403, "You are not staff at this hospital");
}

/** Doctors who are members of the hospital. */
export async function doctorsAt(actor: Actor, orgId: string) {
  await assertMember(actor, orgId);
  return db.select({ id: profiles.userId, name: profiles.fullName })
    .from(orgMembers)
    .innerJoin(profiles, eq(profiles.userId, orgMembers.userId))
    .innerJoin(userRoles, and(eq(userRoles.userId, orgMembers.userId), eq(userRoles.role, "doctor")))
    .where(eq(orgMembers.orgId, orgId));
}

/** What a receptionist sees after scanning: name, Health ID and age. No medical data. */
export async function lookupCard(actor: Actor, orgId: string, rawHealthId: string, ip: string | null) {
  await assertMember(actor, orgId);
  const healthId = normalizeHealthId(rawHealthId);
  if (!healthId) throw new HttpError(400, "That is not a valid Health ID");
  const [c] = await db.select({ cardId: healthCards.id, patientId: healthCards.patientId, healthId: healthCards.healthId, name: profiles.fullName, dob: patients.dob })
    .from(healthCards)
    .innerJoin(patients, eq(patients.userId, healthCards.patientId))
    .innerJoin(profiles, eq(profiles.userId, healthCards.patientId))
    .where(eq(healthCards.healthId, healthId));
  if (!c) throw new HttpError(404, "No Health Card with that ID");
  await db.insert(accessLogs).values({ patientId: c.patientId, actorUserId: actor.id, action: "checkin_lookup", resource: "identity", ip });
  return { cardId: c.cardId, healthId: c.healthId, name: c.name, age: ageFrom(c.dob) };
}

export async function createRequest(actor: Actor, input: { orgId: string; cardId: string; doctorId: string; scopes: Scope[]; durationHours?: number }) {
  await assertMember(actor, input.orgId);
  const doctors = await doctorsAt(actor, input.orgId);
  const doctor = doctors.find((d) => d.id === input.doctorId);
  if (!doctor) throw new HttpError(400, "That doctor does not work at this hospital");
  const [card] = await db.select({ patientId: healthCards.patientId }).from(healthCards).where(eq(healthCards.id, input.cardId));
  if (!card) throw new HttpError(404, "No Health Card with that ID");
  const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, input.orgId));

  const otp = newOtp();
  const id = crypto.randomUUID();
  const durationHours = clampDuration(input.durationHours);
  await db.transaction(async (tx) => {
    await tx.insert(accessRequests).values({
      id, cardId: input.cardId, requestedBy: actor.id, forDoctorId: doctor.id, orgId: input.orgId, scopes: [...new Set(input.scopes)],
      durationHours, otpHash: hashOtp(otp, id, pepper()), expiresAt: new Date(Date.now() + REQUEST_TTL_MINUTES * 60_000),
    });
    // shortcut: no SMS provider yet, so the code goes to the patient's in-app inbox; swap for a real SMS gateway before launch.
    await tx.insert(notifications).values({
      userId: card.patientId, kind: "sms_simulated", title: "Access code (simulated SMS)",
      body: `${org.name} asks to let ${doctor.name} see your health summary for ${durationHours} h. Your code is ${otp}. Share it only if you agree. Valid ${REQUEST_TTL_MINUTES} minutes.`,
      data: { requestId: id },
    });
  });
  return { requestId: id, expiresAt: new Date(Date.now() + REQUEST_TTL_MINUTES * 60_000), doctorName: doctor.name, durationHours };
}

/** Receptionist enters the code the patient read out. Each try is claimed atomically, so parallel guesses still count against the cap. */
export async function approveWithOtp(actor: Actor, requestId: string, otp: string) {
  const [r] = await db.select({ orgId: accessRequests.orgId, status: accessRequests.status }).from(accessRequests).where(eq(accessRequests.id, requestId));
  if (!r) throw new HttpError(404, "Request not found");
  await assertMember(actor, r.orgId);
  if (r.status !== "pending") throw new HttpError(409, `This request is ${r.status}`);

  const [claimed] = await db.update(accessRequests).set({ otpAttempts: sql`${accessRequests.otpAttempts} + 1` })
    .where(and(
      eq(accessRequests.id, requestId), eq(accessRequests.status, "pending"),
      sql`${accessRequests.otpAttempts} < ${MAX_OTP_ATTEMPTS}`, gt(accessRequests.expiresAt, new Date()),
    ))
    .returning();
  if (!claimed) {
    await db.update(accessRequests).set({ status: "expired" })
      .where(and(eq(accessRequests.id, requestId), eq(accessRequests.status, "pending"), lte(accessRequests.expiresAt, new Date())));
    throw new HttpError(403, "The code has expired or too many wrong codes were entered. Start a new request.");
  }
  // The attempt is already counted, so check against the pre-increment value.
  const check = checkOtp(otp, { ...claimed, otpAttempts: claimed.otpAttempts - 1 }, pepper());
  if (check.ok) return issueGrant(requestId);
  if (claimed.otpAttempts >= MAX_OTP_ATTEMPTS) {
    await db.update(accessRequests).set({ status: "denied" }).where(and(eq(accessRequests.id, requestId), eq(accessRequests.status, "pending")));
    throw new HttpError(403, "Too many wrong codes. Ask the patient to approve in the app, or start a new request.");
  }
  throw new HttpError(403, `Wrong code. ${MAX_OTP_ATTEMPTS - claimed.otpAttempts} tries left.`);
}

export async function requestStatus(actor: Actor, requestId: string) {
  const [r] = await db.select({ status: accessRequests.status, orgId: accessRequests.orgId, expiresAt: accessRequests.expiresAt })
    .from(accessRequests).where(eq(accessRequests.id, requestId));
  if (!r) throw new HttpError(404, "Request not found");
  await assertMember(actor, r.orgId);
  const status = r.status === "pending" && r.expiresAt <= new Date() ? "expired" : r.status;
  return { status, expiresAt: r.expiresAt };
}

// ── Doctor: reading through a grant ──

export async function myPatients(doctorId: string) {
  const now = new Date();
  return db.select({
    grantId: accessGrants.id, patientName: profiles.fullName, healthId: healthCards.healthId, orgName: organizations.name,
    scopes: accessGrants.scopes, endsAt: accessGrants.endsAt,
  })
    .from(accessGrants)
    .innerJoin(profiles, eq(profiles.userId, accessGrants.patientId))
    .innerJoin(healthCards, eq(healthCards.patientId, accessGrants.patientId))
    .innerJoin(organizations, eq(organizations.id, accessGrants.orgId))
    .where(and(eq(accessGrants.granteeUserId, doctorId), isNull(accessGrants.revokedAt), lte(accessGrants.startsAt, now), gt(accessGrants.endsAt, now)))
    .orderBy(desc(accessGrants.startsAt));
}

/** The one gate for reading patient data: checks the grant, then writes the access log. */
/**
 * The single gate for every patient-data access through consent: checks the grant for this actor and scope,
 * then writes the access log. Callers read data only for the returned grant's patient.
 */
export async function openGrant(actor: Actor, grantId: string, scope: Scope, action: string, resource: string, ip: string | null) {
  const [g] = await db.select().from(accessGrants).where(eq(accessGrants.id, grantId));
  if (!g || !isGrantActive(g, actor.id, scope)) throw new HttpError(403, "No active access to this patient. Ask for consent again.");
  await db.insert(accessLogs).values({ patientId: g.patientId, actorUserId: actor.id, grantId: g.id, action, resource, ip });
  return g;
}

export async function readSummary(actor: Actor, grantId: string, ip: string | null) {
  const g = await openGrant(actor, grantId, "summary", "read", "summary", ip);
  const [s] = await db.select({
    name: profiles.fullName, healthId: healthCards.healthId, dob: patients.dob, sex: patients.sex, bloodGroup: patients.bloodGroup,
    allergies: healthCards.allergies, chronicConditions: healthCards.chronicConditions, currentMedicines: healthCards.currentMedicines,
  })
    .from(healthCards)
    .innerJoin(patients, eq(patients.userId, healthCards.patientId))
    .innerJoin(profiles, eq(profiles.userId, healthCards.patientId))
    .where(eq(healthCards.patientId, g.patientId));
  const { dob, ...rest } = s;
  return { ...rest, age: ageFrom(dob), accessEndsAt: g.endsAt, scopes: g.scopes };
}

// ── Public emergency page ──

const EMERGENCY_LIMIT_PER_MINUTE = 10;

export async function emergencyView(token: string, ip: string | null) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(token)) return null;
  if (ip) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(accessLogs)
      .where(and(eq(accessLogs.ip, ip), eq(accessLogs.action, "emergency_view"), gte(accessLogs.at, new Date(Date.now() - 60_000))));
    if (n >= EMERGENCY_LIMIT_PER_MINUTE) throw new HttpError(429, "Too many requests. Wait a minute and try again.");
  }
  const [c] = await db.select({
    patientId: healthCards.patientId, name: profiles.fullName, bloodGroup: patients.bloodGroup, allergies: healthCards.allergies,
    chronicConditions: healthCards.chronicConditions, currentMedicines: healthCards.currentMedicines,
    emergencyContactName: healthCards.emergencyContactName, emergencyContactPhone: healthCards.emergencyContactPhone,
  })
    .from(healthCards)
    .innerJoin(patients, eq(patients.userId, healthCards.patientId))
    .innerJoin(profiles, eq(profiles.userId, healthCards.patientId))
    .where(eq(healthCards.emergencyToken, token));
  if (!c) return null;
  await db.insert(accessLogs).values({ patientId: c.patientId, action: "emergency_view", resource: "emergency", ip });
  return {
    name: c.name, bloodGroup: c.bloodGroup, allergies: c.allergies, chronicConditions: c.chronicConditions,
    currentMedicines: c.currentMedicines, emergencyContactName: c.emergencyContactName, emergencyContactPhone: c.emergencyContactPhone,
  };
}

/** First address in x-forwarded-for (set by Vercel / the proxy), else null. */
export const clientIp = (h: Headers) => h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
