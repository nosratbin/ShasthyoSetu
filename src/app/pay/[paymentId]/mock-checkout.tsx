"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function MockCheckout({ paymentId, appointmentId, status }: { paymentId: string; appointmentId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const finish = async (outcome: "success" | "fail") => {
    setBusy(true); setError("");
    const res = await fetch(`/api/v1/payments/${paymentId}/confirm`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outcome }),
    });
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "Payment failed"); setBusy(false); return; }
    router.push(`/bookings/${appointmentId}`);
  };

  if (status !== "pending") {
    return (
      <p className="mt-6">This payment is already {status}. <a href={`/bookings/${appointmentId}`} className="font-semibold text-primary underline">Back to booking</a></p>
    );
  }
  return (
    <div className="mt-6 grid gap-3">
      <Button onClick={() => finish("success")} disabled={busy} className="h-12 rounded-full text-base">Approve test payment</Button>
      <Button variant="outline" onClick={() => finish("fail")} disabled={busy} className="h-12 rounded-full text-base">Simulate a failed payment</Button>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}
