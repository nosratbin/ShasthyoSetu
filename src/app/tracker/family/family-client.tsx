"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}
const field = "flex flex-col gap-2 min-w-0 font-semibold";
const input = "h-11 text-base font-normal";

/** Small form that posts JSON built from its fields, shows errors inline and refreshes the page on success. */
function JsonForm({ url, build, children, submitLabel, onDone }: {
  url: string; build: (f: FormData) => unknown; children: React.ReactNode; submitLabel: string; onDone?: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    setPending(true);
    setError("");
    try {
      await call(url, { method: "POST", body: JSON.stringify(build(new FormData(el))) });
      el.reset();
      onDone?.();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-4 rounded-2xl border border-hairline p-6">
      {children}
      <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">{pending ? "Saving…" : submitLabel}</Button>
      {error && <p role="alert" className="w-full text-destructive">{error}</p>}
    </form>
  );
}

export function StartPregnancy() {
  return (
    <JsonForm url="/api/v1/tracker/pregnancy" build={(f) => ({ lmp: f.get("lmp") })} submitLabel="Start tracking">
      <label className={field}>First day of your last period<Input name="lmp" type="date" required className={input} /></label>
    </JsonForm>
  );
}

export function EndPregnancy() {
  const router = useRouter();
  const end = async () => {
    if (!confirm("Stop tracking this pregnancy?")) return;
    try {
      await call("/api/v1/tracker/pregnancy/end", { method: "POST" });
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return <Button variant="outline" onClick={end} className="h-11 rounded-full px-5">Stop tracking</Button>;
}

export function AddChild() {
  return (
    <JsonForm url="/api/v1/tracker/children" build={(f) => ({ name: f.get("name"), dob: f.get("dob") })} submitLabel="Add child">
      <label className={field}>Child&apos;s name<Input name="name" required maxLength={80} className={input} /></label>
      <label className={field}>Date of birth<Input name="dob" type="date" required className={input} /></label>
    </JsonForm>
  );
}

/** Mark a vaccine given (on a chosen date) or undo a mistaken entry. */
export function VaccineToggle({ childId, code, givenOn, today }: { childId: string; code: string; givenOn: string | null; today: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const run = async (init: RequestInit, url = `/api/v1/tracker/children/${childId}/vaccines`) => {
    setBusy(true);
    try {
      await call(url, init);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (givenOn) {
    return <Button variant="ghost" disabled={busy} onClick={() => run({ method: "DELETE" }, `/api/v1/tracker/children/${childId}/vaccines?code=${code}`)} className="h-11">Undo</Button>;
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Input type="date" aria-label="Date given" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={`${input} w-40`} />
      <Button disabled={busy} onClick={() => run({ method: "POST", body: JSON.stringify({ code, givenOn: date }) })} className="h-11 rounded-full px-4">Mark given</Button>
    </span>
  );
}
