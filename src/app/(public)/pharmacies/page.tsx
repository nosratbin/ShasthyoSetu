import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { listPharmacies } from "@/server/directory";
import { DemoNotice } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PharmacyList } from "./pharmacy-list";

export const metadata: Metadata = { title: "Pharmacies near Mirpur-10 · ShasthyoSetu" };

export default function PharmaciesPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="text-4xl">Pharmacies near Mirpur-10</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
        Opening hours in Dhaka time, what each shop stocks, and how far it is. Medicine stock checks arrive in phase 7.
      </p>
      <div className="mt-6"><DemoNotice /></div>
      <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
        <PharmacyData />
      </Suspense>
    </main>
  );
}

async function PharmacyData() {
  await connection(); // open/closed depends on the current time
  const list = await listPharmacies();
  return <PharmacyList pharmacies={list} />;
}
