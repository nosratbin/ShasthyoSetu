import { describe, expect, it } from "vitest";
import {
  addMonths, adherence, doseLogError, doseStatus, HealthEntry, lmpError, pregnancyInfo, slotsBetween, vaccineSchedule, dhakaDate, type Schedule,
} from "../src/server/tracker-rules";

const at = (s: string) => new Date(`${s}+06:00`); // Dhaka wall clock
const sched = (over: Partial<Schedule> = {}): Schedule => ({
  times: ["08:00", "20:00"], startDate: "2026-12-01", endDate: null, createdAt: at("2026-12-01T06:00:00"), ...over,
});

describe("dose slots", () => {
  it("lists both daily times in Dhaka time", () => {
    const s = slotsBetween(sched(), at("2026-12-01T00:00:00"), at("2026-12-02T23:59:00"));
    expect(s.map((d) => d.toISOString())).toEqual([
      "2026-12-01T02:00:00.000Z", "2026-12-01T14:00:00.000Z", "2026-12-02T02:00:00.000Z", "2026-12-02T14:00:00.000Z",
    ]);
  });
  it("does not owe doses from before the schedule was created", () => {
    const s = slotsBetween(sched({ createdAt: at("2026-12-01T15:00:00") }), at("2026-12-01T00:00:00"), at("2026-12-01T23:59:00"));
    expect(s).toHaveLength(1); // only 20:00
  });
  it("includes the end date and stops after it", () => {
    const s = slotsBetween(sched({ endDate: "2026-12-02" }), at("2026-12-01T00:00:00"), at("2026-12-05T23:59:00"));
    expect(s).toHaveLength(4);
  });
  it("owes nothing after the medicine was stopped, but keeps earlier doses", () => {
    const s = sched({ startDate: "2026-12-03", createdAt: at("2026-12-03T06:00:00"), stoppedAt: at("2026-12-03T10:00:00") });
    const now = at("2026-12-03T23:00:00");
    expect(slotsBetween(s, at("2026-12-03T00:00:00"), now)).toHaveLength(1); // 08:00 only, not 20:00
    const logs = [{ scheduledAt: at("2026-12-03T08:00:00"), status: "taken" as const }];
    expect(adherence([{ schedule: s, logs }], at("2026-12-03T00:00:00"), now)).toMatchObject({ taken: 1, owed: 1, percent: 100 });
    expect(doseLogError(s, at("2026-12-03T20:00:00"), now)).toMatch(/not a dose time/);
  });
  it("uses the Dhaka date between 00:00 and 06:00", () => {
    expect(dhakaDate(at("2026-12-03T01:30:00"))).toBe("2026-12-03"); // UTC date is still 12-02
  });
});

describe("adherence", () => {
  const now = at("2026-12-03T09:00:00");
  const from = at("2026-12-01T00:00:00");
  it("counts taken (even late), skipped and missed; ignores doses still in their grace window", () => {
    const logs = [
      { scheduledAt: at("2026-12-01T08:00:00"), status: "taken" as const },
      { scheduledAt: at("2026-12-01T20:00:00"), status: "skipped" as const },
      { scheduledAt: at("2026-12-02T08:00:00"), status: "taken" as const },
      // 12-02 20:00 missed; 12-03 08:00 is 1 h old, still in grace
    ];
    expect(adherence([{ schedule: sched(), logs }], from, now)).toEqual({ taken: 2, skipped: 1, missed: 1, owed: 4, percent: 50 });
  });
  it("counts a dose taken within the grace window", () => {
    const logs = [{ scheduledAt: at("2026-12-03T08:00:00"), status: "taken" as const }];
    const r = adherence([{ schedule: sched({ startDate: "2026-12-03", createdAt: at("2026-12-03T07:00:00") }), logs }], from, now);
    expect(r).toMatchObject({ taken: 1, owed: 1, percent: 100 });
  });
  it("has no percentage when nothing is owed yet", () => {
    expect(adherence([], from, now).percent).toBeNull();
    expect(adherence([{ schedule: sched({ startDate: "2026-12-03", createdAt: now }), logs: [] }], from, now)).toMatchObject({ owed: 0, percent: null });
  });
  it("adds up several medicines", () => {
    const one = { schedule: sched({ times: ["08:00"] }), logs: [] };
    expect(adherence([one, one], from, now)).toMatchObject({ missed: 4, owed: 4, percent: 0 }); // 12-01 and 12-02 each, twice
  });
});

describe("dose logging and status", () => {
  const now = at("2026-12-03T09:00:00");
  it("accepts real slots, rejects other times, future doses and old doses", () => {
    expect(doseLogError(sched(), at("2026-12-03T08:00:00"), now)).toBeNull();
    expect(doseLogError(sched(), at("2026-12-03T08:30:00"), now)).toMatch(/not a dose time/);
    expect(doseLogError(sched(), at("2026-12-03T20:00:00"), now)).toMatch(/not due yet/);
    expect(doseLogError(sched({ startDate: "2026-11-01", createdAt: at("2026-11-01T00:00:00") }), at("2026-11-20T08:00:00"), now)).toMatch(/older than/);
  });
  it("allows marking a dose up to an hour early", () => {
    expect(doseLogError(sched(), at("2026-12-03T20:00:00"), at("2026-12-03T19:10:00"))).toBeNull();
  });
  it("moves from upcoming to due to missed", () => {
    const dose = at("2026-12-03T20:00:00");
    expect(doseStatus(dose, undefined, at("2026-12-03T18:00:00"))).toBe("upcoming");
    expect(doseStatus(dose, undefined, at("2026-12-03T19:30:00"))).toBe("due");
    expect(doseStatus(dose, undefined, at("2026-12-03T21:30:00"))).toBe("due");
    expect(doseStatus(dose, undefined, at("2026-12-03T22:00:00"))).toBe("missed");
    expect(doseStatus(dose, "taken", at("2026-12-04T09:00:00"))).toBe("taken");
  });
});

describe("health log input", () => {
  it("accepts valid readings and rejects impossible ones", () => {
    expect(HealthEntry.safeParse({ kind: "bp", value: { systolic: 130, diastolic: 85 } }).success).toBe(true);
    expect(HealthEntry.safeParse({ kind: "bp", value: { systolic: 80, diastolic: 120 } }).success).toBe(false);
    expect(HealthEntry.safeParse({ kind: "glucose", value: { mmol: 6.1, context: "fasting" } }).success).toBe(true);
    expect(HealthEntry.safeParse({ kind: "glucose", value: { mmol: 110, context: "fasting" } }).success).toBe(false); // mg/dL typed by mistake
    expect(HealthEntry.safeParse({ kind: "mood", value: { score: 6 } }).success).toBe(false);
    expect(HealthEntry.safeParse({ kind: "weight", value: { mmol: 5 } }).success).toBe(false);
  });
});

describe("pregnancy", () => {
  it("computes due date, weeks and the antenatal contacts ahead", () => {
    const p = pregnancyInfo("2026-06-01", "2026-12-03");
    expect(p.dueDate).toBe("2027-03-08");
    expect([p.weeks, p.days]).toEqual([26, 3]);
    expect(p.trimester).toBe(2);
    expect(p.nextContacts.map((c) => c.week)).toEqual([30, 34, 36, 38, 40]);
  });
  it("rejects future and too-old dates", () => {
    expect(lmpError("2026-12-04", "2026-12-03")).toMatch(/future/);
    expect(lmpError("2025-12-01", "2026-12-03")).toMatch(/44 weeks/);
    expect(lmpError("2026-06-01", "2026-12-03")).toBeNull();
  });
});

describe("child vaccines", () => {
  it("dates each vaccine from the birth date and marks given, due and upcoming", () => {
    const v = vaccineSchedule("2026-08-31", new Map([["bcg", "2026-08-31"]]), "2026-10-15");
    const by = Object.fromEntries(v.map((x) => [x.code, x]));
    expect(by.bcg.status).toBe("given");
    expect(by.penta1).toMatchObject({ date: "2026-10-12", status: "due" });
    expect(by.penta2).toMatchObject({ date: "2026-11-09", status: "upcoming" });
    expect(by.mr1.date).toBe("2027-05-31");
    expect(by.pcv3.note).toMatch(/EPI card/);
  });
  it("adds months without overflowing short months", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  });
});
