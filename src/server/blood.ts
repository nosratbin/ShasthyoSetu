import "server-only";
import { and, asc, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bloodDonors, bloodInventory, bloodRequestResponses, bloodRequests, donationDrives, hospitals, orgMembers, organizations,
  profiles, userRoles,
} from "@/db/schema";
import { HttpError } from "@/lib/auth/guard";
import { canDonateFor, canSeeDonorContact, donorsFor, type BloodGroup, type DonorResponse } from "./network-rules";

// Blood network (Phase 7). Donor phones leave this file only through canSeeDonorContact, checked on every read.
// Donors see a request's group, units, urgency, hospital and needed-by time: never who the patient is.

const MAX_OPEN_REQUESTS = 3;
const MAX_NEEDED_BY_DAYS = 7;

const isUnique = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x.code === "23505" || x.cause?.code === "23505";
};

async function staffOrgIds(userId: string) {
  return (await db.select({ id: orgMembers.orgId }).from(orgMembers).where(eq(orgMembers.userId, userId))).map((r) => r.id);
}

async function assertMemberOf(userId: string, orgId: string, types: (typeof organizations.$inferSelect)["type"][]) {
  const [m] = await db.select({ type: organizations.type }).from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, userId), eq(orgMembers.orgId, orgId)));
  if (!m || !types.includes(m.type)) throw new HttpError(403, "You do not work at this organisation");
}

const HOSPITAL_TYPES = ["gov_hospital", "private_hospital", "ngo_hospital", "charitable_hospital"] as const;

// ── Donors ──

export type DonorInput = {
  bloodGroup: BloodGroup; area: string; lat: number; lng: number; phone: string;
  lastDonationAt: string | null; available: boolean; contactConsent: boolean;
};

/** Sign up or update as a donor. Location is rounded to ~1 km here, so an exact home is never stored. */
export async function saveDonor(userId: string, d: DonorInput) {
  const round = (n: number) => Math.round(n * 100) / 100;
  const row = {
    bloodGroup: d.bloodGroup, area: d.area, lat: round(d.lat), lng: round(d.lng),
    lastDonationAt: d.lastDonationAt, available: d.available, contactConsent: d.contactConsent,
  };
  try {
    await db.transaction(async (tx) => {
      await tx.update(profiles).set({ phone: d.phone }).where(eq(profiles.userId, userId));
      await tx.insert(bloodDonors).values({ userId, ...row }).onConflictDoUpdate({ target: bloodDonors.userId, set: row });
      await tx.insert(userRoles).values({ userId, role: "donor" }).onConflictDoNothing();
    });
  } catch (e) {
    if (isUnique(e)) throw new HttpError(409, "This phone number is already used by another account");
    throw e;
  }
}

export async function myDonor(userId: string) {
  const [d] = await db.select({
    bloodGroup: bloodDonors.bloodGroup, area: bloodDonors.area, lat: bloodDonors.lat, lng: bloodDonors.lng,
    lastDonationAt: bloodDonors.lastDonationAt, available: bloodDonors.available, contactConsent: bloodDonors.contactConsent,
    phone: profiles.phone,
  }).from(bloodDonors).innerJoin(profiles, eq(profiles.userId, bloodDonors.userId)).where(eq(bloodDonors.userId, userId));
  return d ?? null;
}

/** Patient groups that can receive this donor's red cells. */
const receivingGroups = (donor: BloodGroup) =>
  (bloodDonors.bloodGroup.enumValues as BloodGroup[]).filter((p) => donorsFor(p).includes(donor));

const requestColumns = {
  id: bloodRequests.id, bloodGroup: bloodRequests.bloodGroup, units: bloodRequests.units, urgency: bloodRequests.urgency,
  neededBy: bloodRequests.neededBy, status: bloodRequests.status, createdAt: bloodRequests.createdAt,
  hospital: organizations.name, hospitalAddress: organizations.address, hospitalLat: organizations.lat, hospitalLng: organizations.lng,
};

/** Open requests this donor's blood suits, with their own answer. Nothing about the patient. */
export async function requestsForDonor(userId: string) {
  const d = await myDonor(userId);
  if (!d) throw new HttpError(404, "Register as a donor first");
  const now = new Date();
  const groups = receivingGroups(d.bloodGroup);
  const rows = await db.select({ ...requestColumns, myResponse: bloodRequestResponses.response })
    .from(bloodRequests)
    .innerJoin(organizations, eq(organizations.id, bloodRequests.hospitalId))
    .leftJoin(bloodRequestResponses, and(eq(bloodRequestResponses.requestId, bloodRequests.id), eq(bloodRequestResponses.donorId, userId)))
    .where(and(eq(bloodRequests.status, "open"), gt(bloodRequests.neededBy, now), inArray(bloodRequests.bloodGroup, groups)))
    .orderBy(asc(bloodRequests.neededBy)).limit(50);
  return { donor: d, canDonateNow: canDonateFor(d, d.bloodGroup, now), requests: rows };
}

export async function respond(userId: string, requestId: string, response: DonorResponse) {
  const d = await myDonor(userId);
  if (!d) throw new HttpError(404, "Register as a donor first");
  const [r] = await db.select({ bloodGroup: bloodRequests.bloodGroup, status: bloodRequests.status, neededBy: bloodRequests.neededBy })
    .from(bloodRequests).where(eq(bloodRequests.id, requestId));
  if (!r || r.status !== "open" || r.neededBy.getTime() <= Date.now()) throw new HttpError(409, "This request is closed");
  if (response === "willing" && !canDonateFor(d, r.bloodGroup)) {
    throw new HttpError(409, "Your blood group, availability or last donation date does not fit this request");
  }
  await db.insert(bloodRequestResponses).values({ requestId, donorId: userId, response })
    .onConflictDoUpdate({ target: [bloodRequestResponses.requestId, bloodRequestResponses.donorId], set: { response, createdAt: new Date() } });
}

// ── Requests ──

export type RequestInput = {
  hospitalId: string; bloodGroup: BloodGroup; units: number; urgency: "normal" | "urgent" | "critical"; neededBy: Date;
  orgId?: string; // staff posting for their own hospital
};

export async function createBloodRequest(userId: string, x: RequestInput) {
  const now = Date.now();
  if (x.neededBy.getTime() <= now) throw new HttpError(400, "Needed-by time must be in the future");
  if (x.neededBy.getTime() > now + MAX_NEEDED_BY_DAYS * 86_400_000) throw new HttpError(400, `Needed-by must be within ${MAX_NEEDED_BY_DAYS} days`);
  const [h] = await db.select({ id: hospitals.orgId }).from(hospitals).where(eq(hospitals.orgId, x.hospitalId));
  if (!h) throw new HttpError(400, "Choose a hospital from the list");
  if (x.orgId) {
    if (x.orgId !== x.hospitalId) throw new HttpError(400, "Staff post for their own hospital");
    await assertMemberOf(userId, x.orgId, [...HOSPITAL_TYPES]);
  }
  return db.transaction(async (tx) => {
    // Serialise one requester's posts so the cap cannot be raced past.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"blood-req:" + userId}))`);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(bloodRequests)
      .where(and(eq(bloodRequests.requesterId, userId), eq(bloodRequests.status, "open"), gt(bloodRequests.neededBy, new Date())));
    if (n >= MAX_OPEN_REQUESTS) throw new HttpError(409, `You can have ${MAX_OPEN_REQUESTS} open requests at once. Close one first.`);
    const [r] = await tx.insert(bloodRequests).values({
      requesterId: userId, orgId: x.orgId ?? null, hospitalId: x.hospitalId, bloodGroup: x.bloodGroup,
      units: x.units, urgency: x.urgency, neededBy: x.neededBy,
    }).returning({ id: bloodRequests.id });
    return r;
  });
}

/** Requests I posted, or my hospitals posted, with how many donors said yes. */
export async function myBloodRequests(userId: string) {
  const orgs = await staffOrgIds(userId);
  return db.select({
    ...requestColumns, orgId: bloodRequests.orgId,
    willing: sql<number>`(select count(*)::int from blood_request_responses x where x.request_id = ${bloodRequests.id} and x.response = 'willing')`,
  }).from(bloodRequests)
    .innerJoin(organizations, eq(organizations.id, bloodRequests.hospitalId))
    .where(or(eq(bloodRequests.requesterId, userId), orgs.length ? inArray(bloodRequests.orgId, orgs) : undefined))
    .orderBy(desc(bloodRequests.createdAt)).limit(30);
}

async function loadOwned(userId: string, requestId: string) {
  const [r] = await db.select({
    requesterId: bloodRequests.requesterId, orgId: bloodRequests.orgId, status: bloodRequests.status, neededBy: bloodRequests.neededBy,
  }).from(bloodRequests).where(eq(bloodRequests.id, requestId));
  if (!r) throw new HttpError(404, "Request not found");
  const orgs = await staffOrgIds(userId);
  if (!(r.orgId ? orgs.includes(r.orgId) : r.requesterId === userId)) throw new HttpError(404, "Request not found");
  return { r, orgs };
}

/** Donors who said yes and agreed to be contacted, while the request is open. */
export async function requestContacts(userId: string, requestId: string) {
  const { r, orgs } = await loadOwned(userId, requestId);
  const rows = await db.select({
    donorId: bloodRequestResponses.donorId, response: bloodRequestResponses.response, contactConsent: bloodDonors.contactConsent,
    name: profiles.fullName, phone: profiles.phone, bloodGroup: bloodDonors.bloodGroup, area: bloodDonors.area,
  }).from(bloodRequestResponses)
    .innerJoin(bloodDonors, eq(bloodDonors.userId, bloodRequestResponses.donorId))
    .innerJoin(profiles, eq(profiles.userId, bloodDonors.userId))
    .where(eq(bloodRequestResponses.requestId, requestId));
  const now = new Date();
  return rows
    .filter((d) => canSeeDonorContact({ request: r, donor: d, viewer: { id: userId, staffOrgIds: orgs }, now }))
    .map(({ name, phone, bloodGroup, area }) => ({ name, phone, bloodGroup, area }));
}

export async function closeBloodRequest(userId: string, requestId: string, status: "fulfilled" | "cancelled") {
  const { r } = await loadOwned(userId, requestId);
  if (r.status !== "open") throw new HttpError(409, "This request is already closed");
  await db.update(bloodRequests).set({ status }).where(and(eq(bloodRequests.id, requestId), eq(bloodRequests.status, "open")));
}

// ── Blood banks and drives ──

/** Units per group at each bank, as last reported. */
export async function bloodAvailability() {
  const rows = await db.select({
    bankId: organizations.id, bank: organizations.name, address: organizations.address, phone: organizations.phone,
    bloodGroup: bloodInventory.bloodGroup, units: bloodInventory.units, updatedAt: bloodInventory.updatedAt,
  }).from(bloodInventory).innerJoin(organizations, eq(organizations.id, bloodInventory.bankId))
    .orderBy(asc(organizations.name));
  const banks = new Map<string, { id: string; name: string; address: string; phone: string | null; updatedAt: Date; units: Partial<Record<BloodGroup, number>> }>();
  for (const r of rows) {
    const b = banks.get(r.bankId) ?? { id: r.bankId, name: r.bank, address: r.address, phone: r.phone, updatedAt: r.updatedAt, units: {} };
    b.units[r.bloodGroup] = r.units;
    if (r.updatedAt < b.updatedAt) b.updatedAt = r.updatedAt; // the oldest figure decides how fresh the row is
    banks.set(r.bankId, b);
  }
  return [...banks.values()];
}

export async function myBanks(userId: string) {
  return db.select({ id: organizations.id, name: organizations.name }).from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, userId), eq(organizations.type, "blood_bank")));
}

export async function setBloodUnits(userId: string, bankId: string, bloodGroup: BloodGroup, units: number) {
  await assertMemberOf(userId, bankId, ["blood_bank"]);
  await db.insert(bloodInventory).values({ bankId, bloodGroup, units })
    .onConflictDoUpdate({ target: [bloodInventory.bankId, bloodInventory.bloodGroup], set: { units, updatedAt: new Date() } });
}

export async function listDrives() {
  return db.select({
    id: donationDrives.id, title: donationDrives.title, startsAt: donationDrives.startsAt, address: donationDrives.address,
    org: organizations.name, phone: organizations.phone,
  }).from(donationDrives).innerJoin(organizations, eq(organizations.id, donationDrives.orgId))
    .where(gt(donationDrives.startsAt, new Date())).orderBy(asc(donationDrives.startsAt)).limit(20);
}

/** Orgs this user may run a drive for: blood banks and hospitals they work at. */
export async function driveOrgs(userId: string) {
  return db.select({ id: organizations.id, name: organizations.name }).from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, userId), inArray(organizations.type, ["blood_bank", ...HOSPITAL_TYPES])));
}

export async function createDrive(userId: string, x: { orgId: string; title: string; startsAt: Date; address: string }) {
  if (x.startsAt.getTime() <= Date.now()) throw new HttpError(400, "Pick a date in the future");
  await assertMemberOf(userId, x.orgId, ["blood_bank", ...HOSPITAL_TYPES]);
  const [r] = await db.insert(donationDrives).values({ ...x, createdBy: userId }).returning({ id: donationDrives.id });
  return r;
}
