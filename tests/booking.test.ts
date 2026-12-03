import { describe, expect, it } from "vitest";
import {
  bookingError, canCancel, dhakaInstant, formatSession, newReceiptNo, nextPayStatus, nextSerial, sessionInputError,
} from "../src/server/booking-rules";

const now = new Date("2026-12-03T10:00:00Z");
const session = { startsAt: new Date("2026-12-04T11:00:00Z"), endsAt: new Date("2026-12-04T14:00:00Z"), capacity: 2 };

describe("payment state machine", () => {
  it("pending can succeed or fail", () => {
    expect(nextPayStatus("pending", "succeed")).toBe("paid");
    expect(nextPayStatus("pending", "fail")).toBe("failed");
  });
  it("only a paid payment can be refunded", () => {
    expect(nextPayStatus("paid", "refund")).toBe("refunded");
    expect(nextPayStatus("pending", "refund")).toBeNull();
  });
  it("final states accept nothing; paid cannot be paid again", () => {
    expect(nextPayStatus("paid", "succeed")).toBeNull();
    expect(nextPayStatus("failed", "succeed")).toBeNull();
    expect(nextPayStatus("refunded", "refund")).toBeNull();
  });
});

describe("booking", () => {
  it("allows a future session with free seats", () => expect(bookingError(session, 1, now)).toBeNull());
  it("refuses a full session", () => expect(bookingError(session, 2, now)).toMatch(/full/));
  it("refuses a session that has started", () => expect(bookingError(session, 0, session.startsAt)).toMatch(/started/));
  it("serial numbers continue after the highest used", () => {
    expect(nextSerial(null)).toBe(1);
    expect(nextSerial(7)).toBe(8);
  });
  it("cancel only while booked and before start", () => {
    expect(canCancel("booked", session.startsAt, now)).toBe(true);
    expect(canCancel("booked", session.startsAt, session.startsAt)).toBe(false);
    expect(canCancel("cancelled", session.startsAt, now)).toBe(false);
  });
});

describe("sessions and time", () => {
  it("reads Dhaka wall-clock time", () => {
    expect(dhakaInstant("2026-12-05", "17:30").toISOString()).toBe("2026-12-05T11:30:00.000Z");
  });
  it("validates new sessions", () => {
    const s = dhakaInstant("2026-12-05", "17:00");
    expect(sessionInputError(s, dhakaInstant("2026-12-05", "20:00"), 20, now)).toBeNull();
    expect(sessionInputError(s, s, 20, now)).toMatch(/after/);
    expect(sessionInputError(dhakaInstant("2026-12-01", "17:00"), dhakaInstant("2026-12-01", "18:00"), 20, now)).toMatch(/future/);
    expect(sessionInputError(s, dhakaInstant("2026-12-06", "17:00"), 20, now)).toMatch(/12 hours/);
    expect(sessionInputError(s, dhakaInstant("2026-12-05", "18:00"), 0, now)).toMatch(/1–200/);
  });
  it("formats in Dhaka time", () => {
    expect(formatSession(dhakaInstant("2026-12-05", "17:30"), dhakaInstant("2026-12-05", "20:00"))).toBe("Sat 5 Dec, 5:30 pm – 8:00 pm");
  });
  it("receipt numbers carry the Dhaka date", () => {
    expect(newReceiptNo(new Date("2026-12-03T20:00:00Z"))).toMatch(/^SSR-20261204-\d{6}$/);
  });
});
