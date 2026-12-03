import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { HttpError } from "@/lib/auth/guard";
import { clientIp, emergencyView } from "@/server/consent";
import { Skeleton } from "@/components/ui/skeleton";

// Public emergency page opened from the patient's emergency QR. No sign-in, never indexed, every view logged.
export const metadata: Metadata = { title: "Emergency information · ShasthyoSetu", robots: { index: false, follow: false } };

export default function EmergencyPage({ params }: PageProps<"/e/[token]">) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap gap-3">
        <a href="tel:999" className="rounded-full bg-destructive px-6 py-3 text-lg font-semibold text-white">Call 999</a>
        <a href="tel:16263" className="rounded-full border border-hairline px-6 py-3 text-lg font-semibold">16263 Shasthyo Batayon</a>
      </div>
      <Suspense fallback={<Skeleton className="mt-6 h-72 w-full rounded-2xl" />}>
        <Info params={params} />
      </Suspense>
    </main>
  );
}

async function Info({ params }: Pick<PageProps<"/e/[token]">, "params">) {
  await connection();
  const { token } = await params;
  let info;
  try {
    info = await emergencyView(token, clientIp(await headers()));
  } catch (e) {
    if (e instanceof HttpError && e.status === 429) return <p role="alert" className="mt-6 text-lg">{e.message}</p>;
    throw e;
  }
  if (!info) return <p className="mt-6 text-lg">This emergency code is not valid. It may have been replaced by a newer card.</p>;
  const list = (items: string[]) => (items.length ? items.join(", ") : "None recorded");
  const tel = info.emergencyContactPhone?.replace(/[\s-]/g, "");
  return (
    <article className="mt-6">
      <p className="text-sm font-semibold text-destructive">EMERGENCY INFORMATION · জরুরি তথ্য</p>
      <h1 className="mt-1 text-4xl">{info.name}</h1>
      <dl className="mt-6 grid gap-4">
        <div className="rounded-2xl bg-red-50 p-5">
          <dt className="text-destructive">Blood group</dt>
          <dd className="text-4xl font-semibold text-destructive">{info.bloodGroup ?? "Unknown"}</dd>
        </div>
        <Row label="Allergies" value={list(info.allergies)} />
        <Row label="Long-term conditions" value={list(info.chronicConditions)} />
        <Row label="Current medicines" value={list(info.currentMedicines)} />
      </dl>
      {info.emergencyContactName && (
        <div className="mt-6 rounded-2xl border-2 border-primary p-5">
          <p className="text-muted-foreground">Emergency contact</p>
          <p className="text-xl font-semibold">{info.emergencyContactName}</p>
          {tel && <a href={`tel:${tel}`} className="mt-3 inline-flex min-h-12 items-center rounded-full bg-primary px-6 text-lg font-semibold text-primary-foreground">Call {info.emergencyContactPhone}</a>}
        </div>
      )}
      <p className="mt-6 text-sm text-muted-foreground">Shown by the patient&apos;s choice. This view was recorded and the patient can see it.</p>
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-hairline p-5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold">{value}</dd>
    </div>
  );
}
