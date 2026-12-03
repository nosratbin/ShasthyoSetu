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
