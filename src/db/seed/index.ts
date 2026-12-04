// Seeds the fictional Mirpur-10 directory. Safe to re-run: demo rows are replaced, real rows untouched.
// Run: npm run db:seed
process.loadEnvFile(".env.local");

async function main() {
  const { db, pool } = await import("../index");
  const s = await import("../schema");
  const data = await import("./mirpur10");
  const { eq, like } = await import("drizzle-orm");

  await db.transaction(async (tx) => {
    // organizations cascade to hospitals/pharmacies; ambulances keep org_id via set null, so delete them first.
    await tx.delete(s.ambulances).where(eq(s.ambulances.isDemo, true));
    await tx.delete(s.organizations).where(eq(s.organizations.isDemo, true));
    await tx.delete(s.profiles).where(like(s.profiles.userId, "demo-donor-%"));
    await tx.delete(s.profiles).where(like(s.profiles.userId, "demo-doctor-%")); // cascades doctors, affiliations, sessions, bookings

    const hospitalIds: string[] = [];
    for (const h of data.hospitals) {
      const [org] = await tx.insert(s.organizations).values({
        name: h.name, nameBn: h.nameBn, type: h.type, address: h.address, phone: h.phone,
        lat: h.lat, lng: h.lng, verifiedAt: new Date(), isDemo: true,
      }).returning({ id: s.organizations.id });
      hospitalIds.push(org.id);
      await tx.insert(s.hospitals).values({
        orgId: org.id, accreditation: h.accreditation, ratingAvg: h.rating, ratingCount: h.ratingCount,
        specialties: h.specialties, bedsTotal: h.bedsTotal, bedsFree: h.bedsFree, icuTotal: h.icuTotal,
        icuFree: h.icuFree, capacityUpdatedAt: new Date(), emergency: h.emergency, freeServices: h.freeServices ?? null,
      });
    }

    for (const p of data.pharmacies) {
      const [org] = await tx.insert(s.organizations).values({
        name: p.name, type: p.type, address: p.address, phone: p.phone, lat: p.lat, lng: p.lng,
        verifiedAt: new Date(), isDemo: true,
      }).returning({ id: s.organizations.id });
      await tx.insert(s.pharmacies).values({
        orgId: org.id, licenseNo: p.licenseNo, openHours: p.openHours, is24h: p.is24h, categories: p.categories,
      });
    }

    // Phase 7: generic medicine list (kept across runs), stock for each demo pharmacy, blood banks, drives.
    await tx.insert(s.medicines).values(data.MEDICINES.map((m) => ({ genericName: m.genericName, strength: m.strength, form: m.form, category: m.category }))).onConflictDoNothing();
    const meds = await tx.select({ id: s.medicines.id, genericName: s.medicines.genericName, strength: s.medicines.strength, form: s.medicines.form }).from(s.medicines);
    const medId = (j: number) => meds.find((m) => m.genericName === data.MEDICINES[j].genericName && m.strength === data.MEDICINES[j].strength && m.form === data.MEDICINES[j].form)!.id;
    const pharmacyOrgs = await tx.select({ id: s.pharmacies.orgId }).from(s.pharmacies)
      .innerJoin(s.organizations, eq(s.organizations.id, s.pharmacies.orgId)).where(eq(s.organizations.isDemo, true)).orderBy(s.organizations.name);
    for (const [i, ph] of pharmacyOrgs.entries()) {
      const stock = data.pharmacyStock(i);
      if (stock.length) await tx.insert(s.medicineInventory).values(stock.map((x) => ({ pharmacyId: ph.id, medicineId: medId(x.medicineIndex), onHand: x.onHand, priceBdt: String(x.price) })));
    }
    const bankIds: string[] = [];
    for (const b of data.bloodBanks) {
      const [org] = await tx.insert(s.organizations).values({
        name: b.name, nameBn: b.nameBn, type: "blood_bank", address: b.address, phone: b.phone, lat: b.lat, lng: b.lng, verifiedAt: new Date(), isDemo: true,
      }).returning({ id: s.organizations.id });
      bankIds.push(org.id);
      await tx.insert(s.bloodInventory).values(Object.entries(b.units).map(([g, units]) => ({ bankId: org.id, bloodGroup: g as (typeof s.bloodInventory.$inferInsert)["bloodGroup"], units })));
    }
    await tx.insert(s.donationDrives).values(data.drives().map((d) => ({ orgId: bankIds[d.bank], title: d.title, startsAt: d.startsAt, address: d.address, isDemo: true })));

    await tx.insert(s.ambulances).values(data.ambulances.map(({ hospitalIndex, ...a }) => ({
      ...a, orgId: hospitalIds[hospitalIndex], isDemo: true,
    })));

    await tx.insert(s.profiles).values(data.donors.map((d) => ({
      userId: d.userId, fullName: d.fullName, area: d.area, isDemo: true,
    })));
    await tx.insert(s.userRoles).values(data.donors.map((d) => ({ userId: d.userId, role: "donor" as const })));
    await tx.insert(s.bloodDonors).values(data.donors.map((d) => ({
      userId: d.userId, bloodGroup: d.bloodGroup, area: d.area, lat: d.lat, lng: d.lng,
      lastDonationAt: d.lastDonationAt, available: d.available, contactConsent: d.contactConsent,
    })));
  });

  await db.transaction(async (tx) => {
    const hospitalOrgs = await tx.select({ id: s.organizations.id, name: s.organizations.name }).from(s.organizations)
      .where(eq(s.organizations.isDemo, true));
    const orgIdOf = (i: number) => hospitalOrgs.find((o) => o.name === data.hospitals[i].name)!.id;
    for (const d of data.doctorSeed()) {
      await tx.insert(s.profiles).values({ userId: d.userId, fullName: d.fullName, area: "Mirpur", isDemo: true });
      await tx.insert(s.userRoles).values({ userId: d.userId, role: "doctor" });
      await tx.insert(s.doctors).values({
        userId: d.userId, bmdcRegNo: d.bmdcRegNo, specialty: d.specialty, qualifications: d.qualifications,
        feeBdt: d.feeBdt, bio: d.bio, verifiedAt: new Date(),
      });
      for (const a of d.affiliations) {
        const [aff] = await tx.insert(s.doctorAffiliations).values({ doctorId: d.userId, orgId: orgIdOf(a.hospitalIndex) })
          .returning({ id: s.doctorAffiliations.id });
        if (a.sessions.length) await tx.insert(s.doctorSessions).values(a.sessions.map((x) => ({ ...x, affiliationId: aff.id })));
      }
    }
  });

  const counts = await pool.query(`
    select
      (select count(*) from hospitals h join organizations o on o.id = h.org_id where o.is_demo) as hospitals,
      (select count(*) from organizations where is_demo and type = 'gov_hospital') as gov,
      (select count(*) from organizations where is_demo and type = 'private_hospital') as private,
      (select count(*) from organizations where is_demo and type = 'ngo_hospital') as ngo,
      (select count(*) from pharmacies p join organizations o on o.id = p.org_id where o.is_demo) as pharmacies,
      (select count(*) from ambulances where is_demo) as ambulances,
      (select count(*) from blood_donors) as donors,
      (select count(*) from doctors where user_id like 'demo-doctor-%') as doctors,
      (select count(*) from doctor_sessions where starts_at > now()) as upcoming_sessions`);
  console.log("seeded:", counts.rows[0]);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
export {}; // module scope, so `main` does not clash with other scripts
