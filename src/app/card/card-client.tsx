"use client";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLiveQuery } from "@neon/realtime-react";
import type { SealedLiveQuery } from "@neon/realtime/client";
import type { PendingRequestRow } from "@/lib/realtime";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TimeAgo } from "@/components/time-ago";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
const SCOPE_LABEL: Record<string, string> = { summary: "health summary", reports: "test reports", prescriptions: "prescriptions" };

async function call(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}

// Re-render every 15 s so pending requests disappear once they expire (live queries cannot use now()).
const tick = (cb: () => void) => { const t = setInterval(cb, 15_000); return () => clearInterval(t); };
// Current time rounded to 15 s, or 0 during server render (then nothing is treated as expired).
const useNow = () => useSyncExternalStore(tick, () => Math.floor(Date.now() / 15_000) * 15_000, () => 0);

let signedOut = false; // a full page load resets this

/** Live approval prompt: a receptionist's request appears here without reloading. */
export function PendingRequests({ userId, sealedQuery, initialData }: {
  userId: string; sealedQuery: SealedLiveQuery<PendingRequestRow>; initialData: PendingRequestRow[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const refreshQuery = useCallback(async () => {
    if (signedOut) throw new Error("Signed out");
    const res = await fetch("/api/v1/realtime/my-requests", { method: "POST", body: JSON.stringify({ userId }), headers: { "Content-Type": "application/json" } });
    if (res.status === 401) { signedOut = true; window.location.reload(); throw new Error("Signed out"); }
    if (!res.ok) throw new Error(`Could not renew (${res.status})`);
    return (await res.json()) as SealedLiveQuery<PendingRequestRow>;
  }, [userId]);
  const live = useLiveQuery(sealedQuery, { initialData, refreshQuery });
  const now = useNow();
  const rows = (live.data ?? initialData).filter((r) => now === 0 || new Date(r.expires_at).getTime() > now);

  const answer = async (id: string, action: "approve" | "deny") => {
    setBusy(id);
    try {
      await call(`/api/v1/card/requests/${id}`, { method: "POST", body: JSON.stringify({ action }) });
      toast.success(action === "approve" ? "Access approved" : "Request declined");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!rows.length) return null;
  return (
    <section aria-labelledby="pending-h" aria-live="polite" className="mt-8 rounded-3xl border-2 border-primary bg-accent p-6">
      <h2 id="pending-h" className="text-xl">Someone is asking to see your records</h2>
      <ul className="mt-4 grid gap-4">
        {rows.map((r) => (
          <li key={r.id} className="rounded-2xl bg-background p-5">
            <p className="text-lg"><b>{r.doctor_name}</b> at <b>{r.org_name}</b> wants to see your{" "}
              {r.scopes.split(",").map((s) => SCOPE_LABEL[s] ?? s).join(", ")} for {r.duration_hours} hours.</p>
            <p className="text-sm text-muted-foreground">Request expires <TimeAgo at={r.expires_at} /></p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button className="h-12 rounded-full px-6 text-base" disabled={busy === r.id} onClick={() => answer(r.id, "approve")}>Allow</Button>
              <Button variant="outline" className="h-12 rounded-full px-6 text-base" disabled={busy === r.id} onClick={() => answer(r.id, "deny")}>Decline</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Editable = {
  bloodGroup: string | null; dob: string | null; allergies: string[]; chronicConditions: string[]; currentMedicines: string[];
  emergencyContactName: string | null; emergencyContactPhone: string | null;
};

const toList = (v: FormDataEntryValue | null) => String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const orNull = (v: FormDataEntryValue | null) => String(v ?? "").trim() || null;

export function CardEditor({ card }: { card: Editable }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const save = async (form: FormData) => {
    setPending(true); setError("");
    try {
      await call("/api/v1/card", {
        method: "PATCH",
        body: JSON.stringify({
          bloodGroup: orNull(form.get("bloodGroup")), dob: orNull(form.get("dob")),
          allergies: toList(form.get("allergies")), chronicConditions: toList(form.get("chronicConditions")),
          currentMedicines: toList(form.get("currentMedicines")),
          emergencyContactName: orNull(form.get("emergencyContactName")), emergencyContactPhone: orNull(form.get("emergencyContactPhone")),
        }),
      });
      toast.success("Saved");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  };
  const field = "flex flex-col gap-2 min-w-0 font-semibold";
  return (
    <form action={save} className="mt-4 grid gap-5 rounded-2xl border border-hairline p-6 sm:grid-cols-2">
      <label className={field}>Blood group
        <select name="bloodGroup" defaultValue={card.bloodGroup ?? ""} className="h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal">
          <option value="">Not known</option>
          {BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>
      <label className={field}>Date of birth
        <Input name="dob" type="date" defaultValue={card.dob ?? ""} className="h-11 text-base font-normal" />
      </label>
      <label className={`${field} sm:col-span-2`}>Allergies <span className="text-sm font-normal text-muted-foreground">Separate with commas</span>
        <Input name="allergies" defaultValue={card.allergies.join(", ")} placeholder="e.g. Penicillin, peanuts" className="h-11 text-base font-normal" />
      </label>
      <label className={`${field} sm:col-span-2`}>Long-term conditions
        <Input name="chronicConditions" defaultValue={card.chronicConditions.join(", ")} placeholder="e.g. Diabetes, asthma" className="h-11 text-base font-normal" />
      </label>
      <label className={`${field} sm:col-span-2`}>Medicines I take now
        <Input name="currentMedicines" defaultValue={card.currentMedicines.join(", ")} placeholder="e.g. Metformin 500 mg" className="h-11 text-base font-normal" />
      </label>
      <label className={field}>Emergency contact name
        <Input name="emergencyContactName" defaultValue={card.emergencyContactName ?? ""} className="h-11 text-base font-normal" />
      </label>
      <label className={field}>Emergency contact phone
        <Input name="emergencyContactPhone" type="tel" defaultValue={card.emergencyContactPhone ?? ""} placeholder="+880 1…" className="h-11 text-base font-normal" />
      </label>
      <div className="flex items-center gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">{pending ? "Saving…" : "Save"}</Button>
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
    </form>
  );
}

type Grant = { id: string; scopes: string[]; startsAt: Date; endsAt: Date; revokedAt: Date | null; orgName: string; doctorName: string };

export function GrantList({ grants }: { grants: Grant[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const now = useNow();
  const isActive = (g: Grant) => !g.revokedAt && (now === 0 || new Date(g.endsAt).getTime() > now);
  const revoke = async (id: string) => {
    setBusy(id);
    try {
      await call(`/api/v1/card/grants/${id}`, { method: "DELETE" });
      toast.success("Access removed");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!grants.length) return <p className="mt-3 text-muted-foreground">No doctor has access to your records.</p>;
  return (
    <ul className="mt-3 grid gap-3">
      {grants.map((g) => (
        <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline p-4">
          <div>
            <p className="font-semibold">{g.doctorName} · {g.orgName}</p>
            <p className="text-sm text-muted-foreground">
              {g.scopes.map((s) => SCOPE_LABEL[s] ?? s).join(", ")} ·{" "}
              {g.revokedAt ? <>removed <TimeAgo at={g.revokedAt} /></> : <>{isActive(g) ? "ends" : "ended"} <TimeAgo at={g.endsAt} /></>}
            </p>
          </div>
          {isActive(g) && (
            <Button variant="outline" className="h-11 rounded-full px-5" disabled={busy === g.id} onClick={() => revoke(g.id)}>Remove access</Button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function RotateEmergencyToken() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const rotate = async () => {
    if (!confirm("Make a new emergency QR? Printed copies of the old one will stop working.")) return;
    setBusy(true);
    try {
      await call("/api/v1/card/emergency-token", { method: "POST" });
      toast.success("New emergency QR made. Print it again.");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return <Button variant="outline" className="mt-4 h-11 rounded-full px-5" disabled={busy} onClick={rotate}>Make a new emergency QR</Button>;
}
