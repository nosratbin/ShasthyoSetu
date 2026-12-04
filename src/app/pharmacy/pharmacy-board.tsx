"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiCall } from "@/lib/api-call";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { TimeAgo } from "@/components/time-ago";

type Stock = { id: string; onHand: number; held: number; priceBdt: string; updatedAt: Date; genericName: string; strength: string; form: string };
type Hold = { id: string; qty: number; expiresAt: Date; genericName: string; strength: string; form: string };

export function PharmacyBoard({ shops, shopId, stock, holds }: { shops: { id: string; name: string }[]; shopId: string; stock: Stock[]; holds: Hold[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const name = shops.find((s) => s.id === shopId)?.name;

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast.success(ok); router.refresh(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const save = (s: Stock, f: FormData) => act(s.id, () => apiCall(`/api/v1/pharmacy/stock/${s.id}`, "PATCH", {
    onHand: Number(f.get("onHand")), priceBdt: Number(f.get("priceBdt")),
  }), `${s.genericName} saved`);

  const shown = stock.filter((s) => s.genericName.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <>
      <h1 className="text-4xl">{name}</h1>
      {shops.length > 1 && (
        <nav aria-label="Your pharmacies" className="mt-4 flex flex-wrap gap-2">
          {shops.map((s) => (
            <Link key={s.id} href={`/pharmacy?org=${s.id}`} aria-current={s.id === shopId ? "page" : undefined}
              className="inline-flex min-h-11 items-center rounded-full border border-hairline px-4 aria-[current=page]:border-primary aria-[current=page]:bg-accent">{s.name}</Link>
          ))}
        </nav>
      )}

      <section className="mt-8">
        <h2 className="text-2xl">Waiting for pickup</h2>
        {!holds.length && <p className="mt-3 text-muted-foreground">No customer is holding anything right now.</p>}
        <ul className="mt-3 flex flex-col gap-3">
          {holds.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline p-4">
              <div>
                <p className="font-semibold">{h.qty} × {h.genericName} {h.strength} {h.form}</p>
                <p className="text-sm text-muted-foreground">Hold ends <TimeAgo at={h.expiresAt} /></p>
              </div>
              <Button className="h-11 rounded-full px-5" disabled={busy === h.id}
                onClick={() => act(h.id, () => apiCall(`/api/v1/pharmacy/holds/${h.id}/collect`, "POST"), "Marked collected; stock lowered")}>
                Customer collected
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-2xl">Stock</h2>
        <p className="mt-1 text-muted-foreground">What you report here is what patients see. Units on hold cannot be removed until the hold ends.</p>
        <label className="mt-4 flex max-w-sm flex-col gap-2 text-[15px] font-semibold">
          Filter
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Generic name" className="h-11 text-base" />
        </label>
        <ul className="mt-4 flex flex-col divide-y divide-hairline rounded-2xl border border-hairline">
          {shown.map((s) => (
            <li key={s.id}>
              <form action={(f) => save(s, f)} className="flex flex-wrap items-end gap-3 p-4">
                <div className="min-w-48 flex-1">
                  <p className="font-semibold">{s.genericName} {s.strength}</p>
                  <p className="text-sm text-muted-foreground">{s.form}{s.held ? ` · ${s.held} on hold` : ""} · updated <TimeAgo at={s.updatedAt} /></p>
                </div>
                <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
                  On shelf
                  <Input name="onHand" type="number" min={s.held} defaultValue={s.onHand} required className="h-11 w-24 text-base" />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
                  Price ৳
                  <Input name="priceBdt" type="number" min={0} step="0.01" defaultValue={Number(s.priceBdt)} required className="h-11 w-28 text-base" />
                </label>
                <Button type="submit" variant="outline" className="h-11 rounded-full px-5" disabled={busy === s.id}>{busy === s.id ? "Saving…" : "Save"}</Button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
