"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiCall } from "@/lib/api-call";
import { BLOOD_GROUPS } from "@/server/network-rules";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { TimeAgo } from "@/components/time-ago";

const field = "flex flex-col gap-2 min-w-0 text-[15px] font-semibold";

export function BankUnits({ bankId, name, units, updatedAt }: { bankId: string; name: string; units: Partial<Record<string, number>>; updatedAt: Date | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const save = async (f: FormData) => {
    setBusy(true);
    try {
      // Only groups whose number changed are sent.
      const changed = BLOOD_GROUPS.filter((g) => Number(f.get(g)) !== (units[g] ?? 0));
      for (const g of changed) await apiCall("/api/v1/blood-bank/inventory", "PUT", { bankId, bloodGroup: g, units: Number(f.get(g)) });
      toast.success(changed.length ? "Units saved. The public blood page shows them now." : "Nothing changed");
      router.refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <form action={save} className="mt-8 rounded-2xl border border-hairline p-6">
      <p className="text-lg font-semibold">{name}</p>
      <p className="text-sm text-muted-foreground">Oldest figure reported <TimeAgo at={updatedAt} /></p>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {BLOOD_GROUPS.map((g) => (
          <label key={g} className={field}>
            <span className="text-destructive">{g}</span>
            <Input name={g} type="number" min={0} defaultValue={units[g] ?? 0} required className="h-11 text-base" />
          </label>
        ))}
      </div>
      <Button type="submit" className="mt-5 h-11 rounded-full px-6" disabled={busy}>{busy ? "Saving…" : "Save units"}</Button>
    </form>
  );
}

export function DriveForm({ orgs }: { orgs: { id: string; name: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const save = async (f: FormData) => {
    setBusy(true);
    try {
      await apiCall("/api/v1/drives", "POST", {
        orgId: f.get("orgId"), title: f.get("title"), address: f.get("address"),
        startsAt: new Date(String(f.get("startsAt"))).toISOString(),
      });
      toast.success("Drive announced on the blood page");
      router.refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <form action={save} className="mt-8 grid gap-4 rounded-2xl border border-hairline p-6 sm:grid-cols-2">
      <h2 className="text-xl sm:col-span-2">Announce a donation drive</h2>
      <label className={field}>
        Organised by
        <select name="orgId" className="h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base font-normal">
          {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>
      <label className={field}>
        Starts
        <Input name="startsAt" type="datetime-local" required className="h-11 text-base" />
      </label>
      <label className={field}>
        Title
        <Input name="title" required minLength={3} maxLength={100} placeholder="e.g. Friday blood drive" className="h-11 text-base" />
      </label>
      <label className={field}>
        Address
        <Input name="address" required minLength={3} maxLength={200} className="h-11 text-base" />
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" className="h-11 rounded-full px-6" disabled={busy}>{busy ? "Posting…" : "Announce drive"}</Button>
      </div>
    </form>
  );
}
