import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { myChildren, myPregnancy } from "@/server/tracker";
import { dhakaDate } from "@/server/tracker-rules";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/components/records-view";
import { AddChild, EndPregnancy, StartPregnancy, VaccineToggle } from "./family-client";

export const metadata: Metadata = { title: "Pregnancy and child vaccines · ShasthyoSetu", robots: { index: false } };

export default function FamilyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <Link href="/tracker" className="text-primary underline-offset-4 hover:underline">← My health tracker</Link>
        <h1 className="mt-4 text-4xl">Pregnancy and child vaccines</h1>
        <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
          <Family />
        </Suspense>
      </main>
    </>
  );
}

const STATUS = { given: "bg-accent text-primary", due: "bg-primary text-primary-foreground", upcoming: "bg-secondary text-muted-foreground" } as const;

async function Family() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const [pregnancy, kids] = await Promise.all([myPregnancy(user.id), myChildren(user.id)]);
  const today = dhakaDate(new Date());
  return (
    <>
      <section aria-labelledby="preg-h" className="mt-10">
        <h2 id="preg-h" className="text-2xl">Pregnancy</h2>
        {pregnancy ? (
          <div className="mt-4 grid gap-4 rounded-2xl border border-hairline p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-3xl font-semibold tabular-nums">{pregnancy.weeks} weeks {pregnancy.days} days</p>
                <p className="text-lg">Due date about <b>{formatDate(pregnancy.dueDate)}</b> · trimester {pregnancy.trimester}</p>
              </div>
              <EndPregnancy />
            </div>
            {pregnancy.nextContacts.length > 0 && (
              <div>
                <p className="font-semibold">Antenatal check-ups ahead</p>
                <ul className="mt-2 grid gap-1">
                  {pregnancy.nextContacts.map((c) => <li key={c.week} className="tabular-nums">Week {c.week} · around {formatDate(c.date)}</li>)}
                </ul>
                <p className="mt-2 text-sm text-muted-foreground">Based on WHO&apos;s advice of 8 antenatal contacts. Your doctor or health worker may plan different dates.</p>
              </div>
            )}
            <p className="rounded-xl bg-secondary p-4">
              Bleeding, severe headache, blurred vision, fits, fever or the baby moving less are danger signs: go to a hospital or call <a href="tel:999" className="font-semibold text-destructive underline">999</a> now.
            </p>
          </div>
        ) : (
          <div className="mt-4"><StartPregnancy /></div>
        )}
      </section>

      <section aria-labelledby="kids-h" className="mt-12">
        <h2 id="kids-h" className="text-2xl">Children&apos;s vaccines</h2>
        <p className="mt-1 text-muted-foreground">A guide to the Bangladesh EPI schedule. Your child&apos;s EPI card and health worker have the final say.</p>
        {kids.map((k) => (
          <div key={k.id} className="mt-6 rounded-2xl border border-hairline p-6">
            <p className="text-lg font-semibold">{k.name} <span className="font-normal text-muted-foreground">· born {formatDate(k.dob)}</span></p>
            <ul className="mt-4 divide-y divide-hairline">
              {k.vaccines.map((v) => (
                <li key={v.code} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{v.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {v.givenOn ? `Given ${formatDate(v.givenOn)}` : `${v.status === "due" ? "Due since" : "Due"} ${formatDate(v.date)}`}
                      {v.note && ` · ${v.note}`}
                    </p>
                  </div>
                  <span className="flex flex-wrap items-center gap-3">
                    <span className={`rounded-full px-3 py-1 text-sm font-semibold ${STATUS[v.status]}`}>{{ given: "Given", due: "Due", upcoming: "Later" }[v.status]}</span>
                    <VaccineToggle childId={k.id} code={v.code} givenOn={v.givenOn} today={today} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="mt-6"><AddChild /></div>
      </section>
    </>
  );
}
