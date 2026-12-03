import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { listHospitals } from "@/server/directory";
import { DemoNotice } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { IcuChart } from "./icu-chart";
import { TimeAgo } from "@/components/time-ago";

export const metadata: Metadata = { title: "ICU beds near Mirpur-10 · ShasthyoSetu" };

const TYPE = { gov_hospital: "Government", private_hospital: "Private", ngo_hospital: "NGO" } as Record<string, string>;

export default function IcuPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="text-4xl">ICU beds near Mirpur-10</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
        Free ICU beds as last reported by each hospital. Numbers change quickly: always call before you go.
      </p>
      <div className="mt-6"><DemoNotice /></div>
      <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
        <IcuData />
      </Suspense>
    </main>
  );
}

async function IcuData() {
  await connection();
  const list = (await listHospitals()).sort((a, b) => b.icuFree - a.icuFree || a.distanceKm - b.distanceKm);
  const free = list.reduce((s, h) => s + h.icuFree, 0);
  const total = list.reduce((s, h) => s + h.icuTotal, 0);

  return (
    <>
      <dl className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Stat label="ICU beds free" value={`${free}`} />
        <Stat label="ICU beds in total" value={`${total}`} />
        <Stat label="Hospitals with a free ICU bed" value={`${list.filter((h) => h.icuFree > 0).length} of ${list.length}`} />
      </dl>

      <section aria-labelledby="chart-h" className="mt-10 rounded-2xl border border-hairline p-4 sm:p-6">
        <h2 id="chart-h" className="text-xl">Free and occupied ICU beds by hospital</h2>
        <IcuChart data={list.map((h) => ({ name: h.name.replace(/ Hospital$/, ""), free: h.icuFree, occupied: h.icuTotal - h.icuFree }))} />
      </section>

      <ul className="mt-10 grid gap-4 md:grid-cols-2">
        {list.map((h) => (
          <li key={h.id} className="rounded-2xl border border-hairline p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{h.name}</p>
                <p className="text-muted-foreground">{TYPE[h.type] ?? h.type} · {h.distanceKm} km from Mirpur-10</p>
              </div>
              <p className={`shrink-0 rounded-full px-3 py-1 font-semibold ${h.icuFree ? "bg-accent text-primary" : "bg-red-50 text-destructive"}`}>
                {h.icuFree ? `${h.icuFree} ICU free` : "ICU full"}
              </p>
            </div>
            <p className="mt-3">ICU {h.icuFree}/{h.icuTotal} free · General beds {h.bedsFree}/{h.bedsTotal} free</p>
            <p className="mt-1 text-sm text-muted-foreground">Reported <TimeAgo at={h.capacityUpdatedAt} /></p>
            {h.phone && (
              <a href={`tel:${h.phone.replace(/[\s-]/g, "")}`} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-semibold text-primary-foreground">
                Call {h.phone}
              </a>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-secondary p-5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold text-ink-deep">{value}</dd>
    </div>
  );
}
