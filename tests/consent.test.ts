import { describe, expect, it } from "vitest";
import {
  ageFrom, checkOtp, clampDuration, hashOtp, isGrantActive, luhnCheckDigit, MAX_DURATION_HOURS, MAX_OTP_ATTEMPTS,
  newEmergencyToken, newHealthId, newOtp, normalizeHealthId,
} from "../src/server/consent-rules";

const PEPPER = "test-pepper-test-pepper-test-pepper";

describe("Health ID", () => {
  it("has the SS-XXXX-XXXX-XXXX format and a valid check digit", () => {
    for (let i = 0; i < 50; i++) {
      const id = newHealthId();
      expect(id).toMatch(/^SS-\d{4}-\d{4}-\d{4}$/);
      expect(normalizeHealthId(id)).toBe(id);
    }
  });
  it("computes the standard Luhn digit", () => {
    expect(luhnCheckDigit("7992739871")).toBe("3"); // classic example 79927398713
  });
  it("accepts loose input and rejects a typo", () => {
    const id = newHealthId();
    expect(normalizeHealthId(id.toLowerCase().replace(/-/g, " "))).toBe(id);
    const last = Number(id.at(-1));
    expect(normalizeHealthId(id.slice(0, -1) + ((last + 1) % 10))).toBeNull();
    expect(normalizeHealthId("SS-1234")).toBeNull();
  });
});

describe("OTP", () => {
  const now = new Date("2026-12-03T10:00:00Z");
  const req = (otp: string, extra = {}) => ({
    id: "req-1", otpHash: hashOtp(otp, "req-1", PEPPER), otpAttempts: 0, expiresAt: new Date("2026-12-03T10:10:00Z"), ...extra,
  });

  it("is 6 digits", () => expect(newOtp()).toMatch(/^\d{6}$/));
  it("accepts the right code", () => expect(checkOtp("123456", req("123456"), PEPPER, now)).toEqual({ ok: true }));
  it("rejects a wrong code", () => expect(checkOtp("654321", req("123456"), PEPPER, now)).toEqual({ ok: false, reason: "wrong" }));
  it("is bound to its request", () => {
    expect(checkOtp("123456", { ...req("123456"), id: "req-2" }, PEPPER, now).ok).toBe(false);
  });
  it("expires", () => {
    expect(checkOtp("123456", req("123456"), PEPPER, new Date("2026-12-03T10:10:00Z"))).toEqual({ ok: false, reason: "expired" });
  });
  it("locks after too many attempts, even with the right code", () => {
    expect(checkOtp("123456", req("123456", { otpAttempts: MAX_OTP_ATTEMPTS }), PEPPER, now)).toEqual({ ok: false, reason: "locked" });
  });
});

describe("grants", () => {
  const g = {
    granteeUserId: "doc", scopes: ["summary"], revokedAt: null,
    startsAt: new Date("2026-12-03T10:00:00Z"), endsAt: new Date("2026-12-04T10:00:00Z"),
  };
  const mid = new Date("2026-12-03T18:00:00Z");

  it("allows the grantee, in scope, inside the window", () => expect(isGrantActive(g, "doc", "summary", mid)).toBe(true));
  it("refuses anyone else", () => expect(isGrantActive(g, "someone", "summary", mid)).toBe(false));
  it("refuses a scope not granted", () => expect(isGrantActive(g, "doc", "reports", mid)).toBe(false));
  it("refuses after expiry (end is exclusive)", () => expect(isGrantActive(g, "doc", "summary", g.endsAt)).toBe(false));
  it("refuses before start", () => expect(isGrantActive(g, "doc", "summary", new Date("2026-12-03T09:59:59Z"))).toBe(false));
  it("refuses once revoked", () => expect(isGrantActive({ ...g, revokedAt: mid }, "doc", "summary", mid)).toBe(false));

  it("clamps duration to 1 h – 7 days with a 24 h default", () => {
    expect(clampDuration(undefined)).toBe(24);
    expect(clampDuration(0)).toBe(24);
    expect(clampDuration(1000)).toBe(MAX_DURATION_HOURS);
    expect(clampDuration(0.2)).toBe(1);
  });
});

describe("helpers", () => {
  it("emergency token has 128 bits", () => expect(Buffer.from(newEmergencyToken(), "base64url")).toHaveLength(16));
  it("age counts birthdays", () => {
    expect(ageFrom("1990-12-04", new Date("2026-12-03T00:00:00Z"))).toBe(35);
    expect(ageFrom("1990-12-03", new Date("2026-12-03T00:00:00Z"))).toBe(36);
    expect(ageFrom(null)).toBeNull();
  });
});
