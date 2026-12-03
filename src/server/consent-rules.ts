// Pure consent rules (no DB, no Next): Health ID format, OTP hashing, grant validity. Unit-tested in tests/consent.test.ts.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const SCOPES = ["summary", "reports", "prescriptions"] as const;
export type Scope = (typeof SCOPES)[number];

export const DEFAULT_DURATION_HOURS = 24;
export const MAX_DURATION_HOURS = 24 * 7;
export const REQUEST_TTL_MINUTES = 10; // how long a pending request / its OTP stays usable
export const MAX_OTP_ATTEMPTS = 5;

// ── Health ID: SS-XXXX-XXXX-XXXX, 12 digits, the last one a Luhn check digit ──

export function luhnCheckDigit(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return String((10 - (sum % 10)) % 10);
}

export function newHealthId() {
  const body = Array.from({ length: 11 }, () => randomInt(10)).join("");
  const all = body + luhnCheckDigit(body);
  return `SS-${all.slice(0, 4)}-${all.slice(4, 8)}-${all.slice(8)}`;
}

/** Accepts "SS-1234-5678-9012", lowercase or without dashes; returns the canonical form or null. */
export function normalizeHealthId(input: string) {
  const digits = input.trim().toUpperCase().replace(/^SS/, "").replace(/[\s-]/g, "");
  if (!/^\d{12}$/.test(digits) || luhnCheckDigit(digits.slice(0, 11)) !== digits[11]) return null;
  return `SS-${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
}

/** 128-bit URL-safe token for the emergency page. */
export const newEmergencyToken = () => randomBytes(16).toString("base64url");

// ── OTP ──

export const newOtp = () => String(randomInt(1_000_000)).padStart(6, "0");

export const hashOtp = (otp: string, requestId: string, pepper: string) =>
  createHmac("sha256", pepper).update(`${requestId}:${otp}`).digest("hex");

export type OtpCheck = { ok: true } | { ok: false; reason: "expired" | "locked" | "wrong" };

export function checkOtp(
  input: string,
  req: { id: string; otpHash: string; otpAttempts: number; expiresAt: Date },
  pepper: string,
  now = new Date(),
): OtpCheck {
  if (req.expiresAt <= now) return { ok: false, reason: "expired" };
  if (req.otpAttempts >= MAX_OTP_ATTEMPTS) return { ok: false, reason: "locked" };
  const a = Buffer.from(hashOtp(input.trim(), req.id, pepper), "hex");
  const b = Buffer.from(req.otpHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b) ? { ok: true } : { ok: false, reason: "wrong" };
}

// ── Grants ──

export function clampDuration(hours: number | undefined) {
  if (!hours || !Number.isFinite(hours)) return DEFAULT_DURATION_HOURS;
  return Math.min(MAX_DURATION_HOURS, Math.max(1, Math.round(hours)));
}

export type GrantLike = { startsAt: Date; endsAt: Date; revokedAt: Date | null; scopes: string[]; granteeUserId: string };

/** The single rule every patient-data read goes through. */
export function isGrantActive(g: GrantLike, actorId: string, scope: Scope, now = new Date()) {
  return g.granteeUserId === actorId && !g.revokedAt && g.startsAt <= now && now < g.endsAt && g.scopes.includes(scope);
}

export function ageFrom(dob: string | null, now = new Date()) {
  if (!dob) return null;
  const d = new Date(`${dob}T00:00:00Z`);
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}
