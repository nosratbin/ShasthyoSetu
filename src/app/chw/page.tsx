import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { myRecordedVisits, referralOrgs } from "@/server/tracker";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/components/records-view";
import { VisitForm } from "./chw-client";

export const metadata: Metadata = { title: "Home visits · ShasthyoSetu", robots: { index: false } };

export default function ChwPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-4xl">Home visits</h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Record a visit with the patient&apos;s Health ID. The patient sees your note in their tracker. You cannot open their records.
        </p>
        <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
          <Visits />
        </Suspense>
      </main>
    </>
  );
}

async function Visits() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  if (!user.roles.includes("chw")) {
    return <p className="mt-8 rounded-2xl border border-hairline p-6 text-lg">Home visits are for community health workers.</p>;
  }
  const [orgs, visits] = await Promise.all([referralOrgs(), myRecordedVisits(user)]);
  return (
    <>
      <div className="mt-8"><VisitForm orgs={orgs} /></div>
      <section aria-labelledby="mine-h" className="mt-12">
        <h2 id="mine-h" className="text-2xl">Visits you recorded</h2>
        {visits.length ? (
          <ul className="mt-4 grid gap-3">
            {visits.map((v) => (
              <li key={v.id} className="rounded-2xl border border-hairline p-5">
                <p className="font-semibold">{v.patientName} <span className="font-normal text-muted-foreground">· {formatDate(v.visitedAt)}</span></p>
                <p className="mt-1 whitespace-pre-line">{v.notes}</p>
                {v.referredTo && <p className="mt-1 text-muted-foreground">Referred to {v.referredTo}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 text-muted-foreground">No visits yet.</p>}
      </section>
    </>
  );
}
