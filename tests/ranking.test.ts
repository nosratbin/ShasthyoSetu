import { describe, expect, it } from "vitest";
import { dhakaClock, distanceKm, isOpenNow, rankHospitals, type RankableHospital } from "../src/server/ranking";

const HOME = { lat: 23.8069, lng: 90.3687 };
const base: RankableHospital = {
  lat: HOME.lat, lng: HOME.lng, type: "private_hospital", rating: 4, specialties: ["Medicine"],
  accreditation: null, emergency: true, bedsFree: 5, icuFree: 1,
};
const at = (km: number) => ({ lat: HOME.lat + km / 111.2, lng: HOME.lng });

describe("distanceKm", () => {
  it("is about 1 km for 1/111 degree of latitude", () => {
    expect(distanceKm(HOME, at(1))).toBeCloseTo(1, 1);
  });
});

describe("rankHospitals", () => {
  it("puts the nearer of two equal hospitals first", () => {
    const r = rankHospitals([{ ...base, ...at(4), id: "far" }, { ...base, ...at(0.5), id: "near" }], HOME);
    expect(r.map((h) => h.id)).toEqual(["near", "far"]);
  });

  it("boosts a hospital with the requested specialty over a slightly nearer one", () => {
    const r = rankHospitals(
      [{ ...base, ...at(1), id: "general" }, { ...base, ...at(1.5), id: "cardio", specialties: ["Cardiology"] }],
      HOME, { specialty: "cardiology" });
    expect(r[0].id).toBe("cardio");
    expect(r[0].specialtyMatch).toBe(true);
  });

  it("drops hospitals without a free ICU bed when ICU is required", () => {
    const r = rankHospitals([{ ...base, id: "full", icuFree: 0 }, { ...base, id: "free", icuFree: 2 }], HOME, { icu: true });
    expect(r.map((h) => h.id)).toEqual(["free"]);
  });

  it("filters by type and emergency department", () => {
    const list = [
      { ...base, id: "gov", type: "gov_hospital" },
      { ...base, id: "noER", type: "gov_hospital", emergency: false },
      { ...base, id: "pvt" },
    ];
    expect(rankHospitals(list, HOME, { type: "gov_hospital", emergency: true }).map((h) => h.id)).toEqual(["gov"]);
  });
});

describe("isOpenNow (Asia/Dhaka)", () => {
  const hours = { sat: ["09:00", "22:00"], sun: ["09:00", "22:00"], mon: ["09:00", "22:00"], tue: ["09:00", "22:00"],
    wed: ["09:00", "22:00"], thu: ["20:00", "02:00"], fri: null } as Record<string, [string, string] | null>;
  // 2026-12-07 is a Monday. 04:00 UTC = 10:00 Dhaka.
  const utc = (iso: string) => new Date(iso);

  it("converts UTC to Dhaka day and time", () => {
    expect(dhakaClock(utc("2026-12-06T19:30:00Z"))).toEqual({ day: "mon", minutes: 90 }); // Sun 19:30 UTC = Mon 01:30
  });
  it("is open inside hours and closed outside", () => {
    expect(isOpenNow(hours, false, utc("2026-12-07T04:00:00Z"))).toBe(true); // Mon 10:00
    expect(isOpenNow(hours, false, utc("2026-12-07T16:30:00Z"))).toBe(false); // Mon 22:30
  });
  it("is closed on a null day", () => {
    expect(isOpenNow(hours, false, utc("2026-12-11T06:00:00Z"))).toBe(false); // Fri 12:00
  });
  it("handles hours that run past midnight", () => {
    expect(isOpenNow(hours, false, utc("2026-12-10T19:00:00Z"))).toBe(true); // Fri 01:00, Thu shift until 02:00
    expect(isOpenNow(hours, false, utc("2026-12-10T21:00:00Z"))).toBe(false); // Fri 03:00
  });
  it("24-hour shops are always open", () => {
    expect(isOpenNow(null, true)).toBe(true);
  });
});
