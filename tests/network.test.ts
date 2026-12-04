import { describe, expect, it } from "vitest";
import { availableUnits, HOLD_MAX_QTY, MAX_ACTIVE_HOLDS, reserveError, stockEditError, canDonateFor, canSeeDonorContact, donorsFor, DONATION_INTERVAL_DAYS } from "../src/server/network-rules";

describe("blood group matching (red cells)", () => {
  it("O- patients accept only O-, AB+ patients accept every group", () => {
    expect(donorsFor("O-")).toEqual(["O-"]);
    expect([...donorsFor("AB+")].sort()).toEqual(["A+", "A-", "AB+", "AB-", "B+", "B-", "O+", "O-"]);
  });
  it("Rh-negative patients never get Rh-positive donors", () => {
    expect(donorsFor("A-").sort()).toEqual(["A-", "O-"]);
    expect(donorsFor("AB-").sort()).toEqual(["A-", "AB-", "B-", "O-"]);
    expect(donorsFor("B+").sort()).toEqual(["B+", "B-", "O+", "O-"]);
  });
});

describe("donor contact (consent-gated)", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  const request = { requesterId: "pat-1", orgId: null as string | null, status: "open" as const, neededBy: new Date("2026-12-06T10:00:00Z") };
  const donor = { contactConsent: true, response: "willing" as const };
  const owner = { id: "pat-1", staffOrgIds: [] as string[] };
  const ok = { request, donor, viewer: owner, now };

  it("shows the phone to the requester when all four conditions hold", () => {
    expect(canSeeDonorContact(ok)).toBe(true);
  });
  it("hides it when the donor has not consented (or withdrew consent after answering)", () => {
    expect(canSeeDonorContact({ ...ok, donor: { ...donor, contactConsent: false } })).toBe(false);
  });
  it("hides it unless the donor answered willing", () => {
    expect(canSeeDonorContact({ ...ok, donor: { ...donor, response: "declined" } })).toBe(false);
    expect(canSeeDonorContact({ ...ok, donor: { ...donor, response: null } })).toBe(false);
  });
  it("hides it from anyone but the requester or that hospital's staff", () => {
    expect(canSeeDonorContact({ ...ok, viewer: { id: "pat-2", staffOrgIds: [] } })).toBe(false);
    const hospitalReq = { ...request, requesterId: "staff-1", orgId: "org-a" };
    expect(canSeeDonorContact({ ...ok, request: hospitalReq, viewer: { id: "staff-2", staffOrgIds: ["org-a"] } })).toBe(true);
    expect(canSeeDonorContact({ ...ok, request: hospitalReq, viewer: { id: "staff-3", staffOrgIds: ["org-b"] } })).toBe(false);
  });
  it("hides it once the request is fulfilled, cancelled or past its needed-by time", () => {
    expect(canSeeDonorContact({ ...ok, request: { ...request, status: "fulfilled" } })).toBe(false);
    expect(canSeeDonorContact({ ...ok, request: { ...request, status: "cancelled" } })).toBe(false);
    expect(canSeeDonorContact({ ...ok, now: new Date("2026-12-06T10:00:01Z") })).toBe(false);
  });
});

describe("donor eligibility for a request", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString().slice(0, 10);
  const donor = { bloodGroup: "O-" as const, available: true, lastDonationAt: null as string | null };
  it("matches compatible, available donors who have not donated recently", () => {
    expect(canDonateFor(donor, "AB+", now)).toBe(true);
    expect(canDonateFor({ ...donor, bloodGroup: "A+" }, "O-", now)).toBe(false);
    expect(canDonateFor({ ...donor, available: false }, "O-", now)).toBe(false);
  });
  it("waits the donation interval after the last donation", () => {
    expect(canDonateFor({ ...donor, lastDonationAt: daysAgo(DONATION_INTERVAL_DAYS - 1) }, "O-", now)).toBe(false);
    expect(canDonateFor({ ...donor, lastDonationAt: daysAgo(DONATION_INTERVAL_DAYS) }, "O-", now)).toBe(true);
  });
});

describe("medicine stock and holds", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  const later = new Date("2026-12-05T12:00:00Z");
  const earlier = new Date("2026-12-05T09:00:00Z");
  const holds = [
    { qty: 2, status: "held" as const, expiresAt: later },
    { qty: 3, status: "held" as const, expiresAt: earlier }, // expired: frees itself, nothing to put back
    { qty: 4, status: "cancelled" as const, expiresAt: later },
    { qty: 1, status: "collected" as const, expiresAt: later },
  ];
  it("available = on hand minus live holds; expired and ended holds do not count", () => {
    expect(availableUnits(10, holds, now)).toBe(8);
    expect(availableUnits(10, holds, new Date("2026-12-05T13:00:00Z"))).toBe(10);
  });
  const ok = { qty: 2, available: 5, open: true, holdsOnItem: 0, activeHolds: 0 };
  it("accepts a normal hold and refuses closed shops, too many units and repeat holds", () => {
    expect(reserveError(ok)).toBeNull();
    expect(reserveError({ ...ok, open: false })).toMatch(/closed/);
    expect(reserveError({ ...ok, qty: 6 })).toMatch(/Only 5/);
    expect(reserveError({ ...ok, available: 0 })).toMatch(/Out of stock/);
    expect(reserveError({ ...ok, qty: HOLD_MAX_QTY + 1, available: 99 })).toMatch(/at most/);
    expect(reserveError({ ...ok, holdsOnItem: 1 })).toMatch(/already/);
    expect(reserveError({ ...ok, activeHolds: MAX_ACTIVE_HOLDS })).toMatch(/holds at once/);
  });
  it("refuses a stock count below the units customers are holding", () => {
    expect(stockEditError(4, 5)).toMatch(/5 .*reserved/);
    expect(stockEditError(5, 5)).toBeNull();
    expect(stockEditError(-1, 0)).toMatch(/negative/);
  });
});
