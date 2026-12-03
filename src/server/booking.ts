import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments, doctorAffiliations, doctors, doctorSessions, orgMembers, organizations, patients, payments, profiles,
} from "@/db/schema";
import { HttpError, type Role } from "@/lib/auth/guard";
import { bookingError, canCancel, newReceiptNo, nextPayStatus, nextSerial, sessionInputError, type Method } from "./booking-rules";

type Actor = { id: string; roles: Role[] };

// ── Public doctor directory ──

const bookedCount = sql<number>`(select count(*)::int from ${appointments} a where a.session_id = ${doctorSessions.id} and a.status = 'booked')`;

export async function listDoctors(f: { specialty?: string; orgId?: string } = {}) {
  const rows = await db.select({
    id: doctors.userId, name: profiles.fullName, specialty: doctors.specialty, qualifications: doctors.qualifications,
    feeBdt: doctors.feeBdt, verified: sql<boolean>`${doctors.verifiedAt} is not null`, isDemo: profiles.isDemo,
    orgId: organizations.id, orgName: organizations.name,
    nextSession: sql<Date | null>`(select min(s.starts_at) from ${doctorSessions} s where s.affiliation_id = ${doctorAffiliations.id} and s.starts_at > now())`.mapWith(
      (v) => (v ? new Date(v) : null)),
  })
    .from(doctors)
    .innerJoin(profiles, eq(profiles.userId, doctors.userId))
    .innerJoin(doctorAffiliations, eq(doctorAffiliations.doctorId, doctors.userId))
    .innerJoin(organizations, eq(organizations.id, doctorAffiliations.orgId))
    .where(and(
      f.specialty ? sql`lower(${doctors.specialty}) = lower(${f.specialty})` : undefined,
      f.orgId ? eq(organizations.id, f.orgId) : undefined,
    ))
    .orderBy(asc(profiles.fullName));
  // One card per doctor, listing every hospital they see patients at.
  const byDoctor = new Map<string, (typeof rows)[number] & { hospitals: { id: string; name: string }[] }>();
  for (const r of rows) {
    const d = byDoctor.get(r.id) ?? { ...r, hospitals: [] };
    d.hospitals.push({ id: r.orgId, name: r.orgName });
    if (r.nextSession && (!d.nextSession || r.nextSession < d.nextSession)) d.nextSession = r.nextSession;
    byDoctor.set(r.id, d);
  }
  return [...byDoctor.values()].map((d) => ({
    id: d.id, name: d.name, specialty: d.specialty, qualifications: d.qualifications, feeBdt: d.feeBdt, verified: d.verified,
    isDemo: d.isDemo, nextSession: d.nextSession, hospitals: d.hospitals,
  }));
}

export async function listSpecialties() {
  const rows = await db.selectDistinct({ s: doctors.specialty }).from(doctors).orderBy(asc(doctors.specialty));
  return rows.map((r) => r.s);
}

export async function doctorProfile(doctorId: string) {
  const [d] = await db.select({
    id: doctors.userId, name: profiles.fullName, specialty: doctors.specialty, qualifications: doctors.qualifications,
    bio: doctors.bio, feeBdt: doctors.feeBdt, bmdcRegNo: doctors.bmdcRegNo, verified: sql<boolean>`${doctors.verifiedAt} is not null`,
    isDemo: profiles.isDemo,
  }).from(doctors).innerJoin(profiles, eq(profiles.userId, doctors.userId)).where(eq(doctors.userId, doctorId));
  if (!d) return null;
  const sessions = await db.select({
    id: doctorSessions.id, startsAt: doctorSessions.startsAt, endsAt: doctorSessions.endsAt, capacity: doctorSessions.capacity,
    mode: doctorSessions.mode, booked: bookedCount, orgName: organizations.name, address: organizations.address,
  })
    .from(doctorSessions)
    .innerJoin(doctorAffiliations, eq(doctorAffiliations.id, doctorSessions.affiliationId))
    .innerJoin(organizations, eq(organizations.id, doctorAffiliations.orgId))
    .where(and(eq(doctorAffiliations.doctorId, doctorId), gt(doctorSessions.startsAt, new Date()),
      lt(doctorSessions.startsAt, new Date(Date.now() + 30 * 86400_000))))
    .orderBy(asc(doctorSessions.startsAt))
    .limit(30);
  return { ...d, sessions: sessions.map((s) => ({ ...s, seatsLeft: Math.max(0, s.capacity - s.booked) })) };
}

// ── Patient: book, list, cancel ──

/** Locks the session row so parallel bookings queue up: capacity and serial numbers stay correct. */
export async function book(patientId: string, sessionId: string, reason: string | null) {
  await db.insert(patients).values({ userId: patientId }).onConflictDoNothing();
  try {
    return await db.transaction(async (tx) => {
      const { rows: [s] } = await tx.execute<{ starts_at: string; ends_at: string; capacity: number }>(
        sql`select starts_at, ends_at, capacity from doctor_sessions where id = ${sessionId} for update`);
      if (!s) throw new HttpError(404, "Session not found");
      const [{ n, maxSerial }] = await tx.select({
        n: sql<number>`count(*) filter (where ${appointments.status} = 'booked')::int`,
        maxSerial: sql<number | null>`max(${appointments.serialNo})`,
      }).from(appointments).where(eq(appointments.sessionId, sessionId));
      const err = bookingError({ startsAt: new Date(s.starts_at), endsAt: new Date(s.ends_at), capacity: s.capacity }, n);
      if (err) throw new HttpError(409, err);
      const [a] = await tx.insert(appointments)
        .values({ sessionId, patientId, serialNo: nextSerial(maxSerial), reason })
        .returning({ id: appointments.id, serialNo: appointments.serialNo });
      return a;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string }; code?: string }).cause?.code === "23505" || (e as { code?: string }).code === "23505") {
      throw new HttpError(409, "You already have a booking in this session");
    }
    throw e;
  }
}

const apptSelect = {
  id: appointments.id, serialNo: appointments.serialNo, status: appointments.status, reason: appointments.reason,
  createdAt: appointments.createdAt, startsAt: doctorSessions.startsAt, endsAt: doctorSessions.endsAt, mode: doctorSessions.mode,
  doctorId: doctors.userId, doctorName: profiles.fullName, specialty: doctors.specialty, feeBdt: doctors.feeBdt,
  orgName: organizations.name, address: organizations.address, orgPhone: organizations.phone,
};

const apptQuery = () => db.select(apptSelect)
  .from(appointments)
  .innerJoin(doctorSessions, eq(doctorSessions.id, appointments.sessionId))
  .innerJoin(doctorAffiliations, eq(doctorAffiliations.id, doctorSessions.affiliationId))
  .innerJoin(doctors, eq(doctors.userId, doctorAffiliations.doctorId))
  .innerJoin(profiles, eq(profiles.userId, doctors.userId))
  .innerJoin(organizations, eq(organizations.id, doctorAffiliations.orgId));

const livePayment = (appointmentId: string) => db.select().from(payments)
  .where(eq(payments.appointmentId, appointmentId)).orderBy(desc(payments.createdAt)).limit(1);

export async function myAppointments(patientId: string) {
  const rows = await apptQuery().where(eq(appointments.patientId, patientId)).orderBy(desc(doctorSessions.startsAt)).limit(50);
  const pays = rows.length
    ? await db.select({ appointmentId: payments.appointmentId, status: payments.status, createdAt: payments.createdAt })
      .from(payments).where(inArray(payments.appointmentId, rows.map((r) => r.id))).orderBy(desc(payments.createdAt))
    : [];
  return rows.map((r) => ({ ...r, paymentStatus: pays.find((p) => p.appointmentId === r.id)?.status ?? null }));
}

export async function myAppointment(patientId: string, id: string) {
  const [a] = await apptQuery().where(and(eq(appointments.id, id), eq(appointments.patientId, patientId)));
  if (!a) throw new HttpError(404, "Booking not found");
  const [payment] = await livePayment(id);
  return { ...a, payment: payment ?? null };
}

/** Cancels before the session starts. A paid fee is refunded (simulated); a pending one is closed as failed. */
export async function cancel(patientId: string, id: string) {
  const a = await myAppointment(patientId, id);
  if (!canCancel(a.status, a.startsAt)) throw new HttpError(409, "This booking can no longer be cancelled");
  await db.transaction(async (tx) => {
    const [c] = await tx.update(appointments).set({ status: "cancelled", cancelledAt: new Date() })
      .where(and(eq(appointments.id, id), eq(appointments.status, "booked"))).returning({ id: appointments.id });
    if (!c) throw new HttpError(409, "This booking was already changed");
    if (a.payment?.status === "paid") {
      await tx.update(payments).set({ status: nextPayStatus("paid", "refund")!, refundedAt: new Date() })
        .where(and(eq(payments.id, a.payment.id), eq(payments.status, "paid")));
    } else if (a.payment?.status === "pending") {
      await tx.update(payments).set({ status: nextPayStatus("pending", "fail")! })
        .where(and(eq(payments.id, a.payment.id), eq(payments.status, "pending")));
    }
  });
  return { status: "cancelled", refunded: a.payment?.status === "paid" };
}

// ── Payments (mock gateway) ──

export async function startPayment(patientId: string, appointmentId: string, method: Method) {
  const a = await myAppointment(patientId, appointmentId);
  if (a.status !== "booked") throw new HttpError(409, "Only active bookings can be paid");
  if (a.payment && (a.payment.status === "paid" || a.payment.status === "pending")) {
    if (a.payment.status === "paid") throw new HttpError(409, "Already paid");
    if (a.payment.method === method) return a.payment; // resume the same checkout
    await db.update(payments).set({ status: "failed" }).where(and(eq(payments.id, a.payment.id), eq(payments.status, "pending")));
  }
  const [p] = await db.insert(payments).values({
    appointmentId, amountBdt: String(a.feeBdt), method, provider: "mock",
    providerRef: `MOCK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
  }).returning();
  return p;
}

export async function myPayment(patientId: string, paymentId: string) {
  const [p] = await db.select({ payment: payments, doctorName: profiles.fullName, orgName: organizations.name, patientId: appointments.patientId })
    .from(payments)
    .innerJoin(appointments, eq(appointments.id, payments.appointmentId))
    .innerJoin(doctorSessions, eq(doctorSessions.id, appointments.sessionId))
    .innerJoin(doctorAffiliations, eq(doctorAffiliations.id, doctorSessions.affiliationId))
    .innerJoin(profiles, eq(profiles.userId, doctorAffiliations.doctorId))
    .innerJoin(organizations, eq(organizations.id, doctorAffiliations.orgId))
    .where(eq(payments.id, paymentId));
  if (!p || p.patientId !== patientId) throw new HttpError(404, "Payment not found");
  return { ...p.payment, doctorName: p.doctorName, orgName: p.orgName };
}

/** Simulated gateway callback. Only a pending online payment moves; the WHERE makes double-submits harmless. */
export async function confirmPayment(patientId: string, paymentId: string, outcome: "success" | "fail") {
  const p = await myPayment(patientId, paymentId);
  if (p.method === "cash") throw new HttpError(409, "Cash is paid at the hospital counter");
  const to = nextPayStatus(p.status, outcome === "success" ? "succeed" : "fail");
  if (!to) throw new HttpError(409, `Payment is already ${p.status}`);
  const [u] = await db.update(payments)
    .set(to === "paid" ? { status: to, paidAt: new Date(), receiptNo: newReceiptNo() } : { status: to })
    .where(and(eq(payments.id, paymentId), eq(payments.status, "pending")))
    .returning();
  if (!u) throw new HttpError(409, "Payment was already completed");
  return u;
}

// ── Doctor: sessions ──

export async function myAffiliations(doctorId: string) {
  return db.select({ id: doctorAffiliations.id, orgName: organizations.name })
    .from(doctorAffiliations).innerJoin(organizations, eq(organizations.id, doctorAffiliations.orgId))
    .where(eq(doctorAffiliations.doctorId, doctorId));
}

export async function mySessions(doctorId: string) {
  return db.select({
    id: doctorSessions.id, startsAt: doctorSessions.startsAt, endsAt: doctorSessions.endsAt, capacity: doctorSessions.capacity,
    mode: doctorSessions.mode, booked: bookedCount, orgName: organizations.name,
  })
    .from(doctorSessions)
    .innerJoin(doctorAffiliations, eq(doctorAffiliations.id, doctorSessions.affiliationId))
    .innerJoin(organizations, eq(organizations.id, doctorAffiliations.orgId))
    .where(and(eq(doctorAffiliations.doctorId, doctorId), gte(doctorSessions.endsAt, new Date())))
    .orderBy(asc(doctorSessions.startsAt))
    .limit(30);
}

export async function createSession(actor: Actor, input: { affiliationId: string; startsAt: Date; endsAt: Date; capacity: number; mode: "in_person" | "tele" }) {
  if (!actor.roles.includes("doctor")) throw new HttpError(403, "Only doctors can add sessions");
  const mine = await myAffiliations(actor.id);
  if (!mine.some((a) => a.id === input.affiliationId)) throw new HttpError(403, "You are not linked to this hospital");
  const err = sessionInputError(input.startsAt, input.endsAt, input.capacity);
  if (err) throw new HttpError(400, err);
  const [s] = await db.insert(doctorSessions).values(input).returning({ id: doctorSessions.id });
  return s;
}

// ── Hospital staff: today's queue ──

export async function todaysQueue(actor: Actor, orgId: string) {
  const [m] = await db.select({ orgId: orgMembers.orgId }).from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, actor.id)));
  if (!m) throw new HttpError(403, "You are not staff at this hospital");
  const dhakaToday = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
  const from = new Date(`${dhakaToday}T00:00:00+06:00`);
  const to = new Date(from.getTime() + 86400_000);
  const rows = await db.select({
    id: appointments.id, serialNo: appointments.serialNo, startsAt: doctorSessions.startsAt, endsAt: doctorSessions.endsAt,
    doctorName: sql<string>`(select full_name from profiles where user_id = ${doctorAffiliations.doctorId})`,
    patientName: profiles.fullName,
    paymentStatus: sql<string | null>`(select status from payments p where p.appointment_id = ${appointments.id} order by p.created_at desc limit 1)`,
    paymentMethod: sql<string | null>`(select method from payments p where p.appointment_id = ${appointments.id} order by p.created_at desc limit 1)`,
  })
    .from(appointments)
    .innerJoin(doctorSessions, eq(doctorSessions.id, appointments.sessionId))
    .innerJoin(doctorAffiliations, eq(doctorAffiliations.id, doctorSessions.affiliationId))
    .innerJoin(profiles, eq(profiles.userId, appointments.patientId))
    .where(and(eq(doctorAffiliations.orgId, orgId), eq(appointments.status, "booked"),
      gte(doctorSessions.startsAt, from), lt(doctorSessions.startsAt, to)))
    .orderBy(asc(doctorSessions.startsAt), asc(appointments.serialNo));
  return rows;
}
