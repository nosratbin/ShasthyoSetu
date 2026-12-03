// Pure ambulance rules (no DB): matching, destination choice and the simulated trip. Tested in tests/ambulance.test.ts.
// The fleet is fictional demo data; the trip is simulated from timestamps, so the same function serves server and browser.
import { distanceKm, rankHospitals, type LatLng, type RankableHospital } from "./ranking";

export type TripStatus = "assigned" | "en_route" | "arrived" | "to_hospital" | "completed" | "cancelled";
export const TRIP_ORDER: TripStatus[] = ["assigned", "en_route", "arrived", "to_hospital", "completed"];
export const ACTIVE: TripStatus[] = ["assigned", "en_route", "arrived", "to_hospital"];
export const isActive = (s: TripStatus) => ACTIVE.includes(s);
/** The patient may cancel until the crew reaches them. */
export const canCancel = (s: TripStatus) => s === "assigned" || s === "en_route";
/** Status only moves forward along TRIP_ORDER; nothing leaves completed or cancelled. */
export const isForward = (from: TripStatus, to: TripStatus) =>
  isActive(from) && (to === "cancelled" ? canCancel(from) : TRIP_ORDER.indexOf(to) > TRIP_ORDER.indexOf(from));

// Simulation pace: Dhaka traffic average, crew preparation and time with the patient. Estimates, not promises.
export const SPEED_KMH = 25;
export const PREP_SECONDS = 30;
export const SCENE_SECONDS = 120;

export type FleetAmbulance = LatLng & { id: string; kind: string; status: string };

/** Nearest available ambulance. With needIcu, the nearest ICU one; if none, the nearest basic one with icuFallback. */
export function nearestAmbulance<A extends FleetAmbulance>(fleet: A[], pickup: LatLng, needIcu: boolean) {
  const ranked = fleet
    .filter((a) => a.status === "available")
    .map((a) => ({ ambulance: a, km: distanceKm(pickup, a) }))
    .sort((x, y) => x.km - y.km || x.ambulance.id.localeCompare(y.ambulance.id));
  const icu = needIcu ? ranked.find((r) => r.ambulance.kind === "icu") : undefined;
  const pick = icu ?? ranked[0];
  return pick ? { ...pick, icuFallback: needIcu && !icu } : null;
}

/** Best emergency hospital by the directory ranking; with needIcu, one reporting a free ICU bed, else any emergency one. */
export function chooseDestination<H extends RankableHospital>(list: H[], pickup: LatLng, needIcu: boolean) {
  const withIcu = needIcu ? rankHospitals(list, pickup, { emergency: true, icu: true })[0] : undefined;
  const pick = withIcu ?? rankHospitals(list, pickup, { emergency: true })[0];
  return pick ? { hospital: pick, icuFallback: needIcu && !withIcu } : null;
}

export const lerp = (a: LatLng, b: LatLng, f: number): LatLng => {
  const t = Math.min(1, Math.max(0, f));
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
};

const driveMs = (a: LatLng, b: LatLng) => (distanceKm(a, b) / SPEED_KMH) * 3_600_000;

export type Trip = { assignedAt: Date; start: LatLng; pickup: LatLng; dest: LatLng | null };

/**
 * Where a trip stands at `now`: status, ambulance position, when each step happened (only past ones) and estimated arrivals.
 * Without a destination hospital the trip completes after the crew's time on scene.
 */
export function simulateTrip(t: Trip, now: Date) {
  const t0 = t.assignedAt.getTime();
  const enRoute = t0 + PREP_SECONDS * 1000;
  const arrived = enRoute + driveMs(t.start, t.pickup);
  const leaves = arrived + SCENE_SECONDS * 1000;
  const completed = t.dest ? leaves + driveMs(t.pickup, t.dest) : leaves;
  const n = now.getTime();

  let status: TripStatus, position: LatLng;
  if (n < enRoute) [status, position] = ["assigned", t.start];
  else if (n < arrived) [status, position] = ["en_route", lerp(t.start, t.pickup, (n - enRoute) / (arrived - enRoute))];
  else if (n < leaves || !t.dest) [status, position] = [n < leaves ? "arrived" : "completed", t.pickup];
  else if (n < completed) [status, position] = ["to_hospital", lerp(t.pickup, t.dest, (n - leaves) / (completed - leaves))];
  else [status, position] = ["completed", t.dest];

  const at = (ms: number) => (ms <= n ? new Date(ms) : null);
  return {
    status, position,
    steps: { enRouteAt: at(enRoute), arrivedAt: at(arrived), toHospitalAt: t.dest ? at(leaves) : null, completedAt: at(completed) },
    etaPickup: new Date(arrived), etaHospital: t.dest ? new Date(completed) : null,
  };
}
