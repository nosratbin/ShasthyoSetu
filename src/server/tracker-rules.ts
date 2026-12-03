// Pure tracking rules (no DB). Tested in tests/tracker.test.ts.
// Dates are Dhaka wall-clock days ("YYYY-MM-DD"); Bangladesh is UTC+6 all year (no DST), so a fixed offset is exact.
import { z } from "zod";
import { dhakaInstant } from "./booking-rules";

const DAY_MS = 86_400_000;
export const dhakaDate = (d: Date) => new Date(d.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
export function addMonths(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); // 31 Jan + 1 month = 28/29 Feb
  return d.toISOString().slice(0, 10);
}

// ── Medicines and adherence ──

/** A dose counts as missed once this long has passed without a log; a late "taken" still counts as taken. */
export const GRACE_MINUTES = 120;
/** A dose can be marked taken this early (taking it a little before time is normal). */
export const EARLY_MINUTES = 60;
/** How far back a forgotten dose may still be logged. */
export const BACKFILL_DAYS = 7;

export const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, e.g. 08:00");
export const Times = z.array(TimeOfDay).min(1, "Add at least one time").max(6).refine((t) => new Set(t).size === t.length, "Times must differ");

export type Schedule = { times: string[]; startDate: string; endDate: string | null; createdAt: Date; stoppedAt?: Date | null };
export type DoseLog = { scheduledAt: Date; status: "taken" | "skipped" };
export type DoseStatus = "taken" | "skipped" | "missed" | "due" | "upcoming";

/** Every dose time of a schedule between two instants. The end date is inclusive; doses before the schedule was created or after it was stopped are not owed. */
export function slotsBetween(s: Schedule, from: Date, to: Date): Date[] {
  const out: Date[] = [];
  const first = s.startDate > dhakaDate(from) ? s.startDate : dhakaDate(from);
  const lastDay = dhakaDate(to);
  const last = s.endDate && s.endDate < lastDay ? s.endDate : lastDay;
  const times = [...s.times].sort();
  for (let day = first; day <= last; day = addDays(day, 1)) {
    for (const t of times) {
      const at = dhakaInstant(day, t);
      if (at >= from && at <= to && at >= s.createdAt && !(s.stoppedAt && at > s.stoppedAt)) out.push(at);
    }
  }
  return out;
}

export const isSlot = (s: Schedule, at: Date) => slotsBetween(s, at, at).length === 1;

/** Whether a dose time may be logged now: a real slot, not too early, not older than the backfill limit. */
export function doseLogError(s: Schedule, at: Date, now = new Date()) {
  if (!isSlot(s, at)) return "That is not a dose time of this medicine";
  if (at.getTime() > now.getTime() + EARLY_MINUTES * 60_000) return "That dose is not due yet";
  if (at.getTime() < now.getTime() - BACKFILL_DAYS * DAY_MS) return `Doses older than ${BACKFILL_DAYS} days cannot be changed`;
  return null;
}

export function doseStatus(at: Date, log: DoseLog["status"] | undefined, now = new Date()): DoseStatus {
  if (log) return log;
  if (now.getTime() >= at.getTime() + GRACE_MINUTES * 60_000) return "missed";
  if (now.getTime() >= at.getTime() - EARLY_MINUTES * 60_000) return "due";
  return "upcoming";
}

/**
 * Adherence over [from, now]: taken / owed, where owed = doses that are taken, skipped or missed.
 * Doses still inside their grace window without a log are not counted yet. percent is null when nothing is owed.
 */
export function adherence(items: { schedule: Schedule; logs: DoseLog[] }[], from: Date, now = new Date()) {
  let taken = 0, skipped = 0, missed = 0;
  for (const { schedule, logs } of items) {
    const byTime = new Map(logs.map((l) => [l.scheduledAt.getTime(), l.status]));
    for (const at of slotsBetween(schedule, from, now)) {
      const st = doseStatus(at, byTime.get(at.getTime()), now);
      if (st === "taken") taken++;
      else if (st === "skipped") skipped++;
      else if (st === "missed") missed++;
    }
  }
  const owed = taken + skipped + missed;
  return { taken, skipped, missed, owed, percent: owed ? Math.round((taken / owed) * 100) : null };
}

// ── Health log (mood, symptoms, readings). Ranges only reject typing mistakes; they are not medical limits. ──

export const HEALTH_KINDS = ["mood", "symptom", "bp", "glucose", "weight"] as const;
export type HealthKind = (typeof HEALTH_KINDS)[number];
const note = z.string().trim().max(300).optional();
export const HealthValue = {
  mood: z.object({ score: z.number().int().min(1).max(5), note }),
  symptom: z.object({ text: z.string().trim().min(1).max(300), severity: z.number().int().min(1).max(3) }),
  bp: z.object({ systolic: z.number().int().min(50).max(300), diastolic: z.number().int().min(20).max(200), pulse: z.number().int().min(20).max(250).optional() })
    .refine((v) => v.systolic > v.diastolic, "The top number must be higher than the bottom number"),
  glucose: z.object({ mmol: z.number().min(0.5).max(40), context: z.enum(["fasting", "after_meal", "random"]) }), // mmol/L, as used in Bangladesh
  weight: z.object({ kg: z.number().min(0.5).max(350) }),
} satisfies Record<HealthKind, z.ZodType>;
export const HealthEntry = z.discriminatedUnion("kind", HEALTH_KINDS.map((k) => z.object({ kind: z.literal(k), value: HealthValue[k] })) as never) as z.ZodType<
  { [K in HealthKind]: { kind: K; value: z.infer<(typeof HealthValue)[K]> } }[HealthKind]
>;

// ── Pregnancy (WHO 2016 antenatal care model: 8 contacts) ──

export const ANC_WEEKS = [12, 20, 26, 30, 34, 36, 38, 40];

export function lmpError(lmp: string, today: string) {
  const days = daysBetween(lmp, today);
  if (days < 0) return "The first day of the last period cannot be in the future";
  if (days > 44 * 7) return "That date is more than 44 weeks ago";
  return null;
}

/** Due date (LMP + 280 days), weeks + days of pregnancy, trimester and the antenatal contacts still ahead. */
export function pregnancyInfo(lmp: string, today: string) {
  const days = daysBetween(lmp, today);
  const week = Math.floor(days / 7);
  return {
    dueDate: addDays(lmp, 280),
    weeks: week, days: days % 7,
    trimester: week < 13 ? 1 : week < 28 ? 2 : 3,
    nextContacts: ANC_WEEKS.filter((w) => w * 7 >= days).map((w) => ({ week: w, date: addDays(lmp, w * 7) })),
  };
}

// ── Child vaccines (Bangladesh EPI) ──

// Guide only: the child's EPI card and health worker are the authority. Sources: Bangladesh EPI schedule as reported
// by national media (2026) and icddr,b. PCV dose 3 is reported at 14 weeks by some sources and 18 weeks by others
// (WHO's 2024 factsheet could not be retrieved to settle it), so it is shown with a note instead of a firm date.
export const EPI: { code: string; name: string; weeks?: number; months?: number; note?: string }[] = [
  { code: "bcg", name: "BCG", weeks: 0 },
  { code: "penta1", name: "Pentavalent 1", weeks: 6 }, { code: "opv1", name: "OPV 1", weeks: 6 },
  { code: "pcv1", name: "PCV 1", weeks: 6 }, { code: "fipv1", name: "IPV 1", weeks: 6 },
  { code: "penta2", name: "Pentavalent 2", weeks: 10 }, { code: "opv2", name: "OPV 2", weeks: 10 }, { code: "pcv2", name: "PCV 2", weeks: 10 },
  { code: "penta3", name: "Pentavalent 3", weeks: 14 }, { code: "opv3", name: "OPV 3", weeks: 14 }, { code: "fipv2", name: "IPV 2", weeks: 14 },
  { code: "pcv3", name: "PCV 3", weeks: 14, note: "Given at 14 or 18 weeks: follow the date on the EPI card" },
  { code: "mr1", name: "MR 1 (measles-rubella)", months: 9 },
  { code: "mr2", name: "MR 2 (measles-rubella)", months: 15 },
];
export const EPI_CODES = EPI.map((v) => v.code) as [string, ...string[]];

/** Each vaccine with its date from the child's birth date and whether it is given, due (date reached) or upcoming. */
export function vaccineSchedule(dob: string, given: Map<string, string>, today: string) {
  return EPI.map((v) => {
    const date = v.months != null ? addMonths(dob, v.months) : addDays(dob, (v.weeks ?? 0) * 7);
    const givenOn = given.get(v.code) ?? null;
    return { ...v, date, givenOn, status: givenOn ? "given" : date <= today ? "due" : "upcoming" } as const;
  });
}
