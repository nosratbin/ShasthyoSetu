// Pure ranking and opening-hours logic: no DB, no Next imports, so it is unit-tested directly.

export type LatLng = { lat: number; lng: number };

/** Great-circle distance in km (haversine). */
export function distanceKm(a: LatLng, b: LatLng) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export type RankableHospital = LatLng & {
  type: string;
  rating: number; // 0–5
  specialties: string[];
  accreditation: string | null;
  emergency: boolean;
  bedsFree: number;
  icuFree: number;
};

export type HospitalFilters = {
  type?: string;
  specialty?: string;
  emergency?: boolean; // only hospitals with an emergency department
  icu?: boolean; // only hospitals reporting a free ICU bed
};

/**
 * Hard filters first (type, emergency, ICU), then a score where distance dominates,
 * rating and a matching specialty come next, and accreditation and free capacity break ties.
 */
export function rankHospitals<H extends RankableHospital>(list: H[], from: LatLng, f: HospitalFilters = {}) {
  const want = f.specialty?.toLowerCase();
  return list
    .filter((h) => (!f.type || h.type === f.type) && (!f.emergency || h.emergency) && (!f.icu || h.icuFree > 0))
    .map((h) => {
      const km = distanceKm(from, h);
      const specialtyMatch = !!want && h.specialties.some((s) => s.toLowerCase() === want);
      const score =
        4 / (1 + km) + // 4 at the door, 2 at 1 km, ~0.7 at 5 km
        h.rating / 5 +
        (specialtyMatch ? 1.5 : 0) +
        (h.accreditation ? 0.2 : 0) +
        Math.min(h.bedsFree, 20) / 100 +
        (h.icuFree > 0 ? 0.3 : 0);
      return { ...h, distanceKm: Math.round(km * 100) / 100, specialtyMatch, score: Math.round(score * 1000) / 1000 };
    })
    .sort((a, b) => b.score - a.score);
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Day key and minutes since midnight in Dhaka time (UTC+6, no daylight saving). */
export function dhakaClock(now: Date) {
  const d = new Date(now.getTime() + 6 * 3600_000);
  return { day: DAYS[d.getUTCDay()], minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Open-now check for a pharmacy's weekly hours. Handles shops that close after midnight. */
export function isOpenNow(hours: Record<string, [string, string] | null> | null, is24h: boolean, now = new Date()) {
  if (is24h) return true;
  if (!hours) return false;
  const { day, minutes } = dhakaClock(now);
  const prevDay = DAYS[(DAYS.indexOf(day) + 6) % 7];
  const today = hours[day];
  if (today) {
    const [o, c] = today.map(toMin);
    if (c > o ? minutes >= o && minutes < c : minutes >= o) return true;
  }
  // Yesterday's hours that ran past midnight.
  const y = hours[prevDay];
  if (y) {
    const [o, c] = y.map(toMin);
    if (c <= o && minutes < c) return true;
  }
  return false;
}
