"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmergencyCard } from "@/components/emergency-card";

async function call<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}
const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true });
const field = "flex flex-col gap-2 min-w-0 font-semibold";
const input = "h-11 text-base font-normal";
const select = "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal";

export type Dose = { scheduleId: string; name: string; dose: string; at: string; status: "taken" | "skipped" | "missed" | "due" | "upcoming" };
const STATUS: Record<Dose["status"], { label: string; cls: string }> = {
  taken: { label: "Taken", cls: "bg-accent text-primary" },
  skipped: { label: "Skipped", cls: "bg-secondary text-muted-foreground" },
  missed: { label: "Missed", cls: "bg-destructive/10 text-destructive" },
  due: { label: "Due now", cls: "bg-primary text-primary-foreground" },
  upcoming: { label: "Later", cls: "bg-secondary text-muted-foreground" },
};

/** Today's doses. Browser reminders work only while this page is open; push reminders come in Phase 10 (Web Push). */
export function TodayDoses({ doses }: { doses: Dose[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [remind, setRemind] = useState(false);
  const notified = useRef(new Set<string>());

  useEffect(() => {
    if (!remind) return;
    const check = () => {
      const now = Date.now();
      for (const d of doses) {
        const key = `${d.scheduleId}|${d.at}`;
        if (d.status === "upcoming" || d.status === "due") {
          if (new Date(d.at).getTime() <= now && !notified.current.has(key)) {
            notified.current.add(key);
            new Notification("Time for your medicine", { body: `${d.name} ${d.dose}` });
          }
        }
      }
    };
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [remind, doses]);

  const enable = async () => {
    if (!("Notification" in window)) return toast.error("This browser cannot show reminders");
    if ((await Notification.requestPermission()) !== "granted") return toast.error("Reminders were not allowed in the browser");
    setRemind(true);
    toast.success("Reminders on while this page stays open");
  };

  const mark = async (d: Dose, status: "taken" | "skipped") => {
    setBusy(`${d.scheduleId}|${d.at}`);
    try {
      await call("/api/v1/tracker/doses", { method: "POST", body: JSON.stringify({ scheduleId: d.scheduleId, scheduledAt: d.at, status }) });
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!doses.length) return <p className="rounded-2xl border border-hairline p-6 text-muted-foreground">No doses today. Add a medicine below.</p>;
  return (
    <div className="grid gap-3">
      <ul className="divide-y divide-hairline rounded-2xl border border-hairline">
        {doses.map((d) => {
          const key = `${d.scheduleId}|${d.at}`;
          const s = STATUS[d.status];
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="text-lg font-semibold tabular-nums">{TIME.format(new Date(d.at))} <span className="font-normal">· {d.name} {d.dose}</span></p>
                <span className={`mt-1 inline-block rounded-full px-3 py-1 text-sm font-semibold ${s.cls}`}>{s.label}</span>
              </div>
              {d.status !== "upcoming" && (
                <div className="flex gap-2">
                  <Button onClick={() => mark(d, "taken")} disabled={busy === key || d.status === "taken"} className="h-11 rounded-full px-5">Taken</Button>
                  <Button variant="outline" onClick={() => mark(d, "skipped")} disabled={busy === key || d.status === "skipped"} className="h-11 rounded-full px-5">Skip</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!remind && (
        <p className="text-muted-foreground">
          <Button variant="outline" onClick={enable} className="mr-3 h-11 rounded-full px-5">Remind me</Button>
          Browser reminders work only while this page is open.
        </p>
      )}
    </div>
  );
}

export function AddMedicine() {
  const router = useRouter();
  const [times, setTimes] = useState(["08:00"]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    setPending(true);
    setError("");
    try {
      await call("/api/v1/tracker/medications", {
        method: "POST",
        body: JSON.stringify({ name: f.get("name"), dose: f.get("dose"), times, endDate: f.get("endDate") || null }),
      });
      toast.success("Medicine added");
      el.reset();
      setTimes(["08:00"]);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-5 rounded-2xl border border-hairline p-6 sm:grid-cols-2">
      <label className={field}>Medicine<Input name="name" required maxLength={120} placeholder="e.g. Metformin" className={input} /></label>
      <label className={field}>Dose<Input name="dose" required maxLength={60} placeholder="e.g. 500 mg" className={input} /></label>
      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="font-semibold">Times each day</legend>
        <div className="flex flex-wrap items-center gap-2">
          {times.map((t, i) => (
            <span key={i} className="flex items-center gap-1">
              <Input type="time" aria-label={`Time ${i + 1}`} required value={t} onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))} className={`${input} w-36`} />
              {times.length > 1 && <Button type="button" variant="ghost" onClick={() => setTimes(times.filter((_, j) => j !== i))} className="h-11" aria-label={`Remove time ${i + 1}`}>✕</Button>}
            </span>
          ))}
          {times.length < 6 && <Button type="button" variant="outline" onClick={() => setTimes([...times, "20:00"])} className="h-11 rounded-full px-4">Add time</Button>}
        </div>
      </fieldset>
      <label className={field}>Last day <span className="text-sm font-normal text-muted-foreground">Leave empty if ongoing</span>
        <Input name="endDate" type="date" className={input} />
      </label>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">{pending ? "Adding…" : "Add medicine"}</Button>
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
    </form>
  );
}

export function StopMedicine({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const stop = async () => {
    if (!confirm(`Stop ${name} from today? Its history is kept.`)) return;
    setBusy(true);
    try {
      await call(`/api/v1/tracker/medications/${id}/stop`, { method: "POST" });
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return <Button variant="outline" onClick={stop} disabled={busy} className="h-11 rounded-full px-5">Stop</Button>;
}

const MOODS = ["Very low", "Low", "Okay", "Good", "Very good"];

export function HealthLogForm() {
  const router = useRouter();
  const [kind, setKind] = useState<"bp" | "glucose" | "weight" | "mood" | "symptom">("bp");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [emergency, setEmergency] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    const num = (k: string) => (f.get(k) === "" || f.get(k) == null ? undefined : Number(f.get(k)));
    const value = {
      bp: { systolic: num("systolic"), diastolic: num("diastolic"), pulse: num("pulse") },
      glucose: { mmol: num("mmol"), context: f.get("context") },
      weight: { kg: num("kg") },
      mood: { score: num("score"), note: String(f.get("note") ?? "") || undefined },
      symptom: { text: f.get("text"), severity: num("severity") },
    }[kind];
    setPending(true);
    setError("");
    try {
      const r = await call<{ emergency: boolean }>("/api/v1/tracker/logs", { method: "POST", body: JSON.stringify({ kind, value }) });
      setEmergency(r.emergency);
      toast.success("Saved");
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
        <label className={`${field} sm:col-span-2`}>What are you logging?
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={select}>
            <option value="bp">Blood pressure</option><option value="glucose">Blood sugar</option><option value="weight">Weight</option>
            <option value="mood">Mood</option><option value="symptom">Symptom</option>
          </select>
        </label>
        {kind === "bp" && <>
          <label className={field}>Top number (systolic)<Input name="systolic" type="number" inputMode="numeric" required min={50} max={300} className={input} /></label>
          <label className={field}>Bottom number (diastolic)<Input name="diastolic" type="number" inputMode="numeric" required min={20} max={200} className={input} /></label>
          <label className={field}>Pulse <span className="text-sm font-normal text-muted-foreground">Optional</span><Input name="pulse" type="number" inputMode="numeric" min={20} max={250} className={input} /></label>
        </>}
        {kind === "glucose" && <>
          <label className={field}>Blood sugar (mmol/L)<Input name="mmol" type="number" inputMode="decimal" step="0.1" required min={0.5} max={40} className={input} /></label>
          <label className={field}>When
            <select name="context" defaultValue="fasting" className={select}>
              <option value="fasting">Fasting</option><option value="after_meal">After a meal</option><option value="random">Any time</option>
            </select>
          </label>
        </>}
        {kind === "weight" && <label className={field}>Weight (kg)<Input name="kg" type="number" inputMode="decimal" step="0.1" required min={0.5} max={350} className={input} /></label>}
        {kind === "mood" && <>
          <label className={field}>How do you feel?
            <select name="score" defaultValue="3" className={select}>{MOODS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
          </label>
          <label className={field}>Note <span className="text-sm font-normal text-muted-foreground">Optional</span><Input name="note" maxLength={300} className={input} /></label>
        </>}
        {kind === "symptom" && <>
          <label className={`${field} sm:col-span-2`}>What do you feel?<Input name="text" required maxLength={300} placeholder="e.g. headache since morning" className={input} /></label>
          <label className={field}>How bad
            <select name="severity" defaultValue="1" className={select}><option value="1">Mild</option><option value="2">Moderate</option><option value="3">Severe</option></select>
          </label>
        </>}
        <div className="flex items-center gap-4 sm:col-span-2">
          <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">{pending ? "Saving…" : "Save"}</Button>
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </div>
      </form>
    </div>
  );
}

type Point = Record<string, number | string>;
const LINES: Record<string, { key: string; name: string; color: string }[]> = {
  bp: [{ key: "systolic", name: "Top (systolic)", color: "#006a4e" }, { key: "diastolic", name: "Bottom (diastolic)", color: "#c98a1b" }],
  glucose: [{ key: "mmol", name: "Blood sugar (mmol/L)", color: "#006a4e" }],
  weight: [{ key: "kg", name: "Weight (kg)", color: "#006a4e" }],
};

/** Readings over time. Trends only: no "normal" bands are drawn, because targets differ per person. */
export function Trend({ kind, data }: { kind: "bp" | "glucose" | "weight"; data: Point[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label={`${kind} readings over time`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ left: 0, right: 16, top: 8 }}>
          <CartesianGrid stroke="#dce6e1" vertical={false} />
          <XAxis dataKey="day" tick={{ fontSize: 13 }} />
          <YAxis tick={{ fontSize: 13 }} width={40} domain={["auto", "auto"]} />
          <Tooltip />
          <Legend />
          {LINES[kind].map((l) => <Line key={l.key} type="monotone" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
