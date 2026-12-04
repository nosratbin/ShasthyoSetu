"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDebouncedCallback } from "use-debounce";
import { toast } from "sonner";
import { Phone } from "lucide-react";
import type { MedicineHit } from "@/server/medicine";
import { apiCall } from "@/lib/api-call";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TimeAgo } from "@/components/time-ago";

type Hold = { id: string; qty: number; expiresAt: Date; genericName: string; strength: string; form: string; pharmacy: string; address: string; phone: string | null };

export function MedicineSearch({ q, results, holds, signedIn }: { q: string; results: MedicineHit[]; holds: Hold[]; signedIn: boolean }) {
  const router = useRouter();
  const [text, setText] = useState(q);
  const [busy, setBusy] = useState<string | null>(null);
  const go = useDebouncedCallback((v: string) => router.replace(v.trim() ? `/medicines?q=${encodeURIComponent(v.trim())}` : "/medicines"), 350);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast.success(ok); router.refresh(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  const reserve = (h: MedicineHit, form: FormData) => {
    if (!signedIn) return router.push(`/auth/sign-in?redirectTo=${encodeURIComponent(`/medicines?q=${encodeURIComponent(q)}`)}`);
    act(h.inventoryId, () => apiCall("/api/v1/medicine-holds", "POST", { inventoryId: h.inventoryId, qty: Number(form.get("qty")) }),
      `Held at ${h.pharmacy} for 2 hours`);
  };

  return (
    <>
      {holds.length > 0 && (
        <section className="mt-8 rounded-2xl border border-primary/30 bg-accent p-5">
          <h2 className="text-xl">Your holds</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {holds.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{h.qty} × {h.genericName} {h.strength} {h.form}</p>
                  <p className="text-sm text-muted-foreground">{h.pharmacy}, {h.address} · ends <TimeAgo at={h.expiresAt} /></p>
                </div>
                <Button variant="outline" className="h-11 rounded-full" disabled={busy === h.id}
                  onClick={() => act(h.id, () => apiCall(`/api/v1/medicine-holds/${h.id}/cancel`, "POST"), "Hold cancelled")}>Cancel hold</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <label className="mt-8 flex max-w-md flex-col gap-2 text-[15px] font-semibold">
        Generic name
        <Input value={text} onChange={(e) => { setText(e.target.value); go(e.target.value); }} autoFocus
          placeholder="e.g. Paracetamol or Metformin" className="h-11 text-base" />
      </label>

      {q.trim().length >= 2 && <p className="mt-6 text-muted-foreground">{results.length} result{results.length === 1 ? "" : "s"} for “{q}”, nearest first</p>}
      {q.trim().length >= 2 && !results.length && <p className="mt-4 text-lg">No pharmacy nearby lists this yet. Try the generic name, not the brand.</p>}

      <ul className="mt-3 grid gap-4 md:grid-cols-2">
        {results.map((h) => (
          <li key={h.inventoryId} className="flex flex-col gap-3 rounded-2xl border border-hairline p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{h.genericName} {h.strength}</p>
                <p className="text-muted-foreground">{h.form} · ৳{Number(h.priceBdt).toFixed(2)} each</p>
              </div>
              {h.available > 0
                ? <Badge className="shrink-0">{h.available} in stock</Badge>
                : <Badge variant="secondary" className="shrink-0">Out of stock</Badge>}
            </div>
            <div>
              <p className="font-semibold">{h.pharmacy}</p>
              <p className="text-sm text-muted-foreground">{h.address} · {h.distanceKm} km · {h.openNow ? "Open now" : "Closed now"}</p>
              <p className="text-sm text-muted-foreground">Stock reported <TimeAgo at={h.updatedAt} />. Call to confirm.</p>
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-3">
              {h.phone && <a href={`tel:${h.phone}`} className="inline-flex h-11 items-center gap-2 rounded-full border border-hairline px-4 font-semibold"><Phone className="size-4" aria-hidden /> Call</a>}
              {h.available > 0 && h.openNow && (
                <form action={(f) => reserve(h, f)} className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`qty-${h.inventoryId}`}>Quantity</label>
                  <select id={`qty-${h.inventoryId}`} name="qty" className="h-11 rounded-full border border-hairline bg-background px-3">
                    {Array.from({ length: Math.min(10, h.available) }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
                  </select>
                  <Button type="submit" className="h-11 rounded-full px-5" disabled={busy === h.inventoryId}>
                    {busy === h.inventoryId ? "Holding…" : "Hold for 2 hours"}
                  </Button>
                </form>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
