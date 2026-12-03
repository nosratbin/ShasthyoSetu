import type { Role } from "@/lib/auth/guard";

// Dashboard sections per role and the roadmap phase that delivers them (docs/ARCHITECTURE.md §9).
export const ROLE_LABEL: Record<Role, string> = {
  patient: "Patient", doctor: "Doctor", hospital_staff: "Hospital reception", hospital_admin: "Hospital admin",
  pharmacy: "Pharmacy", blood_bank: "Blood bank", donor: "Blood donor", ambulance: "Ambulance",
  ngo_admin: "NGO / charity", chw: "Community health worker", admin: "Administrator",
};

export const ROLE_SECTIONS: Record<Role, { title: string; phase: number; href?: string }[]> = {
  patient: [
    { title: "Health Card & QR", phase: 2, href: "/card" }, { title: "Find hospitals", phase: 1, href: "/map" }, { title: "Book a doctor", phase: 3, href: "/doctors" }, { title: "My bookings", phase: 3, href: "/bookings" },
    { title: "My records & reports", phase: 4, href: "/records" }, { title: "Pills & mood tracker", phase: 5, href: "/tracker" }, { title: "Pregnancy & child vaccines", phase: 5, href: "/tracker/family" }, { title: "Emergency ambulance", phase: 6, href: "/sos" },
    { title: "Medicine & blood", phase: 7 }, { title: "AI assistant", phase: 9 },
  ],
  doctor: [
    { title: "My patients (with consent)", phase: 2, href: "/doctor" }, { title: "Check in a patient", phase: 2, href: "/checkin" },
    { title: "Sessions & bookings", phase: 3, href: "/doctor#sessions" }, { title: "Reports & prescriptions", phase: 4, href: "/doctor" }, { title: "Referrals", phase: 8 },
  ],
  hospital_staff: [{ title: "Scan Health Card", phase: 2, href: "/checkin" }, { title: "Today's queue", phase: 3, href: "/checkin#queue" }, { title: "Upload reports", phase: 4, href: "/checkin#upload-h" }],
  hospital_admin: [{ title: "Beds & ICU", phase: 1, href: "#capacity" }, { title: "Patient check-in", phase: 2, href: "/checkin" }, { title: "Doctors at our hospital", phase: 3, href: "/doctors" }, { title: "Upload reports", phase: 4, href: "/checkin#upload-h" }, { title: "Referrals", phase: 8 }],
  pharmacy: [{ title: "Inventory", phase: 7 }, { title: "Reservations", phase: 7 }],
  blood_bank: [{ title: "Blood inventory", phase: 7 }, { title: "Emergency requests", phase: 7 }],
  donor: [{ title: "Availability & consent", phase: 7 }],
  // Crew view: Phase 10 (needs a user link on ambulances).
  ambulance: [{ title: "Crew requests & status", phase: 10 }],
  ngo_admin: [{ title: "Free & low-cost services", phase: 8 }, { title: "Resources & volunteers", phase: 8 }],
  chw: [{ title: "Home visits", phase: 5, href: "/chw" }],
  admin: [{ title: "Users & verification", phase: 9 }, { title: "Analytics", phase: 8 }],
};
