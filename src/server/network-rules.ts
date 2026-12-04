// Pure rules for the medicine and blood networks (Phase 7). No DB. Tested in tests/network.test.ts.

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

/** Donor groups whose red cells a patient of this group can receive (ABO and RhD). */
export function donorsFor(patient: BloodGroup): BloodGroup[] {
  const rhNeg = patient.endsWith("-");
  const abo = patient.slice(0, -1);
  return BLOOD_GROUPS.filter((d) => {
    const dAbo = d.slice(0, -1);
    const aboOk = dAbo === "O" || dAbo === abo || abo === "AB";
    return aboOk && (!rhNeg || d.endsWith("-"));
  });
}

// Whole-blood donation interval. Bangladeshi blood banks commonly advise every 4 months; WHO allows shorter gaps in some
// countries. Not checked against a national guideline: the blood bank's screening decides.
export const DONATION_INTERVAL_DAYS = 120;

/** Whether a donor can give blood to a patient of this group now. */
export function canDonateFor(d: { bloodGroup: BloodGroup; available: boolean; lastDonationAt: string | null }, patient: BloodGroup, now = new Date()) {
  if (!d.available || !donorsFor(patient).includes(d.bloodGroup)) return false;
  if (!d.lastDonationAt) return true;
  const days = Math.floor((now.getTime() - Date.parse(`${d.lastDonationAt}T00:00:00Z`)) / 86_400_000);
  return days >= DONATION_INTERVAL_DAYS;
}

// ── Blood requests ──

export type RequestStatus = "open" | "fulfilled" | "cancelled";
export type DonorResponse = "willing" | "declined";

export const isRequestOpen = (r: { status: RequestStatus; neededBy: Date }, now = new Date()) =>
  r.status === "open" && r.neededBy.getTime() > now.getTime();

/**
 * Whether a viewer may see a donor's phone for one blood request. Run on every read; the phone is never copied into a stored row.
 * All of: the donor consents to contact, answered "willing", the viewer posted the request (or works at the hospital that did),
 * and the request is still open.
 */
export function canSeeDonorContact(x: {
  request: { requesterId: string; orgId: string | null; status: RequestStatus; neededBy: Date };
  donor: { contactConsent: boolean; response: DonorResponse | null };
  viewer: { id: string; staffOrgIds: string[] };
  now?: Date;
}) {
  const { request: r, donor: d, viewer: v } = x;
  const owns = r.orgId ? v.staffOrgIds.includes(r.orgId) : v.id === r.requesterId;
  return d.contactConsent && d.response === "willing" && owns && isRequestOpen(r, x.now);
}

// ── Medicine stock and holds ──
// on_hand is what the pharmacy says is on the shelf; reserving never changes it. A hold counts against stock only while it is
// "held" and not yet expired, so expiry needs no cleanup job and nothing is ever "put back". Collecting lowers on_hand.

export const HOLD_HOURS = 2;
export const HOLD_MAX_QTY = 10;
export const MAX_ACTIVE_HOLDS = 5;

export type HoldStatus = "held" | "collected" | "cancelled";
export const isLiveHold = (h: { status: HoldStatus; expiresAt: Date }, now = new Date()) =>
  h.status === "held" && h.expiresAt.getTime() > now.getTime();

export const availableUnits = (onHand: number, holds: { qty: number; status: HoldStatus; expiresAt: Date }[], now = new Date()) =>
  onHand - holds.filter((h) => isLiveHold(h, now)).reduce((n, h) => n + h.qty, 0);

/** Why a hold cannot be placed, or null. holdsOnItem / activeHolds count this patient's live holds. */
export function reserveError(x: { qty: number; available: number; open: boolean; holdsOnItem: number; activeHolds: number }) {
  if (!x.open) return "This pharmacy is closed now. Reserve when it is open.";
  if (x.qty > HOLD_MAX_QTY) return `You can reserve at most ${HOLD_MAX_QTY} at a time`;
  if (x.available <= 0) return "Out of stock";
  if (x.qty > x.available) return `Only ${x.available} available`;
  if (x.holdsOnItem > 0) return "You already have this medicine on hold here";
  if (x.activeHolds >= MAX_ACTIVE_HOLDS) return `You can have ${MAX_ACTIVE_HOLDS} holds at once`;
  return null;
}

/** A stock count may not go below what customers are holding (collecting them would make stock negative). */
export function stockEditError(onHand: number, held: number) {
  if (onHand < 0) return "Stock cannot be negative";
  if (onHand < held) return `${held} units are reserved by customers; stock cannot be lower than that`;
  return null;
}
