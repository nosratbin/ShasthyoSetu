// Fictional Mirpur-10 demo directory. Names, phones and capacity numbers are invented;
// phones use the unallocated +880 10 prefix so they can never reach a real person.
export const MIRPUR10 = { lat: 23.8069, lng: 90.3687 };

// Deterministic PRNG so every seed run produces the same map.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const rand = rng(10);
const jitter = (km: number) => ({
  lat: +(MIRPUR10.lat + (rand() - 0.5) * 2 * (km / 111)).toFixed(6),
  lng: +(MIRPUR10.lng + (rand() - 0.5) * 2 * (km / 102)).toFixed(6),
});
const demoPhone = (n: number) => `+880 1000-${String(n).padStart(6, "0")}`;

const AREAS = [
  "Mirpur 10", "Mirpur 11", "Mirpur 12", "Mirpur 2", "Mirpur 1", "Mirpur 6", "Mirpur 7",
  "Kazipara", "Shewrapara", "Pallabi", "Senpara Parbata", "Monipur", "Rupnagar", "Ibrahimpur",
];
const area = (i: number) => AREAS[i % AREAS.length];

type HospitalSeed = {
  name: string; nameBn: string; type: "gov_hospital" | "private_hospital" | "ngo_hospital";
  specialties: string[]; bedsTotal: number; bedsFree: number; icuTotal: number; icuFree: number;
  rating: string; ratingCount: number; accreditation: string | null; emergency: boolean; freeServices?: string;
};

const HOSPITALS: HospitalSeed[] = [
  { name: "Senpara Government General Hospital", nameBn: "সেনপাড়া সরকারি জেনারেল হাসপাতাল", type: "gov_hospital",
    specialties: ["Medicine", "Surgery", "Gynaecology", "Paediatrics", "Emergency"], bedsTotal: 250, bedsFree: 12,
    icuTotal: 10, icuFree: 1, rating: "3.9", ratingCount: 412, accreditation: "DGHS registered", emergency: true,
    freeServices: "Outdoor ticket BDT 10; free medicines from government stock" },
  { name: "Rupnagar Public Maternal & Child Hospital", nameBn: "রূপনগর সরকারি মা ও শিশু হাসপাতাল", type: "gov_hospital",
    specialties: ["Gynaecology", "Paediatrics", "Neonatology"], bedsTotal: 120, bedsFree: 9, icuTotal: 6, icuFree: 2,
    rating: "4.1", ratingCount: 268, accreditation: "DGHS registered", emergency: true,
    freeServices: "Free antenatal checkups and EPI vaccination" },
  { name: "Shapla Specialized Hospital", nameBn: "শাপলা স্পেশালাইজড হাসপাতাল", type: "private_hospital",
    specialties: ["Cardiology", "Neurology", "Medicine", "Emergency"], bedsTotal: 180, bedsFree: 22, icuTotal: 20, icuFree: 4,
    rating: "4.5", ratingCount: 531, accreditation: "ISO 9001 (demo)", emergency: true },
  { name: "Nodi Medical College Hospital", nameBn: "নদী মেডিকেল কলেজ হাসপাতাল", type: "private_hospital",
    specialties: ["Medicine", "Surgery", "Orthopaedics", "Nephrology", "Emergency"], bedsTotal: 300, bedsFree: 31, icuTotal: 24, icuFree: 0,
    rating: "4.2", ratingCount: 744, accreditation: "BMDC recognised (demo)", emergency: true },
  { name: "Kadam Heart & General Hospital", nameBn: "কদম হার্ট অ্যান্ড জেনারেল হাসপাতাল", type: "private_hospital",
    specialties: ["Cardiology", "Cardiac Surgery", "Medicine"], bedsTotal: 90, bedsFree: 6, icuTotal: 12, icuFree: 3,
    rating: "4.6", ratingCount: 205, accreditation: null, emergency: true },
  { name: "Meghna Care Hospital", nameBn: "মেঘনা কেয়ার হাসপাতাল", type: "private_hospital",
    specialties: ["Medicine", "Diabetology", "ENT", "Dermatology"], bedsTotal: 60, bedsFree: 14, icuTotal: 4, icuFree: 1,
    rating: "4.0", ratingCount: 98, accreditation: null, emergency: false },
  { name: "Shobar Shasthya Foundation Hospital", nameBn: "সবার স্বাস্থ্য ফাউন্ডেশন হাসপাতাল", type: "ngo_hospital",
    specialties: ["Medicine", "Gynaecology", "Paediatrics", "Eye"], bedsTotal: 70, bedsFree: 8, icuTotal: 3, icuFree: 1,
    rating: "4.4", ratingCount: 187, accreditation: "NGO Affairs Bureau registered (demo)", emergency: true,
    freeServices: "Free consultation for card-verified low-income patients; low-cost cataract surgery" },
];

export const hospitals = HOSPITALS.map((h, i) => ({
  ...h, ...jitter(2.2), address: `${area(i)}, Dhaka 1216`, phone: demoPhone(100 + i),
}));

const PHARMACY_WORDS = [
  "Shefa", "Lazz", "Arogga", "Nirmol", "Shanti", "Jibon", "Prottasha", "Moni", "Sabuj", "Rahmat",
  "Alif", "Taj", "Popular", "Sunrise", "Green Life", "Shuvo", "Amana", "Nur", "Dhanshiri", "Karnaphuli",
];
const CATEGORIES = [
  "Prescription drugs", "OTC", "Diabetes care", "Cardiac", "Baby care", "Antibiotics",
  "Surgical supplies", "Herbal", "Insulin (cold chain)", "Eye & ENT",
];

export const pharmacies = Array.from({ length: 40 }, (_, i) => {
  const is24h = i % 7 === 0;
  const open: [string, string] = i % 2 ? ["08:00", "23:00"] : ["09:00", "22:00"];
  const days = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"];
  return {
    name: `${PHARMACY_WORDS[i % 20]} Pharmacy${i >= 20 ? " " + (i - 18) : ""}`,
    type: "pharmacy" as const,
    ...jitter(2.5),
    address: `Road ${1 + (i % 12)}, ${area(i + 3)}, Dhaka`,
    phone: demoPhone(200 + i),
    licenseNo: `DEMO-DL-${String(5000 + i)}`,
    is24h,
    // Friday short hours for some shops; null = closed that day.
    openHours: Object.fromEntries(days.map((d) => [d, is24h ? ["00:00", "23:59"] : d === "fri" && i % 3 === 0 ? null : open])) as Record<string, [string, string] | null>,
    categories: CATEGORIES.filter((_, c) => (i + c) % 3 !== 0).slice(0, 4 + (i % 4)),
  };
});

export const ambulances = Array.from({ length: 20 }, (_, i) => ({
  regNo: `DEMO-DHAKA-CHA-${String(11 + i).padStart(2, "0")}-${String(1000 + i * 37)}`,
  driverName: ["Abdul Karim", "Rafiq Mia", "Shahin Alam", "Jamal Uddin", "Sohel Rana"][i % 5],
  driverPhone: demoPhone(300 + i),
  kind: i % 4 === 0 ? "icu" : "basic",
  status: (i % 6 === 5 ? "dispatched" : i % 9 === 8 ? "offline" : "available") as "available" | "dispatched" | "offline",
  hospitalIndex: i % HOSPITALS.length, // which demo hospital operates it
  ...jitter(3),
}));

const GROUPS = ["A+", "B+", "O+", "AB+", "O-", "A-", "B+", "O+", "B-", "AB-"] as const;
const DONOR_NAMES = [
  "Tanvir Hasan", "Nusrat Jahan", "Arif Hossain", "Sadia Islam", "Mahmudul Haque",
  "Farzana Akter", "Rakib Ahmed", "Tasnim Rahman", "Imran Kabir", "Mim Chowdhury",
];
export const donors = DONOR_NAMES.map((fullName, i) => {
  const p = jitter(2.5);
  return {
    userId: `demo-donor-${i + 1}`,
    fullName,
    bloodGroup: GROUPS[i],
    area: area(i + 5),
    lat: +p.lat.toFixed(2), // ~1 km precision
    lng: +p.lng.toFixed(2),
    lastDonationAt: new Date(Date.UTC(2026, (i * 2) % 11, 5 + i)).toISOString().slice(0, 10),
    available: i % 4 !== 3,
    contactConsent: i % 3 !== 2,
  };
});

// Fictional doctors (no sign-in accounts). BMDC numbers are clearly fake ("DEMO-…").
const DOCTORS: { name: string; specialty: string; qualifications: string; fee: number; hospitals: number[] }[] = [
  { name: "Dr. Nasrin Akter", specialty: "Gynaecology", qualifications: "MBBS, FCPS (Obs & Gynae)", fee: 800, hospitals: [1, 6] },
  { name: "Dr. Mahbub Alam", specialty: "Medicine", qualifications: "MBBS, FCPS (Medicine)", fee: 700, hospitals: [0, 5] },
  { name: "Dr. Sharmin Sultana", specialty: "Paediatrics", qualifications: "MBBS, DCH, FCPS (Paed)", fee: 700, hospitals: [1, 6] },
  { name: "Dr. Rezaul Karim", specialty: "Cardiology", qualifications: "MBBS, MD (Cardiology)", fee: 1200, hospitals: [2, 4] },
  { name: "Dr. Tahmina Haque", specialty: "Neurology", qualifications: "MBBS, MD (Neurology)", fee: 1000, hospitals: [2] },
  { name: "Dr. Kamrul Islam", specialty: "Orthopaedics", qualifications: "MBBS, MS (Ortho)", fee: 900, hospitals: [3] },
  { name: "Dr. Fahmida Rahman", specialty: "Diabetology", qualifications: "MBBS, CCD, FCPS (Medicine)", fee: 600, hospitals: [5] },
  { name: "Dr. Anisur Rahman", specialty: "Nephrology", qualifications: "MBBS, MD (Nephrology)", fee: 1000, hospitals: [3] },
  { name: "Dr. Shirin Begum", specialty: "Eye", qualifications: "MBBS, DO, FCPS (Ophthalmology)", fee: 500, hospitals: [6] },
  { name: "Dr. Jahid Hasan", specialty: "Surgery", qualifications: "MBBS, FCPS (Surgery)", fee: 800, hospitals: [0, 3] },
  { name: "Dr. Rumana Ferdous", specialty: "ENT", qualifications: "MBBS, DLO, FCPS (ENT)", fee: 700, hospitals: [5] },
  { name: "Dr. Abdullah Al Mamun", specialty: "Medicine", qualifications: "MBBS, MD (Internal Medicine)", fee: 500, hospitals: [6, 0] },
];

/** Evening chambers (common in Dhaka) on most of the next 7 days, in Dhaka time. */
export function doctorSeed(now = new Date()) {
  const today = new Date(now.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
  const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
  const at = (d: string, t: string) => new Date(`${d}T${t}:00+06:00`);
  return DOCTORS.map((d, i) => ({
    userId: `demo-doctor-${i + 1}`,
    fullName: d.name,
    specialty: d.specialty,
    qualifications: d.qualifications,
    feeBdt: d.fee,
    bmdcRegNo: `DEMO-A-${String(10001 + i)}`,
    bio: `${d.specialty} specialist (fictional demo profile).`,
    affiliations: d.hospitals.map((h, k) => ({
      hospitalIndex: h,
      sessions: [1, 2, 3, 4, 5, 6, 7]
        .filter((n) => (n + i + k) % 3 !== 0) // not every day
        .map((n) => k === 0
          ? { startsAt: at(day(n), "17:00"), endsAt: at(day(n), "20:00"), capacity: 15 + (i % 3) * 5, mode: "in_person" as const }
          : { startsAt: at(day(n), "10:00"), endsAt: at(day(n), "13:00"), capacity: 12, mode: (n % 2 ? "in_person" : "tele") as "in_person" | "tele" }),
    })),
  }));
}
