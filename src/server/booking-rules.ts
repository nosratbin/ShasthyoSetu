// Pure booking/payment rules (no DB). Tested in tests/booking.test.ts.
import { randomInt } from "node:crypto";

export const METHODS = ["bkash", "nagad", "card", "banglaqr", "cash"] as const; // "polar" exists in the enum, unused until a Polar plan is approved
export type Method = (typeof METHODS)[number];
export const METHOD_LABEL: Record<Method, string> = {
  bkash: "bKash", nagad: "Nagad", card: "Card", banglaqr: "Bangla QR", cash: "Cash at the counter",
};

// ── Payment state machine ──
export type PayStatus = "pending" | "paid" | "failed" | "refunded";
export type PayEvent = "succeed" | "fail" | "refund";
const NEXT: Record<PayStatus, Partial<Record<PayEvent, PayStatus>>> = {
  pending: { succeed: "paid", fail: "failed" },
  paid: { refund: "refunded" },
  failed: {},
  refunded: {},
};
/** The status after an event, or null when the event is not allowed from this status. */
export const nextPayStatus = (from: PayStatus, e: PayEvent): PayStatus | null => NEXT[from][e] ?? null;

// ── Booking ──
export type SessionLike = { startsAt: Date; endsAt: Date; capacity: number };

/** Why a session cannot be booked right now, or null if it can. */
export function bookingError(s: SessionLike, bookedCount: number, now = new Date()) {
  if (s.startsAt <= now) return "This session has already started";
  if (bookedCount >= s.capacity) return "This session is full";
  return null;
}

/** Patients can cancel any time before the session starts. */
export const canCancel = (status: string, startsAt: Date, now = new Date()) => status === "booked" && startsAt > now;

/** Next free queue number: cancelled serials are not reused, so numbers stay unique per session. */
export const nextSerial = (maxSerial: number | null) => (maxSerial ?? 0) + 1;

export function newReceiptNo(now = new Date()) {
  const d = new Date(now.getTime() + 6 * 3600_000).toISOString().slice(0, 10).replace(/-/g, ""); // Dhaka date
  return `SSR-${d}-${String(randomInt(1_000_000)).padStart(6, "0")}`;
}

/** Converts a Dhaka wall-clock date + time ("2026-12-05", "17:30") to an instant. Dhaka is UTC+6 all year. */
export const dhakaInstant = (date: string, time: string) => new Date(`${date}T${time}:00+06:00`);

export function sessionInputError(startsAt: Date, endsAt: Date, capacity: number, now = new Date()) {
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return "Enter a valid date and time";
  if (startsAt <= now) return "The session must start in the future";
  if (endsAt <= startsAt) return "End time must be after start time";
  if (endsAt.getTime() - startsAt.getTime() > 12 * 3600_000) return "A session can be at most 12 hours";
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) return "Patients per session must be 1–200";
  return null;
}

const DHAKA = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
});
const DHAKA_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true });
/** "Sat 5 Dec, 5:30 pm – 8:00 pm" in Dhaka time; same output on server and browser. */
export const formatSession = (start: Date, end: Date) => `${DHAKA.format(start)} – ${DHAKA_TIME.format(end)}`;
