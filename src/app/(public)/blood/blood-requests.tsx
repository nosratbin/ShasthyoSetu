"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Phone } from "lucide-react";
import { apiCall } from "@/lib/api-call";
import { BLOOD_GROUPS } from "@/server/network-rules";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { TimeAgo } from "@/components/time-ago";

type Req = { id: string; bloodGroup: string; units: number; urgency: string; neededBy: Date; status: string; hospital: string; willing: number; orgId: string | null; open: boolean };
type Contact = { name: string; phone: string | null; bloodGroup: string; area: string };

const field = "flex flex-col gap-2 min-w-0 text-[15px] font-semibold";
const select = "h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base font-normal";

type Org = { id: string; name: string };

export function BloodRequests({ hospitals, staffHospitals, requests }: { hospitals: Org[]; staffHospitals: Org[]; requests: Req[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [contacts, setContacts] = useState<Record<string, Contact[]>>({});
  const [asStaff, setAsStaff] = useState(false); // hospital staff posting an urgent request for their own hospital

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast.success(ok); router.refresh(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  const post = (f: FormData) => act("new", () => apiCall("/api/v1/blood-requests", "POST", {
    ...(asStaff && { orgId: f.get("hospitalId") }),
    hospitalId: f.get("hospitalId"), bloodGroup: f.get("bloodGroup"), units: Number(f.get("units")), urgency: f.get("urgency"),
    neededBy: new Date(String(f.get("neededBy"))).toISOString(),
  }), "Request posted. Matching donors can now see it.");

  const show = async (id: string) => {
    setBusy(id);
    try { setContacts({ ...contacts, [id]: (await apiCall(`/api/v1/blood-requests/${id}/contacts`)).donors }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <>
      <form action={post} className="mt-4 grid gap-4 rounded-2xl border border-hairline p-5 sm:grid-cols-2 lg:grid-cols-3">
        <label className={`${field} sm:col-span-2 lg:col-span-1`}>
          Hospital
          <select name="hospitalId" required className={select}>{(asStaff ? staffHospitals : hospitals).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
        </label>
        {staffHospitals.length > 0 && (
          <label className="flex items-center gap-3 text-[15px] font-semibold sm:col-span-2 lg:col-span-3">
            <Switch checked={asStaff} onCheckedChange={setAsStaff} /> Post for my hospital (staff)
          </label>
        )}
        <label className={field}>
          Blood group
          <select name="bloodGroup" required className={select}>{BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}</select>
        </label>
        <label className={field}>
          Units
          <Input name="units" type="number" min={1} max={10} defaultValue={1} required className="h-11 text-base" />
        </label>
        <label className={field}>
          Urgency
          <select name="urgency" defaultValue="urgent" className={select}>
            <option value="normal">Normal</option><option value="urgent">Urgent</option><option value="critical">Critical</option>
          </select>
        </label>
        <label className={field}>
          Needed by
          <Input name="neededBy" type="datetime-local" required className="h-11 text-base" />
        </label>
        <div className="flex items-end">
          <Button type="submit" className="h-11 rounded-full px-6" disabled={busy === "new"}>{busy === "new" ? "Posting…" : "Post request"}</Button>
        </div>
      </form>

      {requests.length > 0 && <h3 className="mt-8 text-xl">Your requests</h3>}
      <ul className="mt-3 flex flex-col gap-3">
        {requests.map((r) => {
          const open = r.open;
          return (
            <li key={r.id} className="rounded-2xl border border-hairline p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{r.units} unit{r.units > 1 ? "s" : ""} of {r.bloodGroup} at {r.hospital}{r.orgId ? " (hospital post)" : ""}</p>
                  <p className="text-sm text-muted-foreground">Needed <TimeAgo at={r.neededBy} /> · {r.urgency} · {r.willing} donor{r.willing === 1 ? "" : "s"} said yes</p>
                </div>
                <Badge variant={open ? "default" : "secondary"}>{open ? "Open" : r.status === "open" ? "Expired" : r.status === "fulfilled" ? "Fulfilled" : "Cancelled"}</Badge>
              </div>
              {open && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="outline" className="h-11 rounded-full" disabled={busy === r.id} onClick={() => show(r.id)}>Show donors who said yes</Button>
                  <Button variant="outline" className="h-11 rounded-full" disabled={busy === r.id}
                    onClick={() => act(r.id, () => apiCall(`/api/v1/blood-requests/${r.id}/close`, "POST", { status: "fulfilled" }), "Marked fulfilled")}>Got the blood</Button>
                  <Button variant="ghost" className="h-11 rounded-full" disabled={busy === r.id}
                    onClick={() => act(r.id, () => apiCall(`/api/v1/blood-requests/${r.id}/close`, "POST", { status: "cancelled" }), "Request cancelled")}>Cancel</Button>
                </div>
              )}
              {open && contacts[r.id] && (
                contacts[r.id].length ? (
                  <ul className="mt-3 flex flex-col gap-2">
                    {contacts[r.id].map((c) => (
                      <li key={c.phone ?? c.name} className="flex flex-wrap items-center gap-3">
                        <span className="font-semibold">{c.name}</span>
                        <span className="text-sm text-muted-foreground">{c.bloodGroup} · {c.area}</span>
                        {c.phone && <a href={`tel:${c.phone}`} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-4 font-semibold text-primary-foreground"><Phone className="size-4" aria-hidden /> {c.phone}</a>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-3 text-muted-foreground">No donor has said yes yet. Check again soon.</p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
