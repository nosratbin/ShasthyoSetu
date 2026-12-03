import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { pool } from "@/db";
import { getCurrentUser } from "@/lib/auth/guard";
import { PENDING_REQUESTS_SQL, pendingRequestsQuery, realtime, type PendingRequestRow } from "@/lib/realtime";
import { getMyCard, myAccessLog, myGrants, myNotifications } from "@/server/consent";
import { SiteHeader } from "@/components/site-header";
import { RealtimeRoot } from "@/components/realtime-root";
import { Skeleton } from "@/components/ui/skeleton";
import { CardEditor, GrantList, PendingRequests, RotateEmergencyToken } from "./card-client";
import { TimeAgo as When } from "@/components/time-ago";

export const metadata: Metadata = { title: "My Health Card · ShasthyoSetu" };

export default function CardPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
          <Card />
        </Suspense>
      </main>
    </>
  );
}

const ACTION: Record<string, string> = {
  checkin_lookup: "scanned your card at check-in (name and age only)",
  read: "opened your health summary",
  emergency_view: "opened your emergency page",
  "read:prescriptions": "opened your visit notes and prescriptions",
  list: "saw the list of your test reports",
  download: "opened one of your test reports",
  write: "added a visit note or prescription",
  report_upload: "added a test report to your file",
};

async function Card() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const card = await getMyCard(user.id);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const emergencyUrl = `${origin}/e/${card.emergencyToken}`;
  const svg = (text: string) => QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#073b29", light: "#ffffff" } });

  const [cardQr, emergencyQr, pending, sealedQuery, grants, log, inbox] = await Promise.all([
    svg(card.healthId),
    svg(emergencyUrl),
    // Same SQL as the live query, so first render and live rows have one shape.
    pool.query<PendingRequestRow>(PENDING_REQUESTS_SQL, [card.id]).then((r) => r.rows),
    realtime.seal({ query: pendingRequestsQuery(card.id) }),
    myGrants(user.id),
    myAccessLog(user.id),
    myNotifications(user.id),
  ]);

  return (
    <>
      <h1 className="text-4xl">My Health Card</h1>
      <p className="mt-2 text-lg text-muted-foreground">Show the card QR at hospital reception. Nobody can read your records unless you agree.</p>

      <RealtimeRoot url={process.env.NEON_REALTIME_URL!}>
        <PendingRequests key={sealedQuery.queryFingerprint} userId={user.id} sealedQuery={sealedQuery} initialData={pending} />
      </RealtimeRoot>

      <section aria-labelledby="card-h" className="mt-8 grid gap-6 rounded-3xl bg-ink-deep p-6 text-white sm:grid-cols-[1fr_auto] sm:p-8">
        <div>
          <h2 id="card-h" className="text-sm font-semibold text-white/70">ShasthyoSetu Health ID · স্বাস্থ্য সেতু</h2>
          <p className="mt-2 font-mono text-3xl tracking-wider">{card.healthId}</p>
          <p className="mt-4 text-2xl">{card.fullName}</p>
          <p className="text-white/80">
            {card.age != null ? `${card.age} years` : "Age not set"} · Blood group {card.bloodGroup ?? "not set"}
          </p>
        </div>
        <div className="w-44 rounded-2xl bg-white p-2" role="img" aria-label={`QR code for Health ID ${card.healthId}`}
          dangerouslySetInnerHTML={{ __html: cardQr }} />
      </section>

      <section aria-labelledby="emg-h" className="mt-8 grid gap-6 rounded-3xl border-2 border-destructive/40 p-6 sm:grid-cols-[1fr_auto]">
        <div>
          <h2 id="emg-h" className="text-xl">Emergency QR</h2>
          <p className="mt-2 text-muted-foreground">
            Print it or keep it on your phone lock screen. Anyone who scans it sees only your blood group, allergies, conditions,
            medicines and emergency contact — never your reports. Each view is logged.
          </p>
          <p className="mt-3 break-all text-sm"><a href={emergencyUrl} className="text-primary underline" target="_blank" rel="noreferrer">Preview emergency page</a></p>
          <RotateEmergencyToken />
        </div>
        <div className="w-40 rounded-2xl border border-hairline p-2" role="img" aria-label="Emergency QR code"
          dangerouslySetInnerHTML={{ __html: emergencyQr }} />
      </section>

      <section aria-labelledby="edit-h" className="mt-10">
        <h2 id="edit-h" className="text-xl">Emergency information</h2>
        <CardEditor card={{
          bloodGroup: card.bloodGroup, dob: card.dob, allergies: card.allergies, chronicConditions: card.chronicConditions,
          currentMedicines: card.currentMedicines, emergencyContactName: card.emergencyContactName, emergencyContactPhone: card.emergencyContactPhone,
        }} />
      </section>

      <section aria-labelledby="grants-h" className="mt-12">
        <h2 id="grants-h" className="text-xl">Who can see my records</h2>
        <GrantList grants={grants} />
      </section>

      <section aria-labelledby="inbox-h" className="mt-12">
        <h2 id="inbox-h" className="text-xl">Messages</h2>
        <p className="text-sm text-muted-foreground">SMS sending is simulated in this demo: codes appear here instead of on your phone.</p>
        <ul className="mt-3 grid gap-2">
          {inbox.map((n) => (
            <li key={n.id} className="rounded-xl border border-hairline p-4">
              <p className="font-semibold">{n.title} <span className="font-normal text-muted-foreground">· <When at={n.createdAt} /></span></p>
              <p className="mt-1">{n.body}</p>
            </li>
          ))}
          {!inbox.length && <li className="text-muted-foreground">No messages.</li>}
        </ul>
      </section>

      <section aria-labelledby="log-h" className="mt-12">
        <h2 id="log-h" className="text-xl">Access history</h2>
        <ul className="mt-3 divide-y divide-hairline rounded-xl border border-hairline">
          {log.map((l) => (
            <li key={l.id} className="p-4">
              <span className="font-semibold">{l.actorName ?? "Someone with your emergency QR"}</span> {ACTION[`${l.action}:${l.resource}`] ?? ACTION[l.action] ?? l.action}
              <span className="block text-sm text-muted-foreground"><When at={l.at} /></span>
            </li>
          ))}
          {!log.length && <li className="p-4 text-muted-foreground">Nobody has accessed your card yet.</li>}
        </ul>
      </section>
    </>
  );
}
