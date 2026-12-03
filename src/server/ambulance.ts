import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { ambulanceRequests, ambulances, organizations, patients } from "@/db/schema";
import { HttpError } from "@/lib/auth/guard";
import { listHospitals } from "./directory";
import { ACTIVE, canCancel, chooseDestination, isForward, nearestAmbulance, simulateTrip, type Trip, type TripStatus } from "./ambulance-rules";

// Emergency ambulance (docs/ARCHITECTURE.md, Phase 6). The fleet is fictional demo data and trips are simulated:
// no real ambulance is sent. Every path that ends a trip frees the ambulance in the same transaction.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Row = typeof ambulanceRequests.$inferSelect;

const active = () => inArray(ambulanceRequests.status, ACTIVE);
const isUnique = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x.code === "23505" || x.cause?.code === "23505";
};

async function activeTrip(patientId: string) {
  const [r] = await db.select({ id: ambulanceRequests.id }).from(ambulanceRequests)
    .where(and(eq(ambulanceRequests.patientId, patientId), active()));
  return r ?? null;
}

/**
 * Assigns the nearest available ambulance (an ICU one if asked) and the best emergency hospital by reported capacity.
 * A second tap returns the trip already running. No ambulance free: null, and no row is written.
 */
export async function requestAmbulance(patientId: string, pickup: { lat: number; lng: number }, needIcu: boolean) {
  const running = await activeTrip(patientId);
  if (running) return { id: running.id, existing: true };
  await db.insert(patients).values({ userId: patientId }).onConflictDoNothing();
  // Capacity is as last reported by hospitals, read outside the lock; the page says so.
  const dest = chooseDestination(await listHospitals(pickup), pickup, needIcu);
  try {
    return await db.transaction(async (tx) => {
      // Lock the free ambulances in id order; a second SOS at the same moment waits for this one to commit, then sees the rest.
      // shortcut: locks the whole free fleet (about 20 demo rows); filter by distance first if the fleet grows to thousands.
      const { rows } = await tx.execute<{ id: string; kind: string; status: string; lat: number; lng: number }>(
        sql`select id, kind, status, lat, lng from ambulances where status = 'available' order by id for update`);
      const match = nearestAmbulance(rows, pickup, needIcu);
      if (!match) return null;
      await tx.update(ambulances).set({ status: "dispatched" }).where(eq(ambulances.id, match.ambulance.id));
      const [r] = await tx.insert(ambulanceRequests).values({
        patientId, pickupLat: pickup.lat, pickupLng: pickup.lng, needIcu,
        ambulanceId: match.ambulance.id, startLat: match.ambulance.lat, startLng: match.ambulance.lng,
        destinationOrgId: dest?.hospital.id ?? null,
      }).returning({ id: ambulanceRequests.id });
      return { id: r.id, existing: false };
    });
  } catch (e) {
    if (!isUnique(e)) throw e;
    const again = await activeTrip(patientId); // double tap raced past the first check
    if (again) return { id: again.id, existing: true };
    throw e;
  }
}

async function lockedTrip(tx: Tx, patientId: string, id: string) {
  const [r] = await tx.select().from(ambulanceRequests)
    .where(and(eq(ambulanceRequests.id, id), eq(ambulanceRequests.patientId, patientId))).for("update");
  if (!r) throw new HttpError(404, "Request not found");
  const [d] = r.destinationOrgId
    ? await tx.select({ lat: organizations.lat, lng: organizations.lng }).from(organizations).where(eq(organizations.id, r.destinationOrgId))
    : [];
  const trip: Trip = { assignedAt: r.assignedAt, start: { lat: r.startLat, lng: r.startLng }, pickup: { lat: r.pickupLat, lng: r.pickupLng }, dest: d ?? null };
  return { r, trip };
}

// The fleet's position is public (/map), and on scene it sits on the patient's GPS point: store it rounded to ~1 km,
// as donor locations are. The exact pickup stays in ambulance_requests, which only the patient reads.
const coarse = (p: { lat: number; lng: number }) => ({ lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 });

const freeAmbulance = (tx: Tx, r: Row, at: { lat: number; lng: number }) => r.ambulanceId
  ? tx.update(ambulances).set({ status: "available", ...coarse(at), locationUpdatedAt: new Date() }).where(eq(ambulances.id, r.ambulanceId))
  : Promise.resolve();

/**
 * Moves the simulated trip to where it should be now and saves it, so Realtime pushes it to the patient and the public map.
 * Forward only; the server computes everything from stored times.
 * shortcut: the trip only advances while the patient's page calls this; move it to a scheduled function for unattended trips.
 */
export async function advanceTrip(patientId: string, id: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const { r, trip } = await lockedTrip(tx, patientId, id);
    if (!ACTIVE.includes(r.status)) return { status: r.status };
    const sim = simulateTrip(trip, now);
    if (sim.status !== r.status && isForward(r.status, sim.status)) {
      await tx.update(ambulanceRequests).set({
        status: sim.status,
        enRouteAt: r.enRouteAt ?? sim.steps.enRouteAt, arrivedAt: r.arrivedAt ?? sim.steps.arrivedAt,
        toHospitalAt: r.toHospitalAt ?? sim.steps.toHospitalAt, completedAt: r.completedAt ?? sim.steps.completedAt,
      }).where(eq(ambulanceRequests.id, r.id));
    }
    if (sim.status === "completed") await freeAmbulance(tx, r, sim.position);
    else if (r.ambulanceId) {
      await tx.update(ambulances).set({ ...coarse(sim.position), locationUpdatedAt: now }).where(eq(ambulances.id, r.ambulanceId));
    }
    return { status: sim.status as TripStatus };
  });
}

/** Cancels until the crew reaches the patient; the ambulance is free again from where it is. */
export async function cancelTrip(patientId: string, id: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const { r, trip } = await lockedTrip(tx, patientId, id);
    const sim = simulateTrip(trip, now);
    // Judge by where the trip really is, not the last saved step.
    const current = ACTIVE.includes(r.status) && isForward(r.status, sim.status) ? sim.status : r.status;
    if (!ACTIVE.includes(r.status)) throw new HttpError(409, "This trip has already ended");
    if (!canCancel(current)) throw new HttpError(409, "The crew has already reached you, so the trip cannot be cancelled here. Talk to the crew.");
    await tx.update(ambulanceRequests).set({ status: "cancelled", cancelledAt: now, enRouteAt: r.enRouteAt ?? sim.steps.enRouteAt })
      .where(eq(ambulanceRequests.id, r.id));
    await freeAmbulance(tx, r, sim.position);
    return { status: "cancelled" as const };
  });
}
