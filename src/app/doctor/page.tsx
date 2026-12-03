import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { myPatients } from "@/server/consent";
import { myAffiliations, mySessions } from "@/server/booking";
import { formatSession } from "@/server/booking-rules";
import { SessionForm } from "./session-form";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { TimeAgo } from "@/components/time-ago";

export const metadata: Metadata = { title: "My patients · ShasthyoSetu" };

export default function DoctorPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-4xl">My patients</h1>
        <p className="mt-2 text-lg text-muted-foreground">Patients who have allowed you to see their records. Access ends automatically.</p>
        <Suspense fallback={<Skeleton className="mt-8 h-48 w-full rounded-2xl" />}>
          <List />
        </Suspense>
        <Suspense fallback={<Skeleton className="mt-12 h-48 w-full rounded-2xl" />}>
          <Sessions />
        </Suspense>
      </main>
    </>
  );
}

async function List() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  if (!user.roles.includes("doctor")) return <p className="mt-8 text-lg">This page is for doctors.</p>;
  const patients = await myPatients(user.id);
  if (!patients.length) return <p className="mt-8 rounded-2xl border border-hairline p-6 text-lg">No patient has given you access right now.</p>;
  return (
    <ul className="mt-8 grid gap-4">
      {patients.map((p) => (
        <li key={p.grantId}>
          <Link href={`/doctor/${p.grantId}`} className="block rounded-2xl border border-hairline p-5 hover:border-primary">
            <p className="text-lg font-semibold">{p.patientName}</p>
            <p className="font-mono text-muted-foreground">{p.healthId}</p>
            <p className="mt-1 text-sm text-muted-foreground">{p.orgName} · access ends <TimeAgo at={p.endsAt} /></p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Sessions() {
  const user = await getCurrentUser();
  if (!user?.roles.includes("doctor")) return null;
  const [sessions, affiliations] = await Promise.all([mySessions(user.id), myAffiliations(user.id)]);
  return (
    <section id="sessions" aria-labelledby="sessions-h" className="mt-14">
      <h2 id="sessions-h" className="text-2xl">My chamber sessions</h2>
      <ul className="mt-4 grid gap-3">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline p-4">
            <div>
              <p className="font-semibold">{formatSession(s.startsAt, s.endsAt)}</p>
              <p className="text-muted-foreground">{s.mode === "tele" ? "Video call" : s.orgName}</p>
            </div>
            <p className="rounded-full bg-secondary px-3 py-1 font-semibold">{s.booked} / {s.capacity} booked</p>
          </li>
        ))}
        {!sessions.length && <li className="text-muted-foreground">No upcoming sessions.</li>}
      </ul>
      {affiliations.length ? <SessionForm affiliations={affiliations} /> : (
        <p className="mt-6 text-muted-foreground">You are not linked to a hospital yet, so you cannot add sessions.</p>
      )}
    </section>
  );
}
