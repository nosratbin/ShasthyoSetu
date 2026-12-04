import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth/guard";
import { bloodAvailability, driveOrgs, listDrives, myBloodRequests } from "@/server/blood";
import { listHospitals } from "@/server/directory";
import { BLOOD_GROUPS, isRequestOpen } from "@/server/network-rules";
import { Skeleton } from "@/components/ui/skeleton";
import { TimeAgo } from "@/components/time-ago";
import { BloodRequests } from "./blood-requests";

export const metadata: Metadata = { title: "Blood · ShasthyoSetu" };

export default function BloodPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="text-4xl">Blood</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
        Units at blood banks near Mirpur-10, upcoming donation drives, and requests to volunteer donors. Donors share their
        number only if they say yes.
      </p>
      <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
        <Content />
      </Suspense>
    </main>
  );
}

const dhaka = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Asia/Dhaka", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function Content() {
  await connection();
  const user = await getCurrentUser();
  const [banks, drives, hospitals, mine, orgs] = await Promise.all([
    bloodAvailability(), listDrives(), user ? listHospitals() : [], user ? myBloodRequests(user.id) : [], user ? driveOrgs(user.id) : [],
  ]);
  const staffHospitals = hospitals.filter((h) => orgs.some((o) => o.id === h.id)).map((h) => ({ id: h.id, name: h.name }));
  return (
    <>
      <section className="mt-8">
        <h2 className="text-2xl">Blood banks</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {banks.map((b) => (
            <article key={b.id} className="rounded-2xl border border-hairline p-5">
              <p className="text-lg font-semibold">{b.name}</p>
              <p className="text-sm text-muted-foreground">{b.address}</p>
              <dl className="mt-4 grid grid-cols-4 gap-2">
                {BLOOD_GROUPS.map((g) => (
                  <div key={g} className="rounded-xl bg-muted/60 p-2 text-center">
                    <dt className="text-sm font-semibold text-destructive">{g}</dt>
                    <dd className="text-xl font-semibold tabular-nums">{b.units[g] ?? 0}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-muted-foreground">
                Units reported <TimeAgo at={b.updatedAt} />. {b.phone ? <>Call <a href={`tel:${b.phone}`} className="font-semibold text-primary underline">{b.phone}</a> to confirm.</> : "Call to confirm."}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl">Ask donors for blood</h2>
        {user ? (
          <BloodRequests hospitals={hospitals.map((h) => ({ id: h.id, name: h.name }))} staffHospitals={staffHospitals}
            requests={mine.map((r) => ({ ...r, open: isRequestOpen(r) }))} />
        ) : (
          <p className="mt-3 text-lg"><Link href="/auth/sign-in?redirectTo=%2Fblood" className="font-semibold text-primary underline">Sign in</Link> to post a request. Matching donors are asked; you see the number of anyone who says yes.</p>
        )}
        <p className="mt-4"><Link href="/donor" className="font-semibold text-primary underline">Become a donor</Link> · <Link href="/donors" className="font-semibold text-primary underline">Donors by area</Link></p>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl">Donation drives</h2>
        {!drives.length && <p className="mt-3 text-muted-foreground">No drive is planned yet.</p>}
        <ul className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {drives.map((d) => (
            <li key={d.id} className="rounded-2xl border border-hairline p-5">
              <p className="font-semibold">{d.title}</p>
              <p className="mt-1 text-primary">{dhaka(d.startsAt)}</p>
              <p className="text-sm text-muted-foreground">{d.address}</p>
              <p className="text-sm text-muted-foreground">By {d.org}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
