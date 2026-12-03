import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { pool } from "@/db";
import { ambulanceFleetQuery, realtime, type AmbulanceRow } from "@/lib/realtime";
import { listDonors, listHospitals, listPharmacies } from "@/server/directory";
import { Skeleton } from "@/components/ui/skeleton";
import { MapClient } from "./map-client";

export const metadata: Metadata = { title: "Mirpur-10 health map · ShasthyoSetu" };

export default function MapPage() {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<Skeleton className="h-[calc(100dvh-4rem)] w-full rounded-none" />}>
        <MapData />
      </Suspense>
    </main>
  );
}

async function MapData() {
  await connection(); // capacity and fleet positions change; always read fresh
  const fleet = ambulanceFleetQuery();
  const [hospitals, pharmacies, donors, ambulances, sealedQuery] = await Promise.all([
    listHospitals(),
    listPharmacies(),
    listDonors(),
    // Same SQL as the live query so the first render and live updates have the same row shape.
    pool.query<AmbulanceRow>("SELECT id, reg_no, status, lat, lng, location_updated_at FROM ambulances").then((r) => r.rows),
    realtime.seal({ query: fleet }),
  ]);
  return (
    <MapClient
      key={sealedQuery.queryFingerprint}
      realtimeUrl={process.env.NEON_REALTIME_URL!}
      sealedQuery={sealedQuery}
      ambulances={ambulances}
      hospitals={hospitals}
      pharmacies={pharmacies}
      donors={donors}
    />
  );
}
