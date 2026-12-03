import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser, HttpError } from "@/lib/auth/guard";
import { clientIp, readSummary } from "@/server/consent";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { TimeAgo } from "@/components/time-ago";

export const metadata: Metadata = { title: "Patient summary · ShasthyoSetu", robots: { index: false } };

export default function PatientSummaryPage({ params }: PageProps<"/doctor/[grantId]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <Link href="/doctor" className="text-primary underline-offset-4 hover:underline">← My patients</Link>
        <Suspense fallback={<Skeleton className="mt-6 h-72 w-full rounded-2xl" />}>
          <Summary params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function Summary({ params }: Pick<PageProps<"/doctor/[grantId]">, "params">) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const { grantId } = await params;
  if (!z.uuid().safeParse(grantId).success) return <Denied />;
  let s;
  try {
    s = await readSummary(user, grantId, clientIp(await headers())); // checks consent and writes the access log
  } catch (e) {
    if (e instanceof HttpError) return <Denied />;
    throw e;
  }
  const list = (items: string[]) => (items.length ? items.join(", ") : "None recorded");
  return (
    <article className="mt-6">
      <h1 className="text-4xl">{s.name}</h1>
      <p className="mt-1 font-mono text-muted-foreground">{s.healthId}</p>
      <p className="mt-2 text-sm text-muted-foreground">
        Shared with you by the patient · access ends <TimeAgo at={s.accessEndsAt} />. This view is recorded in the patient&apos;s access history.
      </p>
      <dl className="mt-8 grid gap-4 sm:grid-cols-2">
        <Item label="Age" value={s.age != null ? `${s.age} years` : "Not recorded"} />
        <Item label="Sex" value={s.sex ?? "Not recorded"} />
        <Item label="Blood group" value={s.bloodGroup ?? "Not recorded"} />
        <Item label="Allergies" value={list(s.allergies)} />
        <Item label="Long-term conditions" value={list(s.chronicConditions)} />
        <Item label="Current medicines" value={list(s.currentMedicines)} />
      </dl>
      <p className="mt-8 rounded-xl bg-secondary p-4 text-muted-foreground">Reports and prescriptions arrive in phase 4.</p>
    </article>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-hairline p-5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold">{value}</dd>
    </div>
  );
}

function Denied() {
  return (
    <p role="alert" className="mt-6 rounded-2xl border border-hairline p-6 text-lg">
      You do not have access to this patient now. Access may have ended or been removed. Ask reception to request consent again.
    </p>
  );
}
