"use client";
import "leaflet/dist/leaflet.css";
import { useCallback, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, ZoomControl, useMap } from "react-leaflet";
import { parseAsArrayOf, parseAsBoolean, parseAsStringLiteral, useQueryStates } from "nuqs";
import { formatDistanceToNowStrict } from "date-fns";
import { useLiveQuery } from "@neon/realtime-react";
import type { SealedLiveQuery } from "@neon/realtime/client";
import type { AmbulanceRow } from "@/lib/realtime";
import type { DonorListItem, HospitalListItem, PharmacyListItem } from "@/server/directory";
import { Button } from "@/components/ui/button";

const CENTER: [number, number] = [23.8069, 90.3687]; // Mirpur-10
const LAYERS = ["hospitals", "pharmacies", "ambulances", "donors"] as const;
const GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
const COLOR = { hospitals: "#006a4e", pharmacies: "#0e6fa8", donors: "#7a3db8", available: "#c4161c", dispatched: "#b45309", offline: "#6b7280" };
const LABEL = { hospitals: "Hospitals", pharmacies: "Pharmacies", ambulances: "Ambulances", donors: "Blood donors" };

const ago = (d: Date | string | null) => (d ? formatDistanceToNowStrict(new Date(d), { addSuffix: true }) : "not reported");
const directions = (lat: number, lng: number) => `https://www.openstreetmap.org/directions?to=${lat}%2C${lng}`;

type Props = {
  sealedQuery: SealedLiveQuery<AmbulanceRow>;
  ambulances: AmbulanceRow[];
  hospitals: HospitalListItem[];
  pharmacies: PharmacyListItem[];
  donors: DonorListItem[];
};

export default function MapView({ sealedQuery, ambulances, hospitals, pharmacies, donors }: Props) {
  const [f, setF] = useQueryStates({
    layers: parseAsArrayOf(parseAsStringLiteral(LAYERS)).withDefault([...LAYERS]),
    icu: parseAsBoolean.withDefault(false),
    open: parseAsBoolean.withDefault(false),
    group: parseAsStringLiteral(GROUPS),
  });
  const on = (l: (typeof LAYERS)[number]) => f.layers.includes(l);
  const toggle = (l: (typeof LAYERS)[number]) => setF({ layers: on(l) ? f.layers.filter((x) => x !== l) : [...f.layers, l] });

  const refreshQuery = useCallback(async () => {
    const res = await fetch("/api/v1/realtime/ambulances", { method: "POST" });
    if (!res.ok) throw new Error(`Could not renew ambulance updates (${res.status})`);
    return (await res.json()) as SealedLiveQuery<AmbulanceRow>;
  }, []);
  const fleet = useLiveQuery(sealedQuery, { initialData: ambulances, refreshQuery });
  const fleetRows = fleet.data ?? ambulances;

  const shownHospitals = hospitals.filter((h) => !f.icu || h.icuFree > 0);
  const shownPharmacies = pharmacies.filter((p) => !f.open || p.openNow);
  const shownDonors = donors.filter((d) => !f.group || d.bloodGroup === f.group);

  return (
    <div className="relative h-full w-full">
      <MapContainer center={CENTER} zoom={14} className="h-full w-full" scrollWheelZoom zoomControl={false}>
        <ZoomControl position="bottomleft" />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {on("hospitals") && shownHospitals.map((h) => (
          <CircleMarker key={h.id} center={[h.lat, h.lng]} radius={11} pathOptions={{ color: "#fff", weight: 2, fillColor: COLOR.hospitals, fillOpacity: 1 }}>
            <Popup>
              <p className="!m-0 text-base font-semibold">{h.name}</p>
              <p className="!m-0 text-sm text-muted-foreground">{h.nameBn} · {h.address}</p>
              <p className="!my-2 text-sm">
                ICU free <b>{h.icuFree}/{h.icuTotal}</b> · Beds free <b>{h.bedsFree}/{h.bedsTotal}</b><br />
                <span className="text-muted-foreground">Reported {ago(h.capacityUpdatedAt)}. Call to confirm.</span>
              </p>
              <PopupLinks phone={h.phone} lat={h.lat} lng={h.lng} />
            </Popup>
          </CircleMarker>
        ))}
        {on("pharmacies") && shownPharmacies.map((p) => (
          <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={7} pathOptions={{ color: "#fff", weight: 1.5, fillColor: COLOR.pharmacies, fillOpacity: 1 }}>
            <Popup>
              <p className="!m-0 text-base font-semibold">{p.name}</p>
              <p className="!m-0 text-sm">{p.openNow ? "Open now" : "Closed now"}{p.is24h ? " · 24 hours" : ""}</p>
              <p className="!my-2 text-sm text-muted-foreground">{p.categories.join(", ")}</p>
              <PopupLinks phone={p.phone} lat={p.lat} lng={p.lng} />
            </Popup>
          </CircleMarker>
        ))}
        {on("donors") && shownDonors.map((d, i) => (
          <CircleMarker key={i} center={[d.lat, d.lng]} radius={9} pathOptions={{ color: "#fff", weight: 1.5, fillColor: COLOR.donors, fillOpacity: d.available ? 1 : 0.4 }}>
            <Popup>
              <p className="!m-0 text-base font-semibold">Donor · {d.bloodGroup}</p>
              <p className="!m-0 text-sm">{d.area} (approximate area) · {d.available ? "Available" : "Not available now"}</p>
              <p className="!mt-2 !mb-0 text-sm text-muted-foreground">Contact details stay private until the donor agrees.</p>
            </Popup>
          </CircleMarker>
        ))}
        {on("ambulances") && fleetRows.map((a) => (
          <CircleMarker key={a.id} center={[a.lat, a.lng]} radius={8}
            pathOptions={{ color: "#fff", weight: 2, fillColor: COLOR[a.status as "available" | "dispatched" | "offline"] ?? COLOR.offline, fillOpacity: 1 }}>
            <Popup>
              <p className="!m-0 text-base font-semibold">Ambulance {a.reg_no}</p>
              <p className="!m-0 text-sm capitalize">{a.status} · position {ago(a.location_updated_at)}</p>
              <p className="!mt-2 !mb-0 text-sm">To request one, call <a href="tel:999">999</a>.</p>
            </Popup>
          </CircleMarker>
        ))}
        <LocateMe />
      </MapContainer>

      <aside aria-label="Map layers and filters" className="absolute top-3 left-3 z-[500] w-[min(20rem,calc(100%-1.5rem))] rounded-2xl border border-hairline bg-background/95 p-4 shadow-lg backdrop-blur">
        <p className="text-sm font-semibold text-amber-800">Demo data · fictional places</p>
        <fieldset className="mt-3">
          <legend className="text-sm text-muted-foreground">Show on map</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {LAYERS.map((l) => (
              <button key={l} type="button" aria-pressed={on(l)} onClick={() => toggle(l)}
                className="flex min-h-11 items-center gap-2 rounded-full border border-hairline px-3 text-[15px] aria-pressed:border-primary aria-pressed:bg-accent">
                <span aria-hidden className="size-3 rounded-full" style={{ background: l === "ambulances" ? COLOR.available : COLOR[l] }} />
                {LABEL[l]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" aria-pressed={f.icu} onClick={() => setF({ icu: !f.icu })}
            className="min-h-11 rounded-full border border-hairline px-3 text-[15px] aria-pressed:border-primary aria-pressed:bg-accent">ICU bed free</button>
          <button type="button" aria-pressed={f.open} onClick={() => setF({ open: !f.open })}
            className="min-h-11 rounded-full border border-hairline px-3 text-[15px] aria-pressed:border-primary aria-pressed:bg-accent">Pharmacy open now</button>
          <label className="flex min-h-11 items-center gap-2 text-[15px]">
            Blood group
            <select value={f.group ?? ""} onChange={(e) => setF({ group: (e.target.value || null) as (typeof GROUPS)[number] | null })}
              className="min-h-11 rounded-full border border-hairline bg-background px-3">
              <option value="">All</option>
              {GROUPS.map((g) => <option key={g}>{g}</option>)}
            </select>
          </label>
        </div>
        <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
          {fleetRows.filter((a) => a.status === "available").length} ambulances available ·{" "}
          {fleet.status === "live" ? "positions update automatically" : fleet.status === "error" ? "position updates paused" : "connecting…"}
        </p>
      </aside>
    </div>
  );
}

function PopupLinks({ phone, lat, lng }: { phone: string | null; lat: number; lng: number }) {
  return (
    <p className="!m-0 flex gap-3 text-sm font-semibold">
      {phone && <a href={`tel:${phone.replace(/[\s-]/g, "")}`}>Call {phone}</a>}
      <a href={directions(lat, lng)} target="_blank" rel="noreferrer">Directions</a>
    </p>
  );
}

function LocateMe() {
  const map = useMap();
  const [me, setMe] = useState<[number, number] | null>(null);
  const [msg, setMsg] = useState("");
  const locate = () => {
    if (!navigator.geolocation) return setMsg("Location is not available. Showing Mirpur-10.");
    navigator.geolocation.getCurrentPosition(
      (p) => { const at: [number, number] = [p.coords.latitude, p.coords.longitude]; setMe(at); setMsg(""); map.flyTo(at, 15); },
      () => { setMsg("Location permission denied. Showing Mirpur-10."); map.flyTo(CENTER, 14); },
      { timeout: 10000 },
    );
  };
  return (
    <>
      {me && <CircleMarker center={me} radius={9} pathOptions={{ color: "#fff", weight: 3, fillColor: "#1d4ed8", fillOpacity: 1 }}><Popup>You are here</Popup></CircleMarker>}
      <div className="absolute right-3 bottom-6 z-[500] flex flex-col items-end gap-2">
        {msg && <p role="status" className="rounded-xl bg-background px-3 py-2 text-sm shadow">{msg}</p>}
        <Button onClick={locate} className="h-11 rounded-full px-5 shadow-lg">Use my location</Button>
      </div>
    </>
  );
}
