import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { medicineOverview, myHealthLogs, myVisits } from "@/server/tracker";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/components/records-view";
import { AddMedicine, HealthLogForm, StopMedicine, TodayDoses, Trend } from "./tracker-client";

export const metadata: Metadata = { title: "My health tracker · ShasthyoSetu", robots: { index: false } };

export default function TrackerPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-4xl">My health tracker</h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Medicines, readings and how you feel. Only you can see this. <Link href="/tracker/family" className="font-semibold text-primary underline">Pregnancy and child vaccines →</Link>
        </p>
        <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
          <Tracker />
        </Suspense>
      </main>
    </>
  );
}

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short" });
const MOOD = ["", "Very low", "Low", "Okay", "Good", "Very good"];
const SEVERITY = ["", "mild", "moderate", "severe"];
const pct = (p: number | null) => (p == null ? "—" : `${p}%`);

async function Tracker() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const [meds, logs, visits] = await Promise.all([medicineOverview(user.id), myHealthLogs(user.id, 90), myVisits(user.id)]);
  const series = (kind: string) => logs.filter((l) => l.kind === kind).reverse()
    .map((l) => ({ day: DAY.format(l.loggedAt), ...(l.value as Record<string, number>) }));
  const notes = logs.filter((l) => l.kind === "mood" || l.kind === "symptom").slice(0, 10);
  const active = meds.medicines.filter((m) => m.active);
  return (
    <>
      <section aria-labelledby="today-h" className="mt-10">
        <h2 id="today-h" className="text-2xl">Today&apos;s medicines</h2>
        <div className="mt-4"><TodayDoses doses={meds.today.map((d) => ({ ...d, at: d.at.toISOString() }))} /></div>
        <dl className="mt-4 grid grid-cols-2 gap-4">
          <div className="rounded-2xl border border-hairline p-5">
            <dt className="text-muted-foreground">Taken, last 7 days</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums">{pct(meds.adherence7.percent)}</dd>
            <dd className="text-sm text-muted-foreground">{meds.adherence7.taken} of {meds.adherence7.owed} doses</dd>
          </div>
          <div className="rounded-2xl border border-hairline p-5">
            <dt className="text-muted-foreground">Taken, last 30 days</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums">{pct(meds.adherence30.percent)}</dd>
            <dd className="text-sm text-muted-foreground">{meds.adherence30.taken} of {meds.adherence30.owed} doses</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="meds-h" className="mt-12">
        <h2 id="meds-h" className="text-2xl">My medicines</h2>
        {active.length > 0 && (
          <ul className="mt-4 grid gap-3">
            {active.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline p-5">
                <div>
                  <p className="text-lg font-semibold">{m.name} {m.dose}</p>
                  <p className="text-muted-foreground">{m.times.join(", ")} · since {formatDate(m.startDate)}{m.endDate && ` · until ${formatDate(m.endDate)}`}</p>
                </div>
                <StopMedicine id={m.id} name={m.name} />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4"><AddMedicine /></div>
      </section>

      <section aria-labelledby="log-h" className="mt-12">
        <h2 id="log-h" className="text-2xl">Log a reading or how you feel</h2>
        <div className="mt-4"><HealthLogForm /></div>
      </section>

      <section aria-labelledby="trend-h" className="mt-12">
        <h2 id="trend-h" className="text-2xl">Readings, last 90 days</h2>
        <p className="mt-1 text-muted-foreground">Your own numbers over time. Ask your doctor what your targets should be.</p>
        {(["bp", "glucose", "weight"] as const).map((k) => {
          const data = series(k);
          return data.length ? (
            <div key={k} className="mt-6">
              <h3 className="text-lg font-semibold">{{ bp: "Blood pressure", glucose: "Blood sugar", weight: "Weight" }[k]}</h3>
              <Trend kind={k} data={data} />
            </div>
          ) : null;
        })}
        {!logs.some((l) => ["bp", "glucose", "weight"].includes(l.kind)) && <p className="mt-4 text-muted-foreground">No readings yet.</p>}
      </section>

      {notes.length > 0 && (
        <section aria-labelledby="notes-h" className="mt-12">
          <h2 id="notes-h" className="text-2xl">Mood and symptoms</h2>
          <ul className="mt-4 divide-y divide-hairline rounded-2xl border border-hairline">
            {notes.map((n) => {
              const v = n.value as { score?: number; note?: string; text?: string; severity?: number };
              return (
                <li key={n.id} className="p-4">
                  {n.kind === "mood" ? <><b>Mood: {MOOD[v.score ?? 0]}</b>{v.note && ` · ${v.note}`}</> : <><b>{v.text}</b> · {SEVERITY[v.severity ?? 0]}</>}
                  <span className="block text-sm text-muted-foreground">{formatDate(n.loggedAt)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {visits.length > 0 && (
        <section aria-labelledby="visits-h" className="mt-12">
          <h2 id="visits-h" className="text-2xl">Home visits</h2>
          <ul className="mt-4 grid gap-3">
            {visits.map((v) => (
              <li key={v.id} className="rounded-2xl border border-hairline p-5">
                <p className="font-semibold">{v.chwName} <span className="font-normal text-muted-foreground">· {formatDate(v.visitedAt)}</span></p>
                <p className="mt-1 whitespace-pre-line">{v.notes}</p>
                {v.referredTo && <p className="mt-1 text-muted-foreground">Referred to {v.referredTo}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
