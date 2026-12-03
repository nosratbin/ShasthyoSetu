import { describe, expect, it } from "vitest";
import {
  canCancel, chooseDestination, isForward, lerp, nearestAmbulance, simulateTrip, PREP_SECONDS, SCENE_SECONDS, SPEED_KMH,
} from "../src/server/ambulance-rules";
import { distanceKm } from "../src/server/ranking";

const pickup = { lat: 23.8069, lng: 90.3687 };
const amb = (id: string, dLat: number, kind = "basic", status = "available") => ({ id, kind, status, lat: pickup.lat + dLat, lng: pickup.lng });

describe("nearest ambulance", () => {
  const fleet = [amb("a", 0.01), amb("b", 0.002, "basic", "dispatched"), amb("c", 0.005), amb("d", 0.02, "icu"), amb("e", 0.001, "icu", "offline")];
  it("picks the nearest available one and skips dispatched and offline", () => {
    expect(nearestAmbulance(fleet, pickup, false)).toMatchObject({ ambulance: { id: "c" }, icuFallback: false });
  });
  it("prefers an ICU ambulance when needed, even if farther", () => {
    expect(nearestAmbulance(fleet, pickup, true)).toMatchObject({ ambulance: { id: "d" }, icuFallback: false });
  });
  it("falls back to the nearest basic one when no ICU ambulance is free", () => {
    expect(nearestAmbulance(fleet.filter((a) => a.id !== "d"), pickup, true)).toMatchObject({ ambulance: { id: "c" }, icuFallback: true });
  });
  it("returns null when none is available, and breaks distance ties by id", () => {
    expect(nearestAmbulance([amb("x", 0, "basic", "offline")], pickup, false)).toBeNull();
    expect(nearestAmbulance([amb("z", 0.01), amb("y", 0.01)], pickup, false)?.ambulance.id).toBe("y");
  });
});

describe("destination hospital", () => {
  const h = (name: string, dLat: number, over: object = {}) => ({
    name, lat: pickup.lat + dLat, lng: pickup.lng, type: "hospital", rating: 4, specialties: [], accreditation: null,
    emergency: true, bedsFree: 5, icuFree: 0, ...over,
  });
  it("needs an emergency department and, for ICU, a reported free ICU bed", () => {
    const list = [h("near-no-er", 0.001, { emergency: false }), h("near", 0.003), h("icu", 0.02, { icuFree: 2 })];
    expect(chooseDestination(list, pickup, false)?.hospital.name).toBe("near");
    expect(chooseDestination(list, pickup, true)).toMatchObject({ hospital: { name: "icu" }, icuFallback: false });
  });
  it("falls back to any emergency hospital when no ICU bed is reported free", () => {
    expect(chooseDestination([h("near", 0.003)], pickup, true)).toMatchObject({ hospital: { name: "near" }, icuFallback: true });
    expect(chooseDestination([h("x", 0, { emergency: false })], pickup, false)).toBeNull();
  });
});

describe("status changes", () => {
  it("moves forward only and allows cancelling until the crew arrives", () => {
    expect(isForward("assigned", "en_route")).toBe(true);
    expect(isForward("arrived", "en_route")).toBe(false);
    expect(isForward("completed", "cancelled")).toBe(false);
    expect(isForward("cancelled", "en_route")).toBe(false);
    expect(isForward("en_route", "cancelled")).toBe(true);
    expect(canCancel("arrived")).toBe(false);
  });
});

describe("simulated trip", () => {
  const start = { lat: pickup.lat + 0.018, lng: pickup.lng }; // ~2 km north
  const dest = { lat: pickup.lat - 0.009, lng: pickup.lng };
  const assignedAt = new Date("2026-12-04T10:00:00Z");
  const trip = { assignedAt, start, pickup, dest };
  const after = (s: number) => new Date(assignedAt.getTime() + s * 1000);
  const toPickup = (distanceKm(start, pickup) / SPEED_KMH) * 3600;
  const toHospital = (distanceKm(pickup, dest) / SPEED_KMH) * 3600;

  it("interpolates between two points and clamps", () => {
    expect(lerp(start, pickup, 0)).toEqual(start);
    expect(lerp(start, pickup, 1.5)).toEqual(pickup);
  });
  it("goes assigned → en route → arrived → to hospital → completed", () => {
    expect(simulateTrip(trip, after(0))).toMatchObject({ status: "assigned", position: start });
    const mid = simulateTrip(trip, after(PREP_SECONDS + toPickup / 2));
    expect(mid.status).toBe("en_route");
    expect(mid.position.lat).toBeCloseTo((start.lat + pickup.lat) / 2, 5);
    expect(mid.steps.arrivedAt).toBeNull();
    const arrived = simulateTrip(trip, after(PREP_SECONDS + toPickup + 1));
    expect(arrived).toMatchObject({ status: "arrived", position: pickup });
    expect(arrived.steps.enRouteAt).toEqual(after(PREP_SECONDS));
    expect(simulateTrip(trip, after(PREP_SECONDS + toPickup + SCENE_SECONDS + 1)).status).toBe("to_hospital");
    const done = simulateTrip(trip, after(PREP_SECONDS + toPickup + SCENE_SECONDS + toHospital + 1));
    expect(done).toMatchObject({ status: "completed", position: dest });
    expect(done.etaHospital?.getTime()).toBe(done.steps.completedAt?.getTime());
  });
  it("completes at the pickup after the time on scene when there is no destination", () => {
    const t = { ...trip, dest: null };
    expect(simulateTrip(t, after(PREP_SECONDS + toPickup + SCENE_SECONDS + 1))).toMatchObject({ status: "completed", position: pickup, etaHospital: null });
  });
});
