"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmergencyCard } from "@/components/emergency-card";

const field = "flex flex-col gap-2 min-w-0 font-semibold";
const input = "h-11 text-base font-normal";

/** Record a home visit by the patient's Health ID; an optional BP reading goes into the patient's tracker. */
export function VisitForm({ orgs }: { orgs: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [emergency, setEmergency] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    const sys = f.get("systolic"), dia = f.get("diastolic");
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/v1/chw/visits", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          healthId: f.get("healthId"), notes: f.get("notes"), referredOrgId: f.get("referredOrgId") || null,
          bp: sys && dia ? { systolic: Number(sys), diastolic: Number(dia) } : undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Could not save (${res.status})`);
      setEmergency(body.emergency);
      toast.success("Visit recorded");
      el.reset();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="grid gap-4">
      {emergency && <EmergencyCard />}
      <form onSubmit={submit} className="grid gap-5 rounded-2xl border border-hairline p-6 sm:grid-cols-2">
        <label className={`${field} sm:col-span-2`}>Patient&apos;s Health ID<Input name="healthId" required placeholder="SS-…" className={`${input} font-mono`} /></label>
        <label className={`${field} sm:col-span-2`}>What you found and advised
          <textarea name="notes" required rows={4} maxLength={2000} className="rounded-lg border border-input bg-background p-3 text-base font-normal" />
        </label>
        <label className={field}>BP top number <span className="text-sm font-normal text-muted-foreground">Optional</span><Input name="systolic" type="number" inputMode="numeric" min={50} max={300} className={input} /></label>
        <label className={field}>BP bottom number<Input name="diastolic" type="number" inputMode="numeric" min={20} max={200} className={input} /></label>
        <label className={`${field} sm:col-span-2`}>Refer to <span className="text-sm font-normal text-muted-foreground">Optional</span>
          <select name="referredOrgId" defaultValue="" className="h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal">
            <option value="">No referral</option>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-4 sm:col-span-2">
          <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">{pending ? "Saving…" : "Record visit"}</Button>
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </div>
      </form>
    </div>
  );
}
