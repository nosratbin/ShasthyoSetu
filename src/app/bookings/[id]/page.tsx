import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser, HttpError } from "@/lib/auth/guard";
import { myAppointment } from "@/server/booking";
import { canCancel, formatSession, METHOD_LABEL, type Method } from "@/server/booking-rules";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingActions, PrintButton } from "./booking-actions";

export const metadata: Metadata = { title: "Booking · ShasthyoSetu" };

const DHAKA_DT = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });

export default function BookingPage({ params }: PageProps<"/bookings/[id]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <Link href="/bookings" className="text-primary underline-offset-4 hover:underline print:hidden">← My bookings</Link>
        <Suspense fallback={<Skeleton className="mt-6 h-96 w-full rounded-2xl" />}>
          <Booking params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function Booking({ params }: Pick<PageProps<"/bookings/[id]">, "params">) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  let a;
  try {
    a = await myAppointment(user.id, id);
  } catch (e) {
    if (e instanceof HttpError) notFound();
    throw e;
  }
  const p = a.payment;
  const paid = p?.status === "paid";

  return (
    <article className="mt-6">
      <p className="text-sm font-semibold text-primary">Serial {a.serialNo}</p>
      <h1 className="text-4xl">{a.doctorName}</h1>
      <p className="text-lg text-muted-foreground">{a.specialty}</p>

      <dl className="mt-6 grid gap-4 sm:grid-cols-2">
        <Item label="When (Dhaka time)" value={formatSession(a.startsAt, a.endsAt)} />
        <Item label="Where" value={a.mode === "tele" ? "Video call" : `${a.orgName}, ${a.address}`} />
        <Item label="Status" value={{ booked: "Booked", cancelled: "Cancelled", completed: "Completed", no_show: "Missed" }[a.status]} />
        <Item label="Fee" value={`৳${a.feeBdt}`} />
      </dl>
      {a.status === "booked" && (
        <p className="mt-4 text-muted-foreground">Arrive 15 minutes early and tell reception your serial number. Bring your Health Card QR.</p>
      )}

      {paid && (
        <section aria-labelledby="receipt-h" className="mt-8 rounded-2xl border-2 border-primary p-6">
          <h2 id="receipt-h" className="text-xl">Receipt</h2>
          <dl className="mt-3 grid gap-1 text-[15px]">
            <div className="flex justify-between gap-4"><dt>Receipt no.</dt><dd className="font-mono">{p.receiptNo}</dd></div>
            <div className="flex justify-between gap-4"><dt>Paid</dt><dd>৳{Number(p.amountBdt).toFixed(2)}</dd></div>
            <div className="flex justify-between gap-4"><dt>Method</dt><dd>{METHOD_LABEL[p.method as Method] ?? p.method} (simulated)</dd></div>
            <div className="flex justify-between gap-4"><dt>Reference</dt><dd className="font-mono">{p.providerRef}</dd></div>
            <div className="flex justify-between gap-4"><dt>Date</dt><dd>{p.paidAt ? DHAKA_DT.format(p.paidAt) : ""}</dd></div>
          </dl>
          <p className="mt-3 text-sm text-muted-foreground">Demo receipt. No real payment was taken.</p>
          <PrintButton />
        </section>
      )}
      {p?.status === "refunded" && (
        <p className="mt-8 rounded-2xl bg-secondary p-5">Your fee of ৳{Number(p.amountBdt).toFixed(2)} was refunded (simulated). Receipt {p.receiptNo}.</p>
      )}

      <BookingActions
        appointmentId={a.id}
        canCancel={canCancel(a.status, a.startsAt)}
        canPay={a.status === "booked" && !paid}
        pending={p?.status === "pending" ? { id: p.id, method: p.method } : null}
      />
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
