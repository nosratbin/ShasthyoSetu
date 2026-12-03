import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser, HttpError } from "@/lib/auth/guard";
import { myPayment } from "@/server/booking";
import { METHOD_LABEL, type Method } from "@/server/booking-rules";
import { Skeleton } from "@/components/ui/skeleton";
import { MockCheckout } from "./mock-checkout";

export const metadata: Metadata = { title: "Simulated payment · ShasthyoSetu", robots: { index: false } };

// Simulated gateway screen. It never asks for a wallet number, PIN or card details.
export default function PayPage({ params }: PageProps<"/pay/[paymentId]">) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-12">
      <Suspense fallback={<Skeleton className="h-80 w-full rounded-2xl" />}>
        <Checkout params={params} />
      </Suspense>
    </main>
  );
}

async function Checkout({ params }: Pick<PageProps<"/pay/[paymentId]">, "params">) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const { paymentId } = await params;
  if (!z.uuid().safeParse(paymentId).success) notFound();
  let p;
  try {
    p = await myPayment(user.id, paymentId);
  } catch (e) {
    if (e instanceof HttpError) notFound();
    throw e;
  }
  return (
    <div className="rounded-3xl border border-hairline p-6 shadow-sm">
      <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[15px] text-amber-950">
        <strong>Simulated payment.</strong> This is a ShasthyoSetu test screen, not {METHOD_LABEL[p.method as Method]}. No money moves and nothing is charged.
      </p>
      <h1 className="mt-6 text-2xl">Pay with {METHOD_LABEL[p.method as Method] ?? p.method}</h1>
      <dl className="mt-4 grid gap-2 text-[15px]">
        <div className="flex justify-between gap-4"><dt className="text-muted-foreground">To</dt><dd>{p.orgName}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted-foreground">For</dt><dd>{p.doctorName}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Reference</dt><dd className="font-mono">{p.providerRef}</dd></div>
      </dl>
      <p className="mt-4 text-4xl font-semibold">৳{Number(p.amountBdt).toFixed(2)}</p>
      <MockCheckout paymentId={p.id} appointmentId={p.appointmentId} status={p.status} />
    </div>
  );
}
