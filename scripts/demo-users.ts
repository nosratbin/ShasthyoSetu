// Creates the demo sign-in accounts (one per main role) through the app's own auth route. Re-runnable.
// Needs the app running (npm run dev or start) and DEMO_USER_PASSWORD in .env.local.
// Run after `npm run db:seed` (re-seeding recreates demo organisations and drops their member links).
// Run: npm run db:demo-users
process.loadEnvFile(".env.local");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PASSWORD = process.env.DEMO_USER_PASSWORD;

type Demo = {
  email: string; name: string; roles: ("patient" | "doctor" | "hospital_staff" | "hospital_admin" | "pharmacy" | "admin" | "chw" | "donor" | "blood_bank")[];
  org?: { name: string; memberRole: string };
};

const USERS: Demo[] = [
  { email: "demo-patient@example.com", name: "Rahima Begum", roles: ["patient"] },
  { email: "demo-doctor@example.com", name: "Dr. Farhan Kabir", roles: ["patient", "doctor"],
    org: { name: "Shapla Specialized Hospital", memberRole: "doctor" } },
  { email: "demo-hospital@example.com", name: "Shapla Hospital Admin", roles: ["patient", "hospital_admin"],
    org: { name: "Shapla Specialized Hospital", memberRole: "admin" } },
  { email: "demo-reception@example.com", name: "Shapla Reception", roles: ["patient", "hospital_staff"],
    org: { name: "Shapla Specialized Hospital", memberRole: "reception" } },
  { email: "demo-pharmacy@example.com", name: "Shefa Pharmacy Owner", roles: ["patient", "pharmacy"],
    org: { name: "Shefa Pharmacy", memberRole: "owner" } },
  { email: "demo-admin@example.com", name: "Platform Admin", roles: ["patient", "admin"] },
  { email: "demo-chw@example.com", name: "Nasima Akter (CHW)", roles: ["patient", "chw"] },
  { email: "demo-donor@example.com", name: "Tanvir Hasan", roles: ["patient", "donor"] },
  { email: "demo-bloodbank@example.com", name: "Mirpur Blood Bank Staff", roles: ["patient", "blood_bank"],
    org: { name: "Mirpur Blood Transfusion Centre", memberRole: "staff" } },
];

async function authUserId(u: Demo): Promise<string> {
  const headers = { "Content-Type": "application/json", Origin: BASE };
  const up = await fetch(`${BASE}/api/auth/sign-up/email`, { method: "POST", headers, body: JSON.stringify({ email: u.email, password: PASSWORD, name: u.name }) });
  if (up.ok) return (await up.json()).user.id;
  // Already registered: sign in to learn the id (also proves the password still works).
  const inn = await fetch(`${BASE}/api/auth/sign-in/email`, { method: "POST", headers, body: JSON.stringify({ email: u.email, password: PASSWORD }) });
  if (!inn.ok) throw new Error(`${u.email}: sign-up ${up.status} ${await up.text()}; sign-in ${inn.status}`);
  return (await inn.json()).user.id;
}

async function main() {
  if (!PASSWORD || PASSWORD.length < 12) throw new Error("Set DEMO_USER_PASSWORD (12+ characters) in .env.local");
  const { db, pool } = await import("../src/db/index");
  const s = await import("../src/db/schema");
  const { and, eq, gt, sql } = await import("drizzle-orm");
  const { newHealthId, newEmergencyToken } = await import("../src/server/consent-rules");

  for (const u of USERS) {
    const userId = await authUserId(u);
    await db.insert(s.profiles).values({ userId, fullName: u.name, area: "Mirpur 10", isDemo: true })
      .onConflictDoUpdate({ target: s.profiles.userId, set: { fullName: u.name, isDemo: true } });
    await db.insert(s.userRoles).values(u.roles.map((role) => ({ userId, role }))).onConflictDoNothing();

    if (u.roles.includes("patient") && u.email.includes("patient")) {
      const demoPatient = { sex: "female", dob: "1968-04-12", bloodGroup: "O+" as const, district: "Dhaka", upazila: "Mirpur" };
      await db.insert(s.patients).values({ userId, ...demoPatient }).onConflictDoUpdate({ target: s.patients.userId, set: demoPatient });
      // Demo Health Card with fictional emergency info; the Health ID and emergency token are random per database.
      await db.insert(s.healthCards).values({
        patientId: userId, healthId: newHealthId(), emergencyToken: newEmergencyToken(),
        allergies: ["Penicillin"], chronicConditions: ["Type 2 diabetes", "High blood pressure"],
        currentMedicines: ["Metformin 500 mg", "Amlodipine 5 mg"],
        emergencyContactName: "Karim Uddin (son)", emergencyContactPhone: "+880 1000-000900",
      }).onConflictDoNothing();
      // One fictional lab report (is_demo) so the AI explanation can be shown; free-tier Gemini only gets sample files.
      const [hasReport] = await db.select({ id: s.diagnosticReports.id }).from(s.diagnosticReports)
        .where(and(eq(s.diagnosticReports.patientId, userId), eq(s.diagnosticReports.isDemo, true)));
      if (!hasReport) {
        const { uploadOwnReport } = await import("../src/server/records");
        const { demoLabReportPdf } = await import("../src/db/seed/demo-report");
        await uploadOwnReport(userId, demoLabReportPdf(), "Blood test (sample)", "lab", true);
      }
      await demoTracker(userId);
    }
    if (u.roles.includes("donor")) {
      // A donor with a login, so "I can donate" can be shown end to end. Phone uses the unallocated +880 10 prefix.
      await db.update(s.profiles).set({ phone: "+880 1000-000777" }).where(eq(s.profiles.userId, userId));
      const donor = { bloodGroup: "O-" as const, area: "Mirpur 10", lat: 23.81, lng: 90.37, available: true, contactConsent: true, lastDonationAt: null };
      await db.insert(s.bloodDonors).values({ userId, ...donor }).onConflictDoUpdate({ target: s.bloodDonors.userId, set: donor });
    }
    if (u.roles.includes("doctor")) {
      await db.insert(s.doctors).values({ userId, bmdcRegNo: "DEMO-A-00001", specialty: "Cardiology", qualifications: "MBBS, FCPS", feeBdt: 800 })
        .onConflictDoNothing();
      // Bookable sessions at Shapla for the next 5 evenings (only added when none are upcoming).
      const [shapla] = await db.select({ id: s.organizations.id }).from(s.organizations)
        .where(and(eq(s.organizations.name, "Shapla Specialized Hospital"), eq(s.organizations.isDemo, true)));
      if (shapla) {
        await db.insert(s.doctorAffiliations).values({ doctorId: userId, orgId: shapla.id }).onConflictDoNothing();
        const [aff] = await db.select({ id: s.doctorAffiliations.id }).from(s.doctorAffiliations)
          .where(and(eq(s.doctorAffiliations.doctorId, userId), eq(s.doctorAffiliations.orgId, shapla.id)));
        const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.doctorSessions)
          .where(and(eq(s.doctorSessions.affiliationId, aff.id), gt(s.doctorSessions.startsAt, new Date())));
        if (!n) {
          const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
          const day = (k: number) => new Date(Date.parse(`${today}T00:00:00Z`) + k * 86400_000).toISOString().slice(0, 10);
          await db.insert(s.doctorSessions).values([1, 2, 3, 4, 5].map((k) => ({
            affiliationId: aff.id, startsAt: new Date(`${day(k)}T18:00:00+06:00`), endsAt: new Date(`${day(k)}T21:00:00+06:00`), capacity: 20,
          })));
        }
      }
    }
    if (u.org) {
      const [org] = await db.select({ id: s.organizations.id }).from(s.organizations)
        .where(and(eq(s.organizations.name, u.org.name), eq(s.organizations.isDemo, true)));
      if (!org) throw new Error(`Demo organisation "${u.org.name}" missing: run npm run db:seed first`);
      await db.insert(s.orgMembers).values({ orgId: org.id, userId, memberRole: u.org.memberRole }).onConflictDoNothing();
    }
    console.log(`ok  ${u.email.padEnd(28)} ${u.roles.join(", ")}${u.org ? ` @ ${u.org.name}` : ""}`);
  }
  await pool.end();
}

/** Two weeks of fictional tracker data for the demo patient (added once; all rows is_demo). */
async function demoTracker(userId: string) {
  const { db } = await import("../src/db/index");
  const s = await import("../src/db/schema");
  const { and, eq } = await import("drizzle-orm");
  const { addDays, dhakaDate, slotsBetween } = await import("../src/server/tracker-rules");
  const [has] = await db.select({ id: s.medicationSchedules.id }).from(s.medicationSchedules)
    .where(and(eq(s.medicationSchedules.patientId, userId), eq(s.medicationSchedules.isDemo, true)));
  if (has) return;
  const now = new Date();
  const start = new Date(now.getTime() - 14 * 86_400_000);
  const startDate = dhakaDate(start);
  const meds = await db.insert(s.medicationSchedules).values([
    { patientId: userId, name: "Metformin", dose: "500 mg", times: ["08:00", "20:00"], startDate, createdAt: start, isDemo: true },
    { patientId: userId, name: "Amlodipine", dose: "5 mg", times: ["08:00"], startDate, createdAt: start, isDemo: true },
  ]).returning();
  // Doses until 3 hours ago: about 1 in 6 missed, so adherence is realistic, not perfect.
  const logs = meds.flatMap((m) => slotsBetween({ ...m, createdAt: m.createdAt }, start, new Date(now.getTime() - 3 * 3_600_000))
    .filter((_, i) => i % 6 !== 4)
    .map((at) => ({ scheduleId: m.id, scheduledAt: at, status: "taken" })));
  if (logs.length) await db.insert(s.doseLogs).values(logs);
  const readings = Array.from({ length: 14 }, (_, d) => {
    const loggedAt = new Date(`${addDays(startDate, d + 1)}T07:30:00+06:00`);
    const rows = [{ kind: "bp", value: { systolic: 138 - (d % 5) * 2, diastolic: 88 - (d % 4) } }];
    if (d % 2 === 0) rows.push({ kind: "glucose", value: { mmol: Number((7.6 - d * 0.08).toFixed(1)), context: "fasting" } } as never);
    if (d % 7 === 0) rows.push({ kind: "weight", value: { kg: 64.5 - d * 0.05 } } as never);
    return rows.map((r) => ({ patientId: userId, recordedBy: userId, loggedAt, isDemo: true, ...r }));
  }).flat().filter((r) => r.loggedAt < now);
  await db.insert(s.healthLogs).values(readings);
}

main().catch((e) => { console.error(e); process.exit(1); });
export {}; // module scope, so `main` does not clash with other scripts
