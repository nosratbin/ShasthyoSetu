import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { ambulances, bloodDonors, hospitals, organizations, pharmacies, profiles } from "@/db/schema";
import { distanceKm, isOpenNow, rankHospitals, type HospitalFilters, type LatLng } from "./ranking";
import { MIRPUR10 } from "@/db/seed/mirpur10";

// Public directory reads. Only fields safe for anonymous visitors leave this file.

export const DEFAULT_CENTER: LatLng = MIRPUR10;

export async function listHospitals(from: LatLng = DEFAULT_CENTER, filters: HospitalFilters = {}) {
  const rows = await db
    .select({
      id: organizations.id, name: organizations.name, nameBn: organizations.nameBn, type: organizations.type,
      address: organizations.address, phone: organizations.phone, lat: organizations.lat, lng: organizations.lng,
      isDemo: organizations.isDemo, accreditation: hospitals.accreditation, ratingAvg: hospitals.ratingAvg,
      ratingCount: hospitals.ratingCount, specialties: hospitals.specialties, bedsTotal: hospitals.bedsTotal,
      bedsFree: hospitals.bedsFree, icuTotal: hospitals.icuTotal, icuFree: hospitals.icuFree,
      capacityUpdatedAt: hospitals.capacityUpdatedAt, emergency: hospitals.emergency, freeServices: hospitals.freeServices,
    })
    .from(hospitals)
    .innerJoin(organizations, eq(organizations.id, hospitals.orgId));
  return rankHospitals(rows.map((r) => ({ ...r, rating: Number(r.ratingAvg) })), from, filters);
}

export type HospitalListItem = Awaited<ReturnType<typeof listHospitals>>[number];

export async function listPharmacies(from: LatLng = DEFAULT_CENTER, f: { category?: string; openNow?: boolean } = {}) {
  const rows = await db
    .select({
      id: organizations.id, name: organizations.name, address: organizations.address, phone: organizations.phone,
      lat: organizations.lat, lng: organizations.lng, isDemo: organizations.isDemo, is24h: pharmacies.is24h,
      openHours: pharmacies.openHours, categories: pharmacies.categories,
    })
    .from(pharmacies)
    .innerJoin(organizations, eq(organizations.id, pharmacies.orgId))
    .where(f.category ? sql`${f.category} = any(${pharmacies.categories})` : undefined);
  const now = new Date();
  return rows
    .map((p) => ({ ...p, openNow: isOpenNow(p.openHours, p.is24h, now), distanceKm: Math.round(distanceKm(from, p) * 100) / 100 }))
    .filter((p) => !f.openNow || p.openNow)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export type PharmacyListItem = Awaited<ReturnType<typeof listPharmacies>>[number];

/** Fleet positions without driver name or phone. */
export async function listAmbulances() {
  return db
    .select({
      id: ambulances.id, regNo: ambulances.regNo, kind: ambulances.kind, status: ambulances.status,
      lat: ambulances.lat, lng: ambulances.lng, updatedAt: ambulances.locationUpdatedAt, isDemo: ambulances.isDemo,
    })
    .from(ambulances);
}

/** Donors by blood group and general area only: no names, phones or user ids (contact consent flow is Phase 7). */
export async function listDonors(f: { bloodGroup?: (typeof bloodDonors.$inferSelect)["bloodGroup"] } = {}) {
  return db
    .select({
      bloodGroup: bloodDonors.bloodGroup, area: bloodDonors.area, lat: bloodDonors.lat, lng: bloodDonors.lng,
      available: bloodDonors.available, lastDonationAt: bloodDonors.lastDonationAt, isDemo: profiles.isDemo,
    })
    .from(bloodDonors)
    .innerJoin(profiles, eq(profiles.userId, bloodDonors.userId))
    .where(and(f.bloodGroup ? eq(bloodDonors.bloodGroup, f.bloodGroup) : undefined));
}

export type DonorListItem = Awaited<ReturnType<typeof listDonors>>[number];
export const BLOOD_GROUPS = bloodDonors.bloodGroup.enumValues;
