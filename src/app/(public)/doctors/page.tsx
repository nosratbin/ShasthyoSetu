import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { listDoctors, listSpecialties } from "@/server/booking";
import { DemoNotice } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Find a doctor · ShasthyoSetu" };

const DHAKA_DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

export default function DoctorsPage({ searchParams }: PageProps<"/doctors">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="text-4xl">Find a doctor</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted-foreground">Book a serial for a doctor&apos;s chamber near Mirpur-10 and pay the fee online or at the counter.</p>
      <div className="mt-6"><DemoNotice>Payments are simulated: no real money moves.</DemoNotice></div>
      <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function List({ searchParams }: Pick<PageProps<"/doctors">, "searchParams">) {
  await connection();
  const raw = (await searchParams).specialty;
  const specialties = await listSpecialties();
  const specialty = specialties.find((s) => s === raw);
  const doctors = await listDoctors({ specialty });
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center rounded-full border px-4 text-[15px] ${active ? "border-primary bg-accent font-semibold text-primary" : "border-hairline"}`;

  return (
    <>
      <nav aria-label="Specialty" className="mt-8 flex flex-wrap gap-2">
        <Link href="/doctors" aria-current={!specialty ? "page" : undefined} className={chip(!specialty)}>All</Link>
        {specialties.map((s) => (
          <Link key={s} href={`/doctors?specialty=${encodeURIComponent(s)}`} aria-current={specialty === s ? "page" : undefined} className={chip(specialty === s)}>{s}</Link>
        ))}
      </nav>
      <p className="mt-6 text-muted-foreground">{doctors.length} doctor{doctors.length === 1 ? "" : "s"}</p>
      <ul className="mt-3 grid gap-4 md:grid-cols-2">
        {doctors.map((d) => (
          <li key={d.id}>
            <Link href={`/doctors/${d.id}`} className="block h-full rounded-2xl border border-hairline p-5 hover:border-primary">
              <p className="text-lg font-semibold">{d.name}</p>
              <p className="text-muted-foreground">{d.specialty} · {d.qualifications}</p>
              <p className="mt-2">{d.hospitals.map((h) => h.name).join(" · ")}</p>
              <p className="mt-3 flex flex-wrap gap-x-4 text-[15px]">
                <span><b>৳{d.feeBdt}</b> fee</span>
                <span className="text-muted-foreground">{d.nextSession ? `Next: ${DHAKA_DAY.format(d.nextSession)}` : "No upcoming sessions"}</span>
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
