"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SessionForm({ affiliations }: { affiliations: { id: string; orgName: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (form: FormData) => {
    setBusy(true); setError("");
    const res = await fetch("/api/v1/doctor/sessions", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(form)),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(body.error ?? "Could not add the session"); return; }
    toast.success("Session added");
    router.refresh();
  };
  const field = "flex flex-col gap-2 min-w-0 font-semibold";
  const select = "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal";
  return (
    <form action={submit} className="mt-6 grid gap-4 rounded-2xl border border-hairline p-6 sm:grid-cols-2">
      <p className="text-lg font-semibold sm:col-span-2">Add a session <span className="font-normal text-muted-foreground">(Dhaka time)</span></p>
      <label className={field}>Hospital
        <select name="affiliationId" className={select}>{affiliations.map((a) => <option key={a.id} value={a.id}>{a.orgName}</option>)}</select>
      </label>
      <label className={field}>Type
        <select name="mode" className={select}><option value="in_person">In person</option><option value="tele">Video call</option></select>
      </label>
      <label className={field}>Date<Input name="date" type="date" required className="h-11 text-base font-normal" /></label>
      <label className={field}>Patients (serials)<Input name="capacity" type="number" min={1} max={200} defaultValue={20} required className="h-11 text-base font-normal" /></label>
      <label className={field}>Starts<Input name="start" type="time" defaultValue="17:00" required className="h-11 text-base font-normal" /></label>
      <label className={field}>Ends<Input name="end" type="time" defaultValue="20:00" required className="h-11 text-base font-normal" /></label>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={busy} className="h-11 rounded-full px-6">{busy ? "Adding…" : "Add session"}</Button>
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
    </form>
  );
}
