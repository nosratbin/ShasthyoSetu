import "server-only";
import { and, desc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import {
  accessLogs, children, chwVisits, doseLogs, healthCards, healthLogs, medicationSchedules, organizations, patients, pregnancies, profiles, vaccinations,
} from "@/db/schema";
import { HttpError, type Role } from "@/lib/auth/guard";
import { isEmergency } from "./ai-guard";
import { normalizeHealthId } from "./consent-rules";
import {
  adherence, addDays, dhakaDate, doseLogError, doseStatus, EPI_CODES, lmpError, pregnancyInfo, slotsBetween, vaccineSchedule,
  type HealthKind, type Schedule,
} from "./tracker-rules";

// Personal tracking (docs/ARCHITECTURE.md §9, Phase 5). Only the patient reads it; a CHW can add a visit (and a reading)
// by Health ID but never browse. Doctors get no tracker data under the existing consent scopes.

type Actor = { id: string; roles: Role[] };
const ensurePatient = (patientId: string) => db.insert(patients).values({ userId: patientId }).onConflictDoNothing();
const asSchedule = (r: typeof medicationSchedules.$inferSelect): Schedule => ({ times: r.times, startDate: r.startDate, endDate: r.endDate, createdAt: r.createdAt, stoppedAt: r.stoppedAt });

// ── Medicines ──

export async function addMedication(patientId: string, m: { name: string; dose: string; times: string[]; startDate?: string; endDate?: string | null }, now = new Date()) {
  const startDate = m.startDate ?? dhakaDate(now);
  if (m.endDate && m.endDate < startDate) throw new HttpError(400, "The end date is before the start date");
  await ensurePatient(patientId);
  const [r] = await db.insert(medicationSchedules).values({ patientId, name: m.name, dose: m.dose, times: [...m.times].sort(), startDate, endDate: m.endDate ?? null })
    .returning({ id: medicationSchedules.id });
  return r;
}

async function ownSchedule(patientId: string, id: string) {
  const [s] = await db.select().from(medicationSchedules).where(and(eq(medicationSchedules.id, id), eq(medicationSchedules.patientId, patientId)));
  if (!s) throw new HttpError(404, "Medicine not found");
  return s;
}

/** Stopping keeps the schedule and its history (doses already taken still count); no dose after this moment is owed. */
export async function stopMedication(patientId: string, id: string, now = new Date()) {
  const s = await ownSchedule(patientId, id);
  if (s.stoppedAt) return { stopped: true };
  const today = dhakaDate(now);
  await db.update(medicationSchedules)
    .set({ stoppedAt: now, endDate: s.endDate && s.endDate < today ? s.endDate : today })
    .where(eq(medicationSchedules.id, id));
  return { stopped: true };
}

export async function logDose(patientId: string, scheduleId: string, scheduledAt: Date, status: "taken" | "skipped", now = new Date()) {
  const s = await ownSchedule(patientId, scheduleId);
  const err = doseLogError(asSchedule(s), scheduledAt, now);
  if (err) throw new HttpError(400, err);
  await db.insert(doseLogs).values({ scheduleId, scheduledAt, status })
    .onConflictDoUpdate({ target: [doseLogs.scheduleId, doseLogs.scheduledAt], set: { status, loggedAt: now } });
  return { scheduleId, scheduledAt, status };
}

/** Medicines, today's doses with their status, and adherence over the last 7 and 30 days. */
export async function medicineOverview(patientId: string, now = new Date()) {
  const today = dhakaDate(now);
  const schedules = await db.select().from(medicationSchedules)
    .where(and(eq(medicationSchedules.patientId, patientId), or(isNull(medicationSchedules.endDate), gte(medicationSchedules.endDate, addDays(today, -30)))))
    .orderBy(medicationSchedules.name);
  const from30 = new Date(now.getTime() - 30 * 86_400_000);
  const logs = schedules.length
    ? await db.select().from(doseLogs).where(and(inArray(doseLogs.scheduleId, schedules.map((s) => s.id)), gte(doseLogs.scheduledAt, from30)))
    : [];
  const items = schedules.map((s) => ({ row: s, schedule: asSchedule(s), logs: logs.filter((l) => l.scheduleId === s.id).map((l) => ({ scheduledAt: l.scheduledAt, status: l.status as "taken" | "skipped" })) }));
  const dayStart = new Date(`${today}T00:00:00+06:00`);
  const dayEnd = new Date(`${today}T23:59:59+06:00`);
  const todayDoses = items.flatMap(({ row, schedule, logs }) => slotsBetween(schedule, dayStart, dayEnd).map((at) => ({
    scheduleId: row.id, name: row.name, dose: row.dose, at,
    status: doseStatus(at, logs.find((l) => l.scheduledAt.getTime() === at.getTime())?.status, now),
  }))).sort((a, b) => a.at.getTime() - b.at.getTime());
  return {
    medicines: schedules.map((s) => ({ id: s.id, name: s.name, dose: s.dose, times: s.times, startDate: s.startDate, endDate: s.endDate, active: !s.stoppedAt && (!s.endDate || s.endDate >= today), isDemo: s.isDemo })),
    today: todayDoses,
    adherence7: adherence(items, new Date(now.getTime() - 7 * 86_400_000), now),
    adherence30: adherence(items, from30, now),
  };
}

// ── Health log ──

/** Saves a reading or note. `emergency` is true when the text matches an emergency phrase, so the app can show 999 / 16263. */
export async function addHealthLog(patientId: string, recordedBy: string, kind: HealthKind, value: Record<string, unknown>) {
  await ensurePatient(patientId);
  const [r] = await db.insert(healthLogs).values({ patientId, kind, value, recordedBy }).returning({ id: healthLogs.id, loggedAt: healthLogs.loggedAt });
  const text = [value.text, value.note].filter((t): t is string => typeof t === "string").join(" ");
  return { ...r, emergency: isEmergency(text) };
}

export async function myHealthLogs(patientId: string, days = 90, kind?: HealthKind) {
  const since = new Date(Date.now() - days * 86_400_000);
  return db.select({ id: healthLogs.id, kind: healthLogs.kind, value: healthLogs.value, loggedAt: healthLogs.loggedAt, byOther: healthLogs.recordedBy, isDemo: healthLogs.isDemo })
    .from(healthLogs)
    .where(and(eq(healthLogs.patientId, patientId), gte(healthLogs.loggedAt, since), kind ? eq(healthLogs.kind, kind) : undefined))
    .orderBy(desc(healthLogs.loggedAt)).limit(500)
    .then((rows) => rows.map((r) => ({ ...r, byOther: r.byOther !== patientId })));
}

// ── Pregnancy ──

export async function startPregnancy(patientId: string, lmp: string, now = new Date()) {
  const err = lmpError(lmp, dhakaDate(now));
  if (err) throw new HttpError(400, err);
  await ensurePatient(patientId);
  try {
    const [r] = await db.insert(pregnancies).values({ patientId, lmp }).returning({ id: pregnancies.id });
    return r;
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505" || (e as { code?: string }).code === "23505") throw new HttpError(409, "A pregnancy is already being tracked");
    throw e;
  }
}

export async function endPregnancy(patientId: string) {
  const r = await db.update(pregnancies).set({ status: "ended", endedAt: new Date() })
    .where(and(eq(pregnancies.patientId, patientId), eq(pregnancies.status, "active"))).returning({ id: pregnancies.id });
  if (!r.length) throw new HttpError(404, "No pregnancy is being tracked");
  return { ended: true };
}

export async function myPregnancy(patientId: string, now = new Date()) {
  const [p] = await db.select().from(pregnancies).where(and(eq(pregnancies.patientId, patientId), eq(pregnancies.status, "active")));
  return p ? { id: p.id, lmp: p.lmp, isDemo: p.isDemo, ...pregnancyInfo(p.lmp, dhakaDate(now)) } : null;
}

// ── Children and vaccines ──

export async function addChild(parentId: string, name: string, dob: string, now = new Date()) {
  const today = dhakaDate(now);
  if (dob > today) throw new HttpError(400, "The birth date cannot be in the future");
  if (dob < addDays(today, -18 * 365)) throw new HttpError(400, "Children's vaccines are tracked up to 18 years");
  await ensurePatient(parentId);
  const [r] = await db.insert(children).values({ parentId, name, dob }).returning({ id: children.id });
  return r;
}

async function ownChild(parentId: string, childId: string) {
  const [c] = await db.select().from(children).where(and(eq(children.id, childId), eq(children.parentId, parentId)));
  if (!c) throw new HttpError(404, "Child not found");
  return c;
}

export async function markVaccine(parentId: string, childId: string, code: string, givenOn: string, now = new Date()) {
  const c = await ownChild(parentId, childId);
  if (!EPI_CODES.includes(code)) throw new HttpError(400, "Unknown vaccine");
  if (givenOn < c.dob || givenOn > dhakaDate(now)) throw new HttpError(400, "The date must be between the birth date and today");
  await db.insert(vaccinations).values({ childId, code, givenOn })
    .onConflictDoUpdate({ target: [vaccinations.childId, vaccinations.code], set: { givenOn } });
  return { code, givenOn };
}

export async function unmarkVaccine(parentId: string, childId: string, code: string) {
  await ownChild(parentId, childId);
  await db.delete(vaccinations).where(and(eq(vaccinations.childId, childId), eq(vaccinations.code, code)));
  return { removed: true };
}

export async function myChildren(parentId: string, now = new Date()) {
  const kids = await db.select().from(children).where(eq(children.parentId, parentId)).orderBy(children.dob);
  const given = kids.length ? await db.select().from(vaccinations).where(inArray(vaccinations.childId, kids.map((k) => k.id))) : [];
  const today = dhakaDate(now);
  return kids.map((k) => ({
    id: k.id, name: k.name, dob: k.dob, isDemo: k.isDemo,
    vaccines: vaccineSchedule(k.dob, new Map(given.filter((g) => g.childId === k.id).map((g) => [g.code, g.givenOn])), today),
  }));
}

// ── Community health worker visits: add by Health ID, never browse ──

export async function recordVisit(actor: Actor, input: { healthId: string; notes: string; referredOrgId?: string | null; bp?: { systolic: number; diastolic: number } }, ip: string | null) {
  if (!actor.roles.includes("chw")) throw new HttpError(403, "Only community health workers can record visits");
  const healthId = normalizeHealthId(input.healthId);
  if (!healthId) throw new HttpError(400, "That is not a valid Health ID");
  const [card] = await db.select({ patientId: healthCards.patientId }).from(healthCards).where(eq(healthCards.healthId, healthId));
  if (!card) throw new HttpError(404, "No Health Card with that ID");
  if (card.patientId === actor.id) throw new HttpError(400, "You cannot record a visit to yourself");
  if (input.referredOrgId && !(await referralOrgs()).some((o) => o.id === input.referredOrgId)) throw new HttpError(400, "Choose a hospital from the list");
  return db.transaction(async (tx) => {
    const [v] = await tx.insert(chwVisits).values({ chwUserId: actor.id, patientId: card.patientId, notes: input.notes, referredOrgId: input.referredOrgId ?? null })
      .returning({ id: chwVisits.id, visitedAt: chwVisits.visitedAt });
    if (input.bp) await tx.insert(healthLogs).values({ patientId: card.patientId, kind: "bp", value: input.bp, recordedBy: actor.id });
    await tx.insert(accessLogs).values({ patientId: card.patientId, actorUserId: actor.id, action: "chw_visit", resource: "visit", ip });
    return { ...v, emergency: isEmergency(input.notes) };
  });
}

const visitFields = {
  id: chwVisits.id, visitedAt: chwVisits.visitedAt, notes: chwVisits.notes, referredTo: organizations.name,
};

/** Visits this CHW recorded (only what they wrote themselves). */
export async function myRecordedVisits(actor: Actor) {
  if (!actor.roles.includes("chw")) throw new HttpError(403, "Only community health workers can see visits");
  return db.select({ ...visitFields, patientName: profiles.fullName })
    .from(chwVisits)
    .innerJoin(profiles, eq(profiles.userId, chwVisits.patientId))
    .leftJoin(organizations, eq(organizations.id, chwVisits.referredOrgId))
    .where(eq(chwVisits.chwUserId, actor.id)).orderBy(desc(chwVisits.visitedAt)).limit(50);
}

/** Home visits to this patient. */
export async function myVisits(patientId: string) {
  return db.select({ ...visitFields, chwName: profiles.fullName })
    .from(chwVisits)
    .innerJoin(profiles, eq(profiles.userId, chwVisits.chwUserId))
    .leftJoin(organizations, eq(organizations.id, chwVisits.referredOrgId))
    .where(eq(chwVisits.patientId, patientId)).orderBy(desc(chwVisits.visitedAt)).limit(50);
}

/** Hospitals a CHW can refer to (public directory names). */
export async function referralOrgs() {
  return db.select({ id: organizations.id, name: organizations.name }).from(organizations)
    .where(inArray(organizations.type, ["gov_hospital", "private_hospital", "ngo_hospital", "charitable_hospital", "uhc", "community_clinic"]))
    .orderBy(organizations.name);
}
