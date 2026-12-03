"use client";
import { useState } from "react";
import { parseAsBoolean, parseAsString, useQueryStates } from "nuqs";
import { useDebouncedCallback } from "use-debounce";
import type { PharmacyListItem } from "@/server/directory";
import { Input } from "@/components/ui/input";

const pill = "min-h-11 rounded-full border border-hairline px-4 text-[15px] aria-pressed:border-primary aria-pressed:bg-accent";

export function PharmacyList({ pharmacies }: { pharmacies: PharmacyListItem[] }) {
  const [f, setF] = useQueryStates({
    q: parseAsString.withDefault(""),
    category: parseAsString,
    open: parseAsBoolean.withDefault(false),
  });
  const [text, setText] = useState(f.q);
  const saveQ = useDebouncedCallback((q: string) => setF({ q: q || null }), 300);

  const categories = [...new Set(pharmacies.flatMap((p) => p.categories))].sort();
  const needle = f.q.trim().toLowerCase();
  const shown = pharmacies.filter((p) =>
    (!needle || `${p.name} ${p.address}`.toLowerCase().includes(needle)) &&
    (!f.category || p.categories.includes(f.category)) &&
    (!f.open || p.openNow));

  return (
    <>
      <div className="mt-8 flex flex-col gap-4">
        <label className="flex max-w-md flex-col gap-2 text-[15px] font-semibold">
          Search by name or area
          <Input value={text} onChange={(e) => { setText(e.target.value); saveQ(e.target.value); }}
            placeholder="e.g. Shefa or Kazipara" className="h-11 text-base" />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filters">
          <button type="button" aria-pressed={f.open} onClick={() => setF({ open: !f.open || null })} className={pill}>Open now</button>
          <button type="button" aria-pressed={!f.category} onClick={() => setF({ category: null })} className={pill}>All categories</button>
          {categories.map((c) => (
            <button key={c} type="button" aria-pressed={f.category === c} onClick={() => setF({ category: f.category === c ? null : c })} className={pill}>{c}</button>
          ))}
        </div>
      </div>

      <p className="mt-6 text-muted-foreground" aria-live="polite">{shown.length} of {pharmacies.length} pharmacies</p>
      <ul className="mt-3 grid gap-4 md:grid-cols-2">
        {shown.map((p) => (
          <li key={p.id} className="rounded-2xl border border-hairline p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{p.name}</p>
                <p className="text-muted-foreground">{p.address} · {p.distanceKm} km</p>
              </div>
              <p className={`shrink-0 rounded-full px-3 py-1 font-semibold ${p.openNow ? "bg-accent text-primary" : "bg-secondary text-muted-foreground"}`}>
                {p.is24h ? "Open 24 h" : p.openNow ? "Open now" : "Closed"}
              </p>
            </div>
            <p className="mt-3 text-[15px]">{p.categories.join(" · ")}</p>
            {p.phone && (
              <a href={`tel:${p.phone.replace(/[\s-]/g, "")}`} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-semibold text-primary-foreground">
                Call {p.phone}
              </a>
            )}
          </li>
        ))}
      </ul>
      {!shown.length && <p className="mt-6 text-lg">No pharmacy matches. Try removing a filter.</p>}
    </>
  );
}
