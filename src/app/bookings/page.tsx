import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { myAppointments } from "@/server/booking";
import { formatSession } from "@/server/booking-rules";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "My bookings · ShasthyoSetu" };

const STATUS_LABEL: Record<string, string> = { booked: "Booked", cancelled: "Cancelled", completed: "Completed", no_show: "Missed" };
const PAY_LABEL: Record<string, string> = { pending: "Payment pending", paid: "Paid", failed: "Payment failed", refunded: "Refunded" };

export default function BookingsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-4xl">My bookings</h1>
        <Suspense fallback={<Skeleton className="mt-8 h-64 w-full rounded-2xl" />}>
          <List />
        </Suspense>
      </main>
    </>
  );
}

async function List() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const list = await myAppointments(user.id);
  if (!list.length) {
    return (
      <p className="mt-8 rounded-2xl border border-hairline p-6 text-lg">
        No bookings yet. <Link href="/doctors" className="font-semibold text-primary underline">Find a doctor</Link>
      </p>
    );
  }
  return (
    <ul className="mt-8 grid gap-4">
      {list.map((a) => (
        <li key={a.id}>
          <Link href={`/bookings/${a.id}`} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-hairline p-5 hover:border-primary">
            <div>
              <p className="text-lg font-semibold">{a.doctorName} <span className="font-normal text-muted-foreground">· {a.specialty}</span></p>
              <p>{formatSession(a.startsAt, a.endsAt)}</p>
              <p className="text-muted-foreground">{a.orgName} · Serial {a.serialNo}</p>
            </div>
            <div className="flex flex-col items-end gap-1 text-[15px]">
              <span className={`rounded-full px-3 py-1 font-semibold ${a.status === "booked" ? "bg-accent text-primary" : "bg-secondary text-muted-foreground"}`}>{STATUS_LABEL[a.status]}</span>
              {a.paymentStatus && <span className="text-muted-foreground">{PAY_LABEL[a.paymentStatus]}</span>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
