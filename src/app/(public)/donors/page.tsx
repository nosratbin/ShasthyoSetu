import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { BLOOD_GROUPS, listDonors } from "@/server/directory";
import { DemoNotice } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Blood donors near Mirpur-10 · ShasthyoSetu" };

export default function DonorsPage({ searchParams }: PageProps<"/donors">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="text-4xl">Blood donors near Mirpur-10</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
        Volunteer donors by blood group and general area. Names and phone numbers are never shown: requests to donors
        go through ShasthyoSetu and the donor decides whether to share contact details (phase 7).
      </p>
      <div className="mt-6"><DemoNotice>In a real emergency call a blood bank or 999.</DemoNotice></div>
      <Suspense fallback={<Skeleton className="mt-8 h-64 w-full rounded-2xl" />}>
        <DonorData searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function DonorData({ searchParams }: Pick<PageProps<"/donors">, "searchParams">) {
  await connection();
  const raw = (await searchParams).group;
  const group = BLOOD_GROUPS.find((g) => g === raw);
  const donors = await listDonors({ bloodGroup: group });
  const chip = (active: boolean) =>
    `inline-flex min-h-11 min-w-14 items-center justify-center rounded-full border px-4 font-semibold ${active ? "border-primary bg-accent text-primary" : "border-hairline"}`;

  return (
    <>
      <nav aria-label="Blood group" className="mt-8 flex flex-wrap gap-2">
        <Link href="/donors" aria-current={!group ? "page" : undefined} className={chip(!group)}>All</Link>
        {BLOOD_GROUPS.map((g) => (
          <Link key={g} href={`/donors?group=${encodeURIComponent(g)}`} aria-current={group === g ? "page" : undefined} className={chip(group === g)}>{g}</Link>
        ))}
      </nav>
      <p className="mt-6 text-muted-foreground">{donors.length} donor{donors.length === 1 ? "" : "s"}{group ? ` with ${group}` : ""}</p>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {donors.map((d, i) => (
          <li key={i} className="flex items-center gap-4 rounded-2xl border border-hairline p-5">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-red-50 text-xl font-semibold text-destructive">{d.bloodGroup}</span>
            <div>
              <p className="font-semibold">{d.area}</p>
              <p className={d.available ? "text-primary" : "text-muted-foreground"}>{d.available ? "Available to donate" : "Not available now"}</p>
              {d.lastDonationAt && <p className="text-sm text-muted-foreground">Last donated {d.lastDonationAt}</p>}
            </div>
          </li>
        ))}
      </ul>
      {!donors.length && <p className="mt-6 text-lg">No donor with this group nearby yet.</p>}
    </>
  );
}
