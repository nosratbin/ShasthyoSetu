"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const METHODS = [
  { id: "bkash", label: "bKash" }, { id: "nagad", label: "Nagad" }, { id: "card", label: "Card" },
  { id: "banglaqr", label: "Bangla QR" }, { id: "cash", label: "Cash at the counter" },
] as const;

async function post(url: string, body?: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
}

export function BookingActions({ appointmentId, canCancel, canPay, pending }: {
  appointmentId: string; canCancel: boolean; canPay: boolean; pending: { id: string; method: string } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const pay = async (form: FormData) => {
    setBusy(true);
    try {
      const p = await post(`/api/v1/appointments/${appointmentId}/payments`, { method: form.get("method") });
      if (p.checkoutUrl) router.push(p.checkoutUrl);
      else { toast.success("Pay the fee at the hospital counter."); router.refresh(); setBusy(false); }
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!confirm("Cancel this booking? A paid fee is refunded.")) return;
    setBusy(true);
    try {
      const r = await post(`/api/v1/appointments/${appointmentId}/cancel`);
      toast.success(r.refunded ? "Cancelled. Your fee was refunded." : "Booking cancelled.");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-8 grid gap-6 print:hidden">
      {pending?.method === "cash" && (
        <p className="rounded-2xl bg-accent p-5 text-lg">Pay the fee in cash at the hospital counter. You can still choose to pay online below.</p>
      )}
      {pending && pending.method !== "cash" && (
        <p className="rounded-2xl bg-accent p-5 text-lg">
          A payment is waiting. <a href={`/pay/${pending.id}`} className="font-semibold text-primary underline">Continue payment</a>
        </p>
      )}
      {canPay && (
        <form action={pay} className="rounded-2xl border border-hairline p-6">
          <fieldset>
            <legend className="text-xl">Pay the fee</legend>
            <p className="mt-1 text-sm text-muted-foreground">All methods are simulated in this demo. No real money moves.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {METHODS.map((m, i) => (
                <label key={m.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-hairline px-4 has-checked:border-primary has-checked:bg-accent">
                  <input type="radio" name="method" value={m.id} defaultChecked={i === 0} className="size-5" /> {m.label}
                </label>
              ))}
            </div>
          </fieldset>
          <Button type="submit" disabled={busy} className="mt-5 h-12 rounded-full px-8 text-base">Continue</Button>
        </form>
      )}
      {canCancel && (
        <Button variant="outline" onClick={cancel} disabled={busy} className="h-11 w-fit rounded-full px-6">Cancel booking</Button>
      )}
    </div>
  );
}

export function PrintButton() {
  return <Button variant="outline" onClick={() => window.print()} className="mt-4 h-11 rounded-full px-5 print:hidden">Print receipt</Button>;
}
