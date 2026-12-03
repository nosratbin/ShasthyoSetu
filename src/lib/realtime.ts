import "server-only";
import { createRealtime, rawSql } from "@neon/realtime/server";

export { createRealtime };

const dbName = () => new URL(process.env.DATABASE_URL!).pathname.slice(1);

// Seals queries for browsers; the secret never leaves the server.
export const realtime = createRealtime({ secret: process.env.NEON_REALTIME_SECRET!, db: dbName() });

export type AmbulanceRow = { id: string; reg_no: string; status: string; lat: number; lng: number; location_updated_at: Date };

// Public demo fleet positions only: no driver phone or patient data in this query.
export const ambulanceFleetQuery = () =>
  rawSql<AmbulanceRow>(`SELECT id, reg_no, status, lat, lng, location_updated_at FROM ambulances`);

export type PendingRequestRow = {
  id: string; scopes: string; duration_hours: number; expires_at: Date; created_at: Date; org_name: string; doctor_name: string;
};

// A patient's pending access requests (approval prompt). Never selects otp_hash: sealed rows reach the browser.
// card_id must come from the signed-in session, never from the request body. Expiry is filtered in the browser (no now() in live queries).
export const PENDING_REQUESTS_SQL = `SELECT r.id, array_to_string(r.scopes, ',') AS scopes, r.duration_hours, r.expires_at, r.created_at,
  o.name AS org_name, p.full_name AS doctor_name
  FROM access_requests r
  JOIN organizations o ON o.id = r.org_id
  JOIN profiles p ON p.user_id = r.for_doctor_id
  WHERE r.card_id = $1 AND r.status = 'pending'
  ORDER BY r.created_at DESC`;
export const pendingRequestsQuery = (cardId: string) => rawSql<PendingRequestRow>(PENDING_REQUESTS_SQL, [cardId]);

export type TripRow = {
  id: string; status: "assigned" | "en_route" | "arrived" | "to_hospital" | "completed" | "cancelled"; need_icu: boolean; is_demo: boolean;
  pickup_lat: number; pickup_lng: number; start_lat: number; start_lng: number;
  assigned_at: Date; en_route_at: Date | null; arrived_at: Date | null; to_hospital_at: Date | null; completed_at: Date | null; cancelled_at: Date | null;
  reg_no: string | null; ambulance_kind: string | null; driver_name: string | null; driver_phone: string | null;
  dest_name: string | null; dest_phone: string | null; dest_address: string | null; dest_lat: number | null; dest_lng: number | null;
  icu_free: number | null; beds_free: number | null; capacity_updated_at: Date | null;
};

// The patient's latest ambulance trip with its crew and destination. patient_id must come from the session.
// ETA and elapsed time are computed in the browser (no now() in live queries).
export const MY_TRIP_SQL = `SELECT r.id, r.status, r.need_icu, r.is_demo, r.pickup_lat, r.pickup_lng, r.start_lat, r.start_lng,
  r.assigned_at, r.en_route_at, r.arrived_at, r.to_hospital_at, r.completed_at, r.cancelled_at,
  a.reg_no, a.kind AS ambulance_kind, a.driver_name, a.driver_phone,
  o.name AS dest_name, o.phone AS dest_phone, o.address AS dest_address, o.lat AS dest_lat, o.lng AS dest_lng,
  h.icu_free, h.beds_free, h.capacity_updated_at
  FROM ambulance_requests r
  LEFT JOIN ambulances a ON a.id = r.ambulance_id
  LEFT JOIN organizations o ON o.id = r.destination_org_id
  LEFT JOIN hospitals h ON h.org_id = r.destination_org_id
  WHERE r.patient_id = $1
  ORDER BY r.assigned_at DESC
  LIMIT 1`;
export const myTripQuery = (patientId: string) => rawSql<TripRow>(MY_TRIP_SQL, [patientId]);
