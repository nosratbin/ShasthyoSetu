"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { createRealtimeClient } from "@neon/realtime/client";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import type { SealedLiveQuery } from "@neon/realtime/client";
import type { TripRow } from "@/lib/realtime";
import { canCancel, isActive, simulateTrip, type TripStatus } from "@/server/ambulance-rules";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TimeAgo } from "@/components/time-ago";

// Leaflet reads `window` on import, so the map renders only in the browser.
const SosMap = dynamic(() => import("./sos-map"), { ssr: false, loading: () => <Skeleton className="h-72 w-full rounded-2xl" /> });

type LatLng = { lat: number; lng: number };
type Props = { realtimeUrl: string; userId: string; sealedQuery: SealedLiveQuery<TripRow>; initialData: TripRow[] };

async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, { method: "POST", ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}

const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });
const STEPS: { status: TripStatus; label: string; at: keyof TripRow }[] = [
  { status: "assigned", label: "Ambulance assigned", at: "assigned_at" },
  { status: "en_route", label: "On the way to you", at: "en_route_at" },
  { status: "arrived", label: "Crew has reached you", at: "arrived_at" },
  { status: "to_hospital", label: "Going to hospital", at: "to_hospital_at" },
  { status: "completed", label: "Trip completed", at: "completed_at" },
];

// Re-render every 5 s for the ETA countdown and the ambulance dot (its public position is rounded, so the dot uses the simulation) (live queries cannot use now()).
const every5s = (cb: () => void) => { const t = setInterval(cb, 5000); return () => clearInterval(t); };
const useNow = () => useSyncExternalStore(every5s, () => Math.floor(Date.now() / 5000) * 5000, () => 0);

let signedOut = false; // a full page load resets this

export function SosClient({ realtimeUrl, ...props }: Props) {
  const [client] = useState(() => createRealtimeClient({ url: realtimeUrl }));
  return <RealtimeProvider client={client}><Sos {...props} /></RealtimeProvider>;
}

function Sos({ userId, sealedQuery, initialData }: Omit<Props, "realtimeUrl">) {
  const refreshQuery = useCallback(async () => {
    if (signedOut) throw new Error("Signed out");
    const res = await fetch("/api/v1/realtime/my-trip", { method: "POST", body: JSON.stringify({ userId }), headers: { "Content-Type": "application/json" } });
    if (res.status === 401) { signedOut = true; window.location.reload(); throw new Error("Signed out"); }
    if (!res.ok) throw new Error(`Could not renew (${res.status})`);
    return (await res.json()) as SealedLiveQuery<TripRow>;
  }, [userId]);
  const live = useLiveQuery(sealedQuery, { initialData, refreshQuery });
  const trip = (live.data ?? initialData)[0];
  return trip && isActive(trip.status) ? <ActiveTrip trip={trip} /> : (
    <>
      {trip && <LastTrip trip={trip} />}
      <RequestForm />
    </>
  );
}

function RequestForm() {
  const [pickup, setPickup] = useState<LatLng | null>(null);
  const [gps, setGps] = useState<"idle" | "finding" | "found" | "denied">("idle");
  const [needIcu, setNeedIcu] = useState(false);
  const [busy, setBusy] = useState(false);

  const locate = () => {
    if (!navigator.geolocation) { setGps("denied"); return; }
    setGps("finding");
    navigator.geolocation.getCurrentPosition(
      (p) => { setPickup({ lat: p.coords.latitude, lng: p.coords.longitude }); setGps("found"); },
      () => setGps("denied"),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const send = async () => {
    if (!pickup) return;
    setBusy(true);
    try {
      const r = await call("/api/v1/sos", { body: JSON.stringify({ ...pickup, needIcu }) });
      toast.success(r.existing ? "Your ambulance is already on the way" : "Ambulance assigned");
    } catch (e) {
      toast.error((e as Error).message, { duration: 10_000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="req-h" className="mt-10 grid gap-5">
      <h2 id="req-h" className="text-2xl">Request an ambulance</h2>
      <div className="grid gap-3">
        <p className="text-lg font-semibold">1. Where are you?</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" className="h-12 rounded-full px-6 text-base" onClick={locate} disabled={gps === "finding"}>
            {gps === "finding" ? "Finding you…" : "Use my location"}
          </Button>
          <span className="text-muted-foreground" aria-live="polite">
            {gps === "found" && "Location found. If the pin is wrong, tap the map where you are."}
            {gps === "denied" && "Could not get your location. Tap the map to place the pin where you are."}
            {gps === "idle" && !pickup && "Or tap the map to place the pin."}
          </span>
        </div>
        <SosMap pickup={pickup} onPick={setPickup} />
        {pickup && <p className="text-sm text-muted-foreground tabular-nums">Pickup: {pickup.lat.toFixed(5)}, {pickup.lng.toFixed(5)}</p>}
      </div>
      <label className="flex items-center gap-3 text-lg">
        <input type="checkbox" className="size-5 accent-primary" checked={needIcu} onChange={(e) => setNeedIcu(e.target.checked)} />
        2. The patient needs intensive care (ICU ambulance and ICU bed)
      </label>
      <Button className="h-14 rounded-full bg-destructive text-lg font-semibold text-white hover:bg-destructive/90" disabled={!pickup || busy} onClick={send}>
        {busy ? "Finding the nearest ambulance…" : "Request ambulance"}
      </Button>
      {!pickup && <p className="text-muted-foreground">Set your location first.</p>}
    </section>
  );
}

function ActiveTrip({ trip }: { trip: TripRow }) {
  const now = useNow();
  const [cancelling, setCancelling] = useState(false);
  const dest = trip.dest_lat != null && trip.dest_lng != null ? { lat: trip.dest_lat, lng: trip.dest_lng } : null;
  const sim = simulateTrip({
    assignedAt: new Date(trip.assigned_at), start: { lat: trip.start_lat, lng: trip.start_lng },
    pickup: { lat: trip.pickup_lat, lng: trip.pickup_lng }, dest,
  }, new Date(now || new Date(trip.assigned_at).getTime()));
  // now is 0 during server render: show no number until the browser has the time.
  const minutes = (d: Date) => (now ? Math.max(0, Math.ceil((d.getTime() - now) / 60_000)) : "…");

  // Advance the simulated trip while this page is open; Realtime brings the saved step back to every open tab.
  useEffect(() => {
    const tick = () => call(`/api/v1/sos/${trip.id}/tick`).catch(() => {});
    tick();
    const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, [trip.id]);

  const cancel = async () => {
    if (!confirm("Cancel the ambulance?")) return;
    setCancelling(true);
    try { await call(`/api/v1/sos/${trip.id}/cancel`); toast.success("Ambulance cancelled"); }
    catch (e) { toast.error((e as Error).message); }
    finally { setCancelling(false); }
  };

  const reached = STEPS.findIndex((s) => s.status === trip.status);
  return (
    <section aria-labelledby="trip-h" className="mt-10 grid gap-6">
      <div>
        <h2 id="trip-h" className="text-2xl">Your ambulance</h2>
        <p className="mt-2 text-lg" aria-live="polite">
          {trip.status === "assigned" || trip.status === "en_route"
            ? <>Estimated arrival in <b>{minutes(sim.etaPickup)} min</b>.</>
            : trip.status === "to_hospital" && sim.etaHospital ? <>About <b>{minutes(sim.etaHospital)} min</b> to the hospital.</>
            : "The crew is with you."}
        </p>
      </div>

      <SosMap pickup={{ lat: trip.pickup_lat, lng: trip.pickup_lng }} ambulance={now ? sim.position : null} dest={dest} />

      <ol className="grid gap-3" aria-label="Trip status">
        {STEPS.map((s, i) => {
          const at = trip[s.at] as Date | null;
          return (
            <li key={s.status} className={`flex items-center gap-3 text-lg ${i <= reached ? "" : "text-muted-foreground"}`}>
              <span aria-hidden className={`size-4 shrink-0 rounded-full ${i <= reached ? "bg-primary" : "border-2 border-hairline"}`} />
              <span className={i === reached ? "font-semibold" : ""}>{s.label}</span>
              {at && <span className="ml-auto text-sm text-muted-foreground tabular-nums">{TIME.format(new Date(at))}</span>}
            </li>
          );
        })}
      </ol>

      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-hairline p-5">
          <dt className="text-muted-foreground">Ambulance</dt>
          <dd className="mt-1 text-lg font-semibold">{trip.reg_no ?? "No longer listed"}</dd>
          <dd>{trip.ambulance_kind === "icu" ? "ICU ambulance" : "Basic ambulance"}{trip.need_icu && trip.ambulance_kind !== "icu" && " (no ICU ambulance was free)"}</dd>
          {trip.driver_name && <dd className="text-muted-foreground">Driver: {trip.driver_name}</dd>}
          {trip.driver_phone && (
            <dd className="mt-3">
              <a href={`tel:${trip.driver_phone.replace(/[^\d+]/g, "")}`} className="inline-flex h-11 items-center rounded-full bg-primary px-5 font-semibold text-primary-foreground">
                Call driver {trip.driver_phone}
              </a>
            </dd>
          )}
        </div>
        <div className="rounded-2xl border border-hairline p-5">
          <dt className="text-muted-foreground">Going to</dt>
          {trip.dest_name ? (
            <>
              <dd className="mt-1 text-lg font-semibold">{trip.dest_name}</dd>
              <dd>{trip.dest_address}</dd>
              <dd className="text-sm text-muted-foreground">
                ICU free {trip.icu_free ?? "?"} · beds free {trip.beds_free ?? "?"}, reported <TimeAgo at={trip.capacity_updated_at} />. Call to confirm.
                {trip.need_icu && trip.icu_free === 0 && " No hospital reported a free ICU bed."}
              </dd>
            </>
          ) : <dd className="mt-1">No emergency hospital found nearby. The crew will decide.</dd>}
        </div>
      </dl>

      {canCancel(sim.status) && (
        <Button variant="outline" className="h-12 justify-self-start rounded-full px-6 text-base" disabled={cancelling} onClick={cancel}>
          {cancelling ? "Cancelling…" : "Cancel ambulance"}
        </Button>
      )}
    </section>
  );
}

function LastTrip({ trip }: { trip: TripRow }) {
  return (
    <p className="mt-8 text-muted-foreground">
      Your last trip was {trip.status === "cancelled" ? "cancelled" : "completed"} <TimeAgo at={trip.cancelled_at ?? trip.completed_at ?? trip.assigned_at} />.
    </p>
  );
}
