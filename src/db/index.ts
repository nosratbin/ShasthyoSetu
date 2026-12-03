import "@/lib/env"; // validates server env vars on first use
import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

// Pooled URL for app traffic; Vercel Fluid compute reuses the pool across requests.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
attachDatabasePool(pool);

export const db = drizzle(pool, { schema });
export { pool };
