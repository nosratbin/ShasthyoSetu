"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateCapacity, type CapacityState } from "./capacity-actions";

type Props = { orgId: string; name: string; bedsFree: number; bedsTotal: number; icuFree: number; icuTotal: number; reported: string };

export function CapacityForm(h: Props) {
  const [state, action, pending] = useActionState<CapacityState, FormData>(updateCapacity, {});
  return (
    <form action={action} className="rounded-2xl border border-hairline p-6">
      <p className="text-lg font-semibold">{h.name}</p>
      <p className="text-sm text-muted-foreground">Last reported {h.reported}</p>
      <input type="hidden" name="orgId" value={h.orgId} />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-2 font-semibold">
          Free general beds (of {h.bedsTotal})
          <Input name="bedsFree" type="number" min={0} max={h.bedsTotal} defaultValue={h.bedsFree} required className="h-11 text-base" />
        </label>
        <label className="flex min-w-0 flex-col gap-2 font-semibold">
          Free ICU beds (of {h.icuTotal})
          <Input name="icuFree" type="number" min={0} max={h.icuTotal} defaultValue={h.icuFree} required className="h-11 text-base" />
        </label>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">{pending ? "Saving…" : "Save capacity"}</Button>
        <p role="status" className={state.error ? "text-destructive" : "text-primary"}>{state.error ?? state.ok}</p>
      </div>
    </form>
  );
}
