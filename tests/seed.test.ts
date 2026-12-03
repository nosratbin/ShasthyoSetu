import { describe, expect, it } from "vitest";
import { ambulances, doctorSeed, donors, hospitals, pharmacies } from "../src/db/seed/mirpur10";

describe("Mirpur-10 demo data", () => {
  it("matches the demo brief: 2 government, 4 private, 1 NGO hospital", () => {
    const by = (t: string) => hospitals.filter((h) => h.type === t).length;
    expect([by("gov_hospital"), by("private_hospital"), by("ngo_hospital")]).toEqual([2, 4, 1]);
  });

  it("has 40 pharmacies, 20 ambulances and 10 donors", () => {
    expect([pharmacies.length, ambulances.length, donors.length]).toEqual([40, 20, 10]);
  });

  it("never uses a phone number that could reach a real person", () => {
    const phones = [...hospitals, ...pharmacies].map((x) => x.phone).concat(ambulances.map((a) => a.driverPhone));
    for (const p of phones) expect(p).toMatch(/^\+880 1000-\d{6}$/); // +880 10 is unallocated
  });

  it("keeps ICU and bed numbers within capacity (DB check constraints mirror this)", () => {
    for (const h of hospitals) {
      expect(h.icuFree).toBeGreaterThanOrEqual(0);
      expect(h.icuFree).toBeLessThanOrEqual(h.icuTotal);
      expect(h.bedsFree).toBeLessThanOrEqual(h.bedsTotal);
    }
  });

  it("stores donor locations only at ~1 km precision", () => {
    for (const d of donors) {
      expect(d.lat).toBe(+d.lat.toFixed(2));
      expect(d.lng).toBe(+d.lng.toFixed(2));
    }
  });

  it("places everything within ~3.5 km of Mirpur-10", () => {
    const all = [...hospitals, ...pharmacies, ...ambulances];
    for (const p of all) {
      expect(Math.abs(p.lat - 23.8069) * 111).toBeLessThan(3.5);
      expect(Math.abs(p.lng - 90.3687) * 102).toBeLessThan(3.5);
    }
  });

  it("gives every pharmacy a unique name", () => {
    expect(new Set(pharmacies.map((p) => p.name)).size).toBe(40);
  });
});

describe("demo doctors", () => {
  const now = new Date("2026-12-03T10:00:00Z");
  const docs = doctorSeed(now);
  it("12 fictional doctors with fake BMDC numbers", () => {
    expect(docs).toHaveLength(12);
    expect(docs.every((d) => d.bmdcRegNo.startsWith("DEMO-") && d.userId.startsWith("demo-doctor-"))).toBe(true);
  });
  it("sessions are in the future and well-formed", () => {
    const all = docs.flatMap((d) => d.affiliations.flatMap((a) => a.sessions));
    expect(all.length).toBeGreaterThan(50);
    expect(all.every((s) => s.startsAt > now && s.endsAt > s.startsAt && s.capacity >= 1)).toBe(true);
  });
});
