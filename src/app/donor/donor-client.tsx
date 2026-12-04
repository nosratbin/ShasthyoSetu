"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiCall } from "@/lib/api-call";
import { BLOOD_GROUPS } from "@/server/network-rules";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { TimeAgo } from "@/components/time-ago";

type Donor = { bloodGroup: string; area: string; lat: number; lng: number; lastDonationAt: string | null; available: boolean; contactConsent: boolean; phone: string | null };
type Req = { id: string; bloodGroup: string; units: number; urgency: string; neededBy: Date; hospital: string; hospitalAddress: string; myResponse: "willing" | "declined" | null };

const MIRPUR10 = { lat: 23.8069, lng: 90.3687 };
const field = "flex flex-col gap-2 min-w-0 text-[15px] font-semibold";

export function DonorForm({ donor }: { donor: Donor | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState(donor?.available ?? true);
  const [consent, setConsent] = useState(donor?.contactConsent ?? false);
  const [pos, setPos] = useState(donor ? { lat: donor.lat, lng: donor.lng } : MIRPUR10);

  const locate = () => navigator.geolocation?.getCurrentPosition(
    (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); toast.success("Location set (rounded to about 1 km)"); },
    () => toast.error("Could not read your location. Mirpur-10 is used."));

  const save = async (f: FormData) => {
    setBusy(true);
    try {
      await apiCall("/api/v1/donor", "PUT", {
        bloodGroup: f.get("bloodGroup"), area: f.get("area"), phone: f.get("phone"), ...pos,
        lastDonationAt: f.get("lastDonationAt") || null, available, contactConsent: consent,
      });
      toast.success(donor ? "Saved" : "You are now a donor. Thank you.");
      router.refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <form action={save} className="mt-8 grid gap-5 rounded-2xl border border-hairline p-6 sm:grid-cols-2">
      <label className={field}>
        Blood group
        <select name="bloodGroup" defaultValue={donor?.bloodGroup} required className="h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base font-normal">
          {BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>
      <label className={field}>
        Area
        <Input name="area" defaultValue={donor?.area ?? ""} required placeholder="e.g. Mirpur-10" className="h-11 text-base" />
      </label>
      <label className={field}>
        Mobile number
        <Input name="phone" type="tel" defaultValue={donor?.phone ?? ""} required placeholder="01XXXXXXXXX" autoComplete="tel" className="h-11 text-base" />
      </label>
      <label className={field}>
        Last donation (if any)
        <Input name="lastDonationAt" type="date" defaultValue={donor?.lastDonationAt ?? ""} className="h-11 text-base" />
      </label>
      <label className="flex items-center gap-3 text-[15px] font-semibold">
        <Switch checked={available} onCheckedChange={setAvailable} /> Available to donate
      </label>
      <label className="flex items-center gap-3 text-[15px] font-semibold">
        <Switch checked={consent} onCheckedChange={setConsent} /> Share my number when I say yes to a request
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="button" variant="outline" className="h-11 rounded-full" onClick={locate}>Use my location</Button>
        <Button type="submit" className="h-11 rounded-full px-6" disabled={busy}>{busy ? "Saving…" : donor ? "Save changes" : "Become a donor"}</Button>
      </div>
    </form>
  );
}

export function DonorRequests({ canDonateNow, requests }: { canDonateNow: boolean; requests: Req[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const answer = async (id: string, response: "willing" | "declined") => {
    setBusy(id);
    try {
      await apiCall(`/api/v1/donor/requests/${id}`, "POST", { response });
      toast.success(response === "willing" ? "Thank you. The requester can now call you." : "Answer saved");
      router.refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <section className="mt-10">
      <h2 className="text-2xl">Requests you can help with</h2>
      {!canDonateNow && <p className="mt-2 text-muted-foreground">You are marked unavailable, or your last donation was under 4 months ago, so you can only decline for now.</p>}
      {!requests.length && <p className="mt-3 text-muted-foreground">No open request matches your blood group right now.</p>}
      <ul className="mt-4 flex flex-col gap-3">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline p-5">
            <div>
              <p className="font-semibold">{r.units} unit{r.units > 1 ? "s" : ""} of {r.bloodGroup} · {r.urgency}</p>
              <p className="text-sm text-muted-foreground">{r.hospital}, {r.hospitalAddress} · needed <TimeAgo at={r.neededBy} /></p>
            </div>
            <div className="flex items-center gap-2">
              {r.myResponse && <Badge variant={r.myResponse === "willing" ? "default" : "secondary"}>{r.myResponse === "willing" ? "You said yes" : "You declined"}</Badge>}
              {r.myResponse !== "willing" && canDonateNow && (
                <Button className="h-11 rounded-full px-5" disabled={busy === r.id} onClick={() => answer(r.id, "willing")}>I can donate</Button>
              )}
              {r.myResponse !== "declined" && (
                <Button variant="outline" className="h-11 rounded-full" disabled={busy === r.id} onClick={() => answer(r.id, "declined")}>Not this time</Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
