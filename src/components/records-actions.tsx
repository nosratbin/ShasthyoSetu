"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KIND_LABEL } from "./records-view";

const field = "flex flex-col gap-2 min-w-0 font-semibold";

/** Upload form (multipart). Extra fields, such as the hospital's Health ID box, go in children. */
export function ReportUpload({ endpoint, children }: { endpoint: string; children?: ReactNode }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    setPending(true);
    setError("");
    try {
      const res = await fetch(endpoint, { method: "POST", body: new FormData(el) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Upload failed (${res.status})`);
      toast.success("Report uploaded");
      el.reset();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-5 rounded-2xl border border-hairline p-6 sm:grid-cols-2">
      {children}
      <label className={`${field} sm:col-span-2`}>Title
        <Input name="title" required maxLength={120} placeholder="e.g. Blood test, March" className="h-11 text-base font-normal" />
      </label>
      <label className={field}>Type
        <select name="kind" defaultValue="lab" className="h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal">
          {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className={field}>File <span className="text-sm font-normal text-muted-foreground">PDF, JPG or PNG, up to 4 MB</span>
        <input name="file" type="file" required accept="application/pdf,image/png,image/jpeg" className="min-h-11 text-base font-normal file:mr-3 file:rounded-full file:border-0 file:bg-secondary file:px-4 file:py-2" />
      </label>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">{pending ? "Uploading…" : "Upload"}</Button>
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
    </form>
  );
}

/** Asks the server for a short-lived download link, then opens it in a new tab. */
export function OpenFile({ endpoint, label = "Open file" }: { endpoint: string; label?: string }) {
  const [pending, setPending] = useState(false);
  const open = async () => {
    const tab = window.open("", "_blank"); // opened before the await so popup blockers allow it
    setPending(true);
    try {
      const res = await fetch(endpoint, { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Could not open (${res.status})`);
      if (tab) tab.location.href = body.url;
      else window.location.assign(body.url);
    } catch (e) {
      tab?.close();
      toast.error((e as Error).message);
    } finally {
      setPending(false);
    }
  };
  return <Button type="button" variant="outline" onClick={open} disabled={pending} className="h-11 rounded-full px-5">{pending ? "Opening…" : label}</Button>;
}

/** Patient asks for an AI summary in Bangla or English. */
export function Summarize({ reportId, has }: { reportId: string; has: string[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const run = async (lang: "bn" | "en") => {
    setPending(lang);
    try {
      const res = await fetch(`/api/v1/records/reports/${reportId}/summary`, {
        method: "POST", body: JSON.stringify({ lang }), headers: { "Content-Type": "application/json" },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Failed (${res.status})`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  };
  return (
    <div className="flex flex-wrap gap-3">
      {(["bn", "en"] as const).map((l) => (
        <Button key={l} type="button" onClick={() => run(l)} disabled={!!pending} className="h-11 rounded-full px-5">
          {pending === l ? "Reading the report…" : `${has.includes(l) ? "Redo" : "Explain"} in ${l === "bn" ? "বাংলা" : "English"}`}
        </Button>
      ))}
    </div>
  );
}

type Item = { medicineName: string; dose: string; frequency: string; days: number };
const blank: Item = { medicineName: "", dose: "", frequency: "", days: 7 };

/** Doctor writes a visit note and prescription while consent is active. */
export function WriteRecord({ grantId }: { grantId: string }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const set = (i: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const form = new FormData(el);
    setPending(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/doctor/patients/${grantId}/records`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: String(form.get("notes") ?? ""), diagnosisText: String(form.get("diagnosisText") ?? ""),
          advice: String(form.get("advice") ?? ""), items,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Could not save (${res.status})`);
      toast.success("Saved to the patient's records");
      setItems([]);
      el.reset();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  };
  const input = "h-11 text-base font-normal";
  return (
    <form onSubmit={submit} className="grid gap-5 rounded-2xl border border-hairline p-6">
      <label className={field}>Visit notes
        <textarea name="notes" rows={4} maxLength={4000} className="rounded-lg border border-input bg-background p-3 text-base font-normal" />
      </label>
      <label className={field}>Assessment <span className="text-sm font-normal text-muted-foreground">Shown to the patient</span>
        <Input name="diagnosisText" maxLength={500} className={input} />
      </label>
      <fieldset className="grid gap-3">
        <legend className="font-semibold">Medicines</legend>
        {items.map((it, i) => (
          <div key={i} className="grid gap-2 rounded-xl bg-secondary p-3 sm:grid-cols-[2fr_1fr_1fr_5rem_auto]">
            <Input aria-label="Medicine" placeholder="Medicine" required maxLength={120} value={it.medicineName} onChange={(e) => set(i, { medicineName: e.target.value })} className={input} />
            <Input aria-label="Dose" placeholder="Dose, e.g. 500 mg" required maxLength={60} value={it.dose} onChange={(e) => set(i, { dose: e.target.value })} className={input} />
            <Input aria-label="How often" placeholder="e.g. 1+0+1" required maxLength={60} value={it.frequency} onChange={(e) => set(i, { frequency: e.target.value })} className={input} />
            <Input aria-label="Days" type="number" min={1} max={365} required value={it.days} onChange={(e) => set(i, { days: Number(e.target.value) })} className={input} />
            <Button type="button" variant="ghost" onClick={() => setItems(items.filter((_, j) => j !== i))} className="h-11">Remove</Button>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setItems([...items, blank])} className="h-11 w-fit rounded-full px-5">Add medicine</Button>
      </fieldset>
      <label className={field}>Advice
        <textarea name="advice" rows={3} maxLength={2000} className="rounded-lg border border-input bg-background p-3 text-base font-normal" />
      </label>
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">{pending ? "Saving…" : "Save record"}</Button>
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
    </form>
  );
}
