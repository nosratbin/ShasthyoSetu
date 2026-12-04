import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/guard";
import { myHolds, searchMedicine } from "@/server/medicine";
import { Skeleton } from "@/components/ui/skeleton";
import { MedicineSearch } from "./medicine-search";

export const metadata: Metadata = { title: "Find a medicine · ShasthyoSetu" };

export default function MedicinesPage({ searchParams }: PageProps<"/medicines">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="text-4xl">Find a medicine</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
        Search by generic name. Stock is what each pharmacy last reported: call to confirm, or hold it for 2 hours while you go.
      </p>
      <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Results({ searchParams }: Pick<PageProps<"/medicines">, "searchParams">) {
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw : "";
  const [user, results] = await Promise.all([getCurrentUser(), searchMedicine(q)]);
  const holds = user ? (await myHolds(user.id)).filter((h) => h.status === "held" && h.expiresAt > new Date()) : [];
  return <MedicineSearch q={q} results={results} holds={holds} signedIn={!!user} />;
}
