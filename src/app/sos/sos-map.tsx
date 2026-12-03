"use client";
import "leaflet/dist/leaflet.css";
import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";

type LatLng = { lat: number; lng: number };
const CENTER: [number, number] = [23.8069, 90.3687]; // Mirpur-10: only where the map opens, never used as a pickup
const COLOR = { pickup: "#c4161c", ambulance: "#b45309", dest: "#006a4e" };

function Picker({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

function Follow({ to }: { to: LatLng | null }) {
  const map = useMap();
  useEffect(() => { if (to) map.panTo([to.lat, to.lng]); }, [map, to?.lat, to?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Pickup pin (tap to set when onPick is given), the assigned ambulance and the destination hospital. */
export default function SosMap({ pickup, onPick, ambulance, dest }: {
  pickup: LatLng | null; onPick?: (p: LatLng) => void; ambulance?: LatLng | null; dest?: LatLng | null;
}) {
  const dot = (p: LatLng, color: string, label: string, radius = 10) => (
    <CircleMarker center={[p.lat, p.lng]} radius={radius} pathOptions={{ color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 }}>
      <Tooltip permanent direction="top" offset={[0, -8]}>{label}</Tooltip>
    </CircleMarker>
  );
  return (
    <div className="h-72 overflow-hidden rounded-2xl border border-hairline">
      <MapContainer center={pickup ? [pickup.lat, pickup.lng] : CENTER} zoom={14} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {onPick && <Picker onPick={onPick} />}
        <Follow to={onPick ? pickup : ambulance ?? pickup} />
        {pickup && dot(pickup, COLOR.pickup, "You")}
        {dest && dot(dest, COLOR.dest, "Hospital")}
        {ambulance && dot(ambulance, COLOR.ambulance, "Ambulance", 12)}
      </MapContainer>
    </div>
  );
}
