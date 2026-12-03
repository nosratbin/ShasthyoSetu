import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import { doctorProfile } from "@/server/booking";
import { formatSession } from "@/server/booking-rules";
import { Skeleton } from "@/components/ui/skeleton";
import { BookForm } from "./book-form";

export const metadata: Metadata = { title: "Doctor · ShasthyoSetu" };

export default function DoctorProfilePage({ params }: PageProps<"/doctors/[id]">) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
      <Link href="/doctors" className="text-primary underline-offset-4 hover:underline">← All doctors</Link>
      <Suspense fallback={<Skeleton className="mt-6 h-96 w-full rounded-2xl" />}>
        <Profile params={params} />
      </Suspense>
    </main>
  );
}

async function Profile({ params }: Pick<PageProps<"/doctors/[id]">, "params">) {
  await connection(); // seats left change with every booking
  const { id } = await params;
  const d = await doctorProfile(id.slice(0, 100));
  if (!d) notFound();
  return (
    <article className="mt-6">
      <h1 className="text-4xl">{d.name}</h1>
      <p className="mt-1 text-lg text-muted-foreground">{d.specialty} · {d.qualifications}</p>
      <p className="mt-2 text-[15px]">
        BMDC reg. {d.bmdcRegNo}{d.verified ? " · verified" : " · not yet verified"}{d.isDemo ? " · fictional demo profile" : ""}
      </p>
      {d.bio && <p className="mt-4 max-w-2xl">{d.bio}</p>}
      <p className="mt-4 text-2xl font-semibold">৳{d.feeBdt} <span className="text-base font-normal text-muted-foreground">consultation fee</span></p>

      <section aria-labelledby="sessions-h" className="mt-10">
        <h2 id="sessions-h" className="text-xl">Choose a session</h2>
        {d.sessions.length ? (
          <BookForm sessions={d.sessions.map((s) => ({
            id: s.id, label: formatSession(s.startsAt, s.endsAt), place: `${s.orgName}, ${s.address}`,
            mode: s.mode, seatsLeft: s.seatsLeft,
          }))} />
        ) : <p className="mt-3 text-lg">No sessions in the next 30 days.</p>}
      </section>
    </article>
  );
}
