import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { pool } from "@/db";
import { getCurrentUser } from "@/lib/auth/guard";
import { MY_TRIP_SQL, myTripQuery, realtime, type TripRow } from "@/lib/realtime";
import { SiteHeader } from "@/components/site-header";
import { EmergencyCard } from "@/components/emergency-card";
import { Skeleton } from "@/components/ui/skeleton";
import { SosClient } from "./sos-client";

export const metadata: Metadata = { title: "Emergency ambulance · ShasthyoSetu", robots: { index: false } };

export default function SosPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-4xl">Emergency ambulance</h1>
        <div className="mt-6"><EmergencyCard title="Need help right now? Call." /></div>
        <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
          <Sos />
        </Suspense>
      </main>
    </>
  );
}

async function Sos() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <p className="mt-8 text-lg">
        <Link href="/auth/sign-in" className="font-semibold text-primary underline">Sign in</Link> to request an ambulance.
      </p>
    );
  }
  if (!user.roles.includes("patient")) return <p className="mt-8 text-lg">Ambulance requests are made from a patient account.</p>;
  const [trip, sealedQuery] = await Promise.all([
    // Same SQL as the live query, so the first render and live rows have one shape.
    pool.query<TripRow>(MY_TRIP_SQL, [user.id]).then((r) => r.rows),
    realtime.seal({ query: myTripQuery(user.id) }),
  ]);
  return (
    <SosClient key={sealedQuery.queryFingerprint} realtimeUrl={process.env.NEON_REALTIME_URL!} userId={user.id} sealedQuery={sealedQuery} initialData={trip} />
  );
}
