import "server-only";
import { and, asc, eq, gt, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { medicineInventory, medicineReservations, medicines, orgMembers, organizations, patients, pharmacies } from "@/db/schema";
import { HttpError } from "@/lib/auth/guard";
import { distanceKm, isOpenNow, type LatLng } from "./ranking";
import { HOLD_HOURS, reserveError, stockEditError } from "./network-rules";
import { DEFAULT_CENTER } from "./directory";

// Medicine stock and holds (Phase 7). on_hand is the pharmacy's own count; a hold only counts while it is held and unexpired
// (network-rules.ts), so expiry needs no job. Stock is always shown as "reported", never live.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const liveHold = (now: Date) => and(eq(medicineReservations.status, "held"), gt(medicineReservations.expiresAt, now));

/** Units held per inventory row, for many rows at once. */
async function heldByInventory(ids: string[], now: Date, q: Pick<typeof db, "select"> = db) {
  if (!ids.length) return new Map<string, number>();
  const rows = await q
    .select({ id: medicineReservations.inventoryId, n: sql<number>`sum(${medicineReservations.qty})::int` })
    .from(medicineReservations)
    .where(and(inArray(medicineReservations.inventoryId, ids), liveHold(now)))
    .groupBy(medicineReservations.inventoryId);
  return new Map(rows.map((r) => [r.id, r.n]));
}

/** Public search: pharmacies stocking a generic, nearest first. */
export async function searchMedicine(q: string, from: LatLng = DEFAULT_CENTER) {
  const term = q.trim().slice(0, 60);
  if (term.length < 2) return [];
  const rows = await db
    .select({
      inventoryId: medicineInventory.id, onHand: medicineInventory.onHand, priceBdt: medicineInventory.priceBdt,
      updatedAt: medicineInventory.updatedAt, medicineId: medicines.id, genericName: medicines.genericName,
      strength: medicines.strength, form: medicines.form, pharmacyId: organizations.id, pharmacy: organizations.name,
      address: organizations.address, phone: organizations.phone, lat: organizations.lat, lng: organizations.lng,
      is24h: pharmacies.is24h, openHours: pharmacies.openHours,
    })
    .from(medicineInventory)
    .innerJoin(medicines, eq(medicines.id, medicineInventory.medicineId))
    .innerJoin(organizations, eq(organizations.id, medicineInventory.pharmacyId))
    .innerJoin(pharmacies, eq(pharmacies.orgId, organizations.id))
    .where(ilike(medicines.genericName, `%${term.replace(/[%_\\]/g, "\\$&")}%`))
    .limit(300);
  const now = new Date();
  const held = await heldByInventory(rows.map((r) => r.inventoryId), now);
  return rows
    .map(({ openHours, is24h, onHand, ...r }) => ({
      ...r,
      available: Math.max(0, onHand - (held.get(r.inventoryId) ?? 0)),
      openNow: isOpenNow(openHours, is24h, now),
      distanceKm: Math.round(distanceKm(from, r) * 100) / 100,
    }))
    .sort((a, b) => Number(b.available > 0) - Number(a.available > 0) || a.distanceKm - b.distanceKm)
    .slice(0, 60);
}

export type MedicineHit = Awaited<ReturnType<typeof searchMedicine>>[number];

/** Places a 2-hour hold. The inventory row is locked so two people cannot both take the last units. */
export async function reserve(patientId: string, inventoryId: string, qty: number) {
  await db.insert(patients).values({ userId: patientId }).onConflictDoNothing();
  return db.transaction(async (tx) => {
    // One patient's holds are serialised, so the max-active-holds check cannot be raced on different items.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"hold:" + patientId}))`);
    const { rows } = await tx.execute<{ on_hand: number; pharmacy_id: string }>(
      sql`select on_hand, pharmacy_id from medicine_inventory where id = ${inventoryId} for update`);
    const inv = rows[0];
    if (!inv) throw new HttpError(404, "Medicine not found at this pharmacy");
    const [shop] = await tx.select({ is24h: pharmacies.is24h, openHours: pharmacies.openHours })
      .from(pharmacies).where(eq(pharmacies.orgId, inv.pharmacy_id));
    const now = new Date();
    const held = (await heldByInventory([inventoryId], now, tx)).get(inventoryId) ?? 0;
    const mine = await tx.select({ inventoryId: medicineReservations.inventoryId }).from(medicineReservations)
      .where(and(eq(medicineReservations.patientId, patientId), liveHold(now)));
    const err = reserveError({
      qty, available: inv.on_hand - held, open: !!shop && isOpenNow(shop.openHours, shop.is24h, now),
      holdsOnItem: mine.filter((m) => m.inventoryId === inventoryId).length, activeHolds: mine.length,
    });
    if (err) throw new HttpError(409, err);
    const [r] = await tx.insert(medicineReservations).values({
      inventoryId, patientId, qty, expiresAt: new Date(now.getTime() + HOLD_HOURS * 3_600_000),
    }).returning({ id: medicineReservations.id, expiresAt: medicineReservations.expiresAt });
    return r;
  });
}

const holdColumns = {
  id: medicineReservations.id, qty: medicineReservations.qty, status: medicineReservations.status,
  expiresAt: medicineReservations.expiresAt, createdAt: medicineReservations.createdAt,
  genericName: medicines.genericName, strength: medicines.strength, form: medicines.form,
  priceBdt: medicineInventory.priceBdt, pharmacy: organizations.name, address: organizations.address, phone: organizations.phone,
};

const holdQuery = () => db.select(holdColumns).from(medicineReservations)
  .innerJoin(medicineInventory, eq(medicineInventory.id, medicineReservations.inventoryId))
  .innerJoin(medicines, eq(medicines.id, medicineInventory.medicineId))
  .innerJoin(organizations, eq(organizations.id, medicineInventory.pharmacyId));

export async function myHolds(patientId: string) {
  return holdQuery().where(eq(medicineReservations.patientId, patientId))
    .orderBy(sql`${medicineReservations.createdAt} desc`).limit(30);
}

export async function cancelHold(patientId: string, id: string) {
  const r = await db.update(medicineReservations).set({ status: "cancelled" })
    .where(and(eq(medicineReservations.id, id), eq(medicineReservations.patientId, patientId), eq(medicineReservations.status, "held")))
    .returning({ id: medicineReservations.id });
  if (!r.length) throw new HttpError(404, "No active hold to cancel");
}

// ── Pharmacy staff ──

/** Pharmacies this user works at. Every staff action checks membership through this. */
export async function myPharmacies(userId: string) {
  return db.select({ id: organizations.id, name: organizations.name }).from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(and(eq(orgMembers.userId, userId), eq(organizations.type, "pharmacy")));
}

async function assertMember(userId: string, orgId: string) {
  if (!(await myPharmacies(userId)).some((p) => p.id === orgId)) throw new HttpError(403, "You do not work at this pharmacy");
}

export async function pharmacyStock(userId: string, orgId: string) {
  await assertMember(userId, orgId);
  const rows = await db.select({
    id: medicineInventory.id, onHand: medicineInventory.onHand, priceBdt: medicineInventory.priceBdt,
    updatedAt: medicineInventory.updatedAt, genericName: medicines.genericName, strength: medicines.strength, form: medicines.form,
  }).from(medicineInventory).innerJoin(medicines, eq(medicines.id, medicineInventory.medicineId))
    .where(eq(medicineInventory.pharmacyId, orgId)).orderBy(asc(medicines.genericName), asc(medicines.strength));
  const held = await heldByInventory(rows.map((r) => r.id), new Date());
  return rows.map((r) => ({ ...r, held: held.get(r.id) ?? 0 }));
}

/** Sets the reported count. Refused below what customers are holding (409). */
export async function setStock(userId: string, inventoryId: string, onHand: number, priceBdt?: number) {
  return db.transaction(async (tx: Tx) => {
    const { rows } = await tx.execute<{ pharmacy_id: string }>(
      sql`select pharmacy_id from medicine_inventory where id = ${inventoryId} for update`);
    if (!rows[0]) throw new HttpError(404, "Stock item not found");
    await assertMember(userId, rows[0].pharmacy_id);
    const held = (await heldByInventory([inventoryId], new Date(), tx)).get(inventoryId) ?? 0;
    const err = stockEditError(onHand, held);
    if (err) throw new HttpError(409, err);
    await tx.update(medicineInventory)
      .set({ onHand, updatedAt: new Date(), ...(priceBdt !== undefined && { priceBdt: priceBdt.toFixed(2) }) })
      .where(eq(medicineInventory.id, inventoryId));
  });
}

export async function pharmacyHolds(userId: string, orgId: string) {
  await assertMember(userId, orgId);
  return holdQuery().where(and(eq(medicineInventory.pharmacyId, orgId), liveHold(new Date())))
    .orderBy(asc(medicineReservations.expiresAt));
}

/** Customer picked it up: the hold ends and on_hand drops by the same units, together. */
export async function collectHold(userId: string, holdId: string) {
  await db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ inventory_id: string; pharmacy_id: string; qty: number; status: string; expires_at: string }>(sql`
      select r.inventory_id, i.pharmacy_id, r.qty, r.status, r.expires_at
      from medicine_reservations r join medicine_inventory i on i.id = r.inventory_id
      where r.id = ${holdId} for update`);
    const h = rows[0];
    if (!h) throw new HttpError(404, "Hold not found");
    await assertMember(userId, h.pharmacy_id);
    if (h.status !== "held" || new Date(h.expires_at).getTime() <= Date.now()) throw new HttpError(409, "This hold is no longer active");
    await tx.update(medicineReservations).set({ status: "collected", collectedAt: new Date() }).where(eq(medicineReservations.id, holdId));
    await tx.update(medicineInventory).set({ onHand: sql`${medicineInventory.onHand} - ${h.qty}`, updatedAt: new Date() })
      .where(eq(medicineInventory.id, h.inventory_id));
  });
}
