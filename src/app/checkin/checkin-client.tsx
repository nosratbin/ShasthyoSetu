"use client";
import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReportUpload } from "@/components/records-actions";

type Org = { id: string; name: string };
type Patient = { cardId: string; healthId: string; name: string; age: number | null };
type Doctor = { id: string; name: string };
type Step =
  | { kind: "find" }
  | { kind: "found"; patient: Patient }
  | { kind: "waiting"; patient: Patient; requestId: string; doctorName: string; durationHours: number }
  | { kind: "done"; patient: Patient; status: "approved" | "denied" | "expired"; doctorName: string };

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}

const DURATIONS = [{ h: 4, label: "4 hours" }, { h: 24, label: "1 day" }, { h: 72, label: "3 days" }, { h: 168, label: "7 days" }];

export function CheckIn({ orgs, canUpload }: { orgs: Org[]; canUpload: boolean }) {
  const [orgId, setOrgId] = useState(orgs[0].id);
  const [step, setStep] = useState<Step>({ kind: "find" });
  const [error, setError] = useState("");
  const reset = () => { setStep({ kind: "find" }); setError(""); };

  return (
    <div className="mt-8 grid gap-6">
      {orgs.length > 1 && (
        <label className="flex min-w-0 flex-col gap-2 font-semibold">Hospital
          <select value={orgId} onChange={(e) => { setOrgId(e.target.value); reset(); }} className="h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal">
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
      )}
      {orgs.length === 1 && <p className="text-muted-foreground">Checking in at <b className="text-foreground">{orgs[0].name}</b></p>}

      {step.kind === "find" && <FindPatient orgId={orgId} onFound={(patient) => setStep({ kind: "found", patient })} />}
      {step.kind !== "find" && <PatientBadge p={step.patient} />}
      {step.kind === "found" && (
        <RequestAccess orgId={orgId} patient={step.patient}
          onSent={(r) => setStep({ kind: "waiting", patient: step.patient, ...r })} onCancel={reset} />
      )}
      {step.kind === "waiting" && (
        <WaitForConsent requestId={step.requestId} doctorName={step.doctorName}
          onDone={(status) => setStep({ kind: "done", patient: step.patient, status, doctorName: step.doctorName })} />
      )}
      {step.kind === "done" && (
        <div role="status" className={`rounded-2xl p-6 text-lg ${step.status === "approved" ? "bg-accent" : "bg-secondary"}`}>
          {step.status === "approved"
            ? <>Access approved. <b>{step.doctorName}</b> can now open this patient from their doctor page.</>
            : step.status === "denied" ? "The patient declined, or too many wrong codes were entered." : "The request expired. Start again."}
          <div><Button onClick={reset} className="mt-4 h-11 rounded-full px-6">Next patient</Button></div>
        </div>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Queue orgId={orgId} />
      {canUpload && (
        <section aria-labelledby="upload-h" className="grid gap-3">
          <h2 id="upload-h" className="text-2xl">Add a report to a patient&apos;s file</h2>
          <p className="text-muted-foreground">The patient sees it in their records. You cannot open their file afterwards.</p>
          <ReportUpload endpoint="/api/v1/checkin/reports">
            <input type="hidden" name="orgId" value={orgId} />
            <label className="flex min-w-0 flex-col gap-2 font-semibold sm:col-span-2">Patient&apos;s Health ID
              <Input name="healthId" required placeholder="SS-…" className="h-11 font-mono text-base font-normal" />
            </label>
          </ReportUpload>
        </section>
      )}
    </div>
  );
}

const PAY: Record<string, string> = { pending: "Payment pending", paid: "Paid", failed: "Payment failed", refunded: "Refunded" };
const DHAKA_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true });
type QueueRow = { id: string; serialNo: number; startsAt: string; doctorName: string; patientName: string; paymentStatus: string | null; paymentMethod: string | null };

/** Today's booked serials at this hospital (refreshes every 30 s). */
function Queue({ orgId }: { orgId: string }) {
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => call<{ queue: QueueRow[] }>(`/api/v1/checkin/queue?orgId=${orgId}`).then((r) => live && setRows(r.queue), () => {});
    load();
    const t = setInterval(load, 30_000);
    return () => { live = false; clearInterval(t); };
  }, [orgId]);
  return (
    <section id="queue" aria-labelledby="queue-h" className="mt-6">
      <h2 id="queue-h" className="text-2xl">Today&apos;s bookings</h2>
      {!rows ? <p className="mt-3 text-muted-foreground">Loading…</p> : !rows.length ? <p className="mt-3 text-muted-foreground">No bookings today.</p> : (
        <ul className="mt-3 divide-y divide-hairline rounded-2xl border border-hairline">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span><b className="mr-3 inline-block w-8 text-right text-lg">{r.serialNo}</b>{r.patientName}
                <span className="text-muted-foreground"> · {r.doctorName} · {DHAKA_TIME.format(new Date(r.startsAt))}</span></span>
              <span className="text-[15px] text-muted-foreground">
                {r.paymentStatus ? `${PAY[r.paymentStatus]}${r.paymentMethod === "cash" && r.paymentStatus === "pending" ? " (cash)" : ""}` : "Not paid yet"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PatientBadge({ p }: { p: Patient }) {
  return (
    <div className="rounded-2xl bg-ink-deep p-6 text-white">
      <p className="font-mono text-xl tracking-wider">{p.healthId}</p>
      <p className="mt-2 text-2xl">{p.name}</p>
      <p className="text-white/80">{p.age != null ? `${p.age} years` : "Age not recorded"}</p>
    </div>
  );
}

function FindPatient({ orgId, onFound }: { orgId: string; onFound: (p: Patient) => void }) {
  const [healthId, setHealthId] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  const lookup = async (id: string) => {
    setBusy(true); setError("");
    try {
      onFound(await call<Patient>("/api/v1/checkin/lookup", { method: "POST", body: JSON.stringify({ orgId, healthId: id }) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!scanning || !video.current) return;
    let controls: IScannerControls | undefined;
    let stopped = false;
    (async () => {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        controls = await new BrowserQRCodeReader().decodeFromVideoDevice(undefined, video.current!, (result) => {
          if (!result || stopped) return;
          stopped = true;
          controls?.stop();
          setScanning(false);
          setHealthId(result.getText());
          lookup(result.getText());
        });
        if (stopped) controls.stop();
      } catch {
        setError("Could not open the camera. Type the Health ID instead.");
        setScanning(false);
      }
    })();
    return () => { stopped = true; controls?.stop(); };
    // lookup is recreated each render; only the scanning flag should restart the camera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);

  return (
    <section aria-labelledby="find-h" className="rounded-2xl border border-hairline p-6">
      <h2 id="find-h" className="text-xl">Find the patient</h2>
      {scanning ? (
        <div className="mt-4">
          <video ref={video} className="aspect-square w-full max-w-sm rounded-xl bg-black object-cover" muted playsInline />
          <Button variant="outline" onClick={() => setScanning(false)} className="mt-3 h-11 rounded-full px-5">Stop camera</Button>
        </div>
      ) : (
        <Button onClick={() => setScanning(true)} className="mt-4 h-12 rounded-full px-6 text-base">Scan Health Card QR</Button>
      )}
      <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); lookup(healthId); }}>
        <label className="flex flex-1 flex-col gap-2 font-semibold">Or type the Health ID
          <Input value={healthId} onChange={(e) => setHealthId(e.target.value)} placeholder="SS-1234-5678-9012" inputMode="numeric"
            className="h-11 font-mono text-base font-normal" autoComplete="off" />
        </label>
        <Button type="submit" disabled={busy || healthId.length < 12} className="h-11 rounded-full px-6">{busy ? "Looking up…" : "Find"}</Button>
      </form>
      {error && <p role="alert" className="mt-3 text-destructive">{error}</p>}
    </section>
  );
}

function RequestAccess({ orgId, patient, onSent, onCancel }: {
  orgId: string; patient: Patient; onCancel: () => void;
  onSent: (r: { requestId: string; doctorName: string; durationHours: number }) => void;
}) {
  const [doctors, setDoctors] = useState<Doctor[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call<{ doctors: Doctor[] }>(`/api/v1/checkin/doctors?orgId=${orgId}`).then((r) => setDoctors(r.doctors), (e) => setError(e.message));
  }, [orgId]);

  const send = async (form: FormData) => {
    setBusy(true); setError("");
    try {
      const r = await call<{ requestId: string; doctorName: string; durationHours: number }>("/api/v1/checkin/requests", {
        method: "POST",
        body: JSON.stringify({
          orgId, cardId: patient.cardId, doctorId: form.get("doctorId"),
          scopes: form.getAll("scopes"), durationHours: Number(form.get("durationHours")),
        }),
      });
      onSent(r);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (!doctors) return <p className="text-muted-foreground">{error || "Loading doctors…"}</p>;
  if (!doctors.length) return <p className="rounded-2xl border border-hairline p-6">No doctors are linked to this hospital yet.</p>;
  return (
    <form action={send} className="grid gap-5 rounded-2xl border border-hairline p-6">
      <h2 className="text-xl">Ask the patient for access</h2>
      <label className="flex min-w-0 flex-col gap-2 font-semibold">Treating doctor
        <select name="doctorId" required className="h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal">
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="font-semibold">What the doctor may see</legend>
        <label className="mt-2 flex min-h-11 items-center gap-3"><input type="checkbox" name="scopes" value="summary" defaultChecked className="size-5" /> Health summary</label>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="scopes" value="reports" className="size-5" /> Test reports</label>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="scopes" value="prescriptions" className="size-5" /> Prescriptions</label>
      </fieldset>
      <label className="flex min-w-0 flex-col gap-2 font-semibold">For how long
        <select name="durationHours" defaultValue={24} className="h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal">
          {DURATIONS.map((d) => <option key={d.h} value={d.h}>{d.label}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy} className="h-11 rounded-full px-6">{busy ? "Sending…" : "Send request to patient"}</Button>
        <Button type="button" variant="outline" onClick={onCancel} className="h-11 rounded-full px-6">Cancel</Button>
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </form>
  );
}

function WaitForConsent({ requestId, doctorName, onDone }: {
  requestId: string; doctorName: string; onDone: (s: "approved" | "denied" | "expired") => void;
}) {
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  // shortcut: polls every 3 s; a live query would push the answer instantly, worth it if staff screens multiply.
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const r = await call<{ status: string }>(`/api/v1/checkin/requests/${requestId}`);
        if (r.status !== "pending") { clearInterval(t); done.current(r.status as "approved" | "denied" | "expired"); }
      } catch { /* keep polling; network blips are fine */ }
    }, 3000);
    return () => clearInterval(t);
  }, [requestId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await call(`/api/v1/checkin/requests/${requestId}/otp`, { method: "POST", body: JSON.stringify({ otp }) });
      onDone("approved");
    } catch (err) {
      setError((err as Error).message);
      if (/Too many|expired/.test((err as Error).message)) onDone("denied");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-live="polite" className="rounded-2xl border-2 border-primary p-6">
      <h2 className="text-xl">Waiting for the patient</h2>
      <p className="mt-2 text-lg">The patient can tap <b>Allow</b> in the ShasthyoSetu app to let <b>{doctorName}</b> see their records.</p>
      <p className="mt-4">No smartphone? They received a 6-digit code by SMS. Ask them to read it out:</p>
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-3">
        <Input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric"
          aria-label="6-digit code" placeholder="000000" className="h-12 w-40 text-center font-mono text-2xl tracking-[0.3em]" autoComplete="one-time-code" />
        <Button type="submit" disabled={busy || otp.length !== 6} className="h-12 rounded-full px-6">Confirm code</Button>
      </form>
      {error && <p role="alert" className="mt-3 text-destructive">{error}</p>}
      <p className="mt-4 text-sm text-muted-foreground">The request expires in 10 minutes.</p>
    </section>
  );
}
