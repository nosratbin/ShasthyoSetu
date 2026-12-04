// End-to-end proof that every Neon service is wired. Needs the app running (npm run start) on BASE_URL.
// Run: npm run smoke
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

process.loadEnvFile(".env.local");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const results: [string, string][] = [];
const ok = (name: string, detail: string) => { results.push([name, detail.startsWith("SKIP") ? detail : `PASS  ${detail}`]); };
const fail = (name: string, e: unknown) => { results.push([name, `FAIL  ${e instanceof Error ? e.message : String(e)}`]); };

async function step(name: string, fn: () => Promise<string>) {
  try { ok(name, await fn()); } catch (e) { fail(name, e); }
}

async function demoSignIn(email: string) {
  const r = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ email, password: process.env.DEMO_USER_PASSWORD }),
  });
  assert.equal(r.status, 200, `sign-in ${email} ${r.status}`);
  return r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}
/** API caller for one signed-in user; a FormData body is sent as multipart. */
const apiAs = (cookie: string) => async (path: string, method = "GET", body?: unknown) => {
  const form = body instanceof FormData;
  const r = await fetch(`${BASE}/api/v1${path}`, {
    method, headers: form ? { cookie } : { cookie, "Content-Type": "application/json" },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const uploadForm = (bytes: Uint8Array, fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  f.append("file", new Blob([bytes as BlobPart]), "upload.pdf");
  return f;
};

async function main() {
  const { pool } = await import("../src/db/index");
  const { putObject, signedDownloadUrl, deleteObject } = await import("../src/lib/storage");
  const { geminiConfigured, geminiPing } = await import("../src/lib/ai");

  await step("postgres", async () => {
    const { rows } = await pool.query(
      "select (select count(*) from organizations where is_demo)::int orgs, (select count(*) from ambulances)::int ambulances");
    assert.ok(rows[0].orgs >= 47 && rows[0].ambulances >= 20, "seed data missing");
    return `${rows[0].orgs} demo organisations, ${rows[0].ambulances} ambulances`;
  });

  // Auth through the app's own /api/auth proxy, as a browser would.
  await step("auth", async () => {
    const email = `smoke-${Date.now()}@example.com`;
    const password = `Smoke-${randomUUID()}`;
    const headers = { "Content-Type": "application/json", Origin: BASE };
    const signUp = await fetch(`${BASE}/api/auth/sign-up/email`, { method: "POST", headers, body: JSON.stringify({ email, password, name: "Smoke Test" }) });
    assert.equal(signUp.status, 200, `sign-up ${signUp.status} ${await signUp.clone().text()}`);

    const anon = await fetch(`${BASE}/api/v1/me`);
    assert.equal(anon.status, 401, "protected API must reject anonymous calls");

    const signIn = await fetch(`${BASE}/api/auth/sign-in/email`, { method: "POST", headers, body: JSON.stringify({ email, password }) });
    assert.equal(signIn.status, 200, `sign-in ${signIn.status}`);
    const cookie = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

    const me = await fetch(`${BASE}/api/v1/me`, { headers: { cookie } });
    assert.equal(me.status, 200, `me ${me.status}`);
    const body = await me.json();
    assert.deepEqual(body.roles, ["patient"], "first sign-in should get the patient role");

    const bad = await fetch(`${BASE}/api/auth/sign-in/email`, { method: "POST", headers, body: JSON.stringify({ email, password: "wrong-password-123" }) });
    assert.equal(bad.status, 401, `wrong password should be 401, got ${bad.status}`);

    const page = await fetch(`${BASE}/dashboard`, { redirect: "manual" });
    assert.ok([302, 307].includes(page.status), `signed-out /dashboard should redirect, got ${page.status}`);

    // Clean up the test identity's app rows (the Neon Auth user stays; it is harmless test data).
    await pool.query("delete from profiles where user_id = $1", [body.id]);
    return "sign-up, sign-in, session cookie, 401 for anonymous API, wrong password rejected, page redirect";
  });

  await step("object-storage", async () => {
    const key = `smoke/${randomUUID()}.txt`;
    await putObject(key, "hello from smoke test", "text/plain");
    const res = await fetch(await signedDownloadUrl(key, 60));
    assert.equal(await res.text(), "hello from smoke test");
    await deleteObject(key);
    return "put, presigned get, delete";
  });

  await step("functions", async () => {
    const url = `https://${process.env.NEON_BRANCH_ID}-hello${process.env.NEON_FUNCTION_HOST_SUFFIX}`;
    const res = await fetch(url);
    const text = await res.text();
    assert.equal(res.status, 200, `${res.status} ${text}`);
    return `hello function answered "${text}"`;
  });

  await step("realtime", async () => {
    // Same module instance as the app's query builder (avoids the ESM/CJS dual-package split).
    const { createRealtime, ambulanceFleetQuery } = await import("../src/lib/realtime");
    const rt = createRealtime({
      url: process.env.NEON_REALTIME_URL!, secret: process.env.NEON_REALTIME_SECRET!,
      db: new URL(process.env.DATABASE_URL!).pathname.slice(1),
    });
    try {
      const sub = await rt.subscribe(ambulanceFleetQuery());
      const { rows } = await pool.query("select id, lat from ambulances where is_demo limit 1");
      const changed = new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("no change event within 20s")), 20000);
        sub.onChange(() => { clearTimeout(t); resolve(); });
      });
      await new Promise((r) => setTimeout(r, 1500)); // let the initial snapshot arrive first
      await pool.query("update ambulances set lat = lat + 0.0001, location_updated_at = now() where id = $1", [rows[0].id]);
      await changed;
      await pool.query("update ambulances set lat = $2 where id = $1", [rows[0].id, rows[0].lat]);
      return "live query received an ambulance location change";
    } finally {
      rt.close();
    }
  });

  // Phase 1 public directory: shapes, filters, and that private fields never leave the server.
  await step("directory-api", async () => {
    const get = async (path: string) => {
      const res = await fetch(`${BASE}/api/v1${path}`);
      assert.equal(res.status, 200, `${path} ${res.status}`);
      return res.json();
    };
    const { hospitals } = await get("/hospitals?icu=true&specialty=Cardiology");
    assert.ok(hospitals.length >= 1 && hospitals.every((h: { icuFree: number }) => h.icuFree > 0), "icu filter");
    assert.ok(hospitals[0].specialtyMatch && "capacityUpdatedAt" in hospitals[0], "ranking/specialty fields");
    const { pharmacies } = await get("/pharmacies");
    assert.equal(pharmacies.length, 40);
    assert.ok(pharmacies.every((p: { openNow: unknown }) => typeof p.openNow === "boolean"));
    const { ambulances } = await get("/ambulances");
    assert.ok(ambulances.length >= 20 && !("driverPhone" in ambulances[0]) && !("driverName" in ambulances[0]), "ambulance privacy");
    const { donors } = await get("/donors?bloodGroup=O%2B");
    assert.ok(donors.every((d: Record<string, unknown>) => d.bloodGroup === "O+" && !("userId" in d) && !("fullName" in d)), "donor privacy");
    assert.equal((await fetch(`${BASE}/api/v1/donors?bloodGroup=Z`)).status, 400, "invalid params must be 400");
    const sealed = await (await fetch(`${BASE}/api/v1/realtime/ambulances`, { method: "POST" })).json();
    assert.ok(sealed.capability && sealed.queryFingerprint, "realtime renewal returns a sealed query");
    for (const page of ["/map", "/icu", "/pharmacies", "/donors"]) {
      assert.equal((await fetch(`${BASE}${page}`, { redirect: "manual" })).status, 200, `${page} must be public`);
    }
    return "hospitals ranked+filtered, 40 pharmacies, no driver/donor identity, 400 on bad input, renewal, 4 public pages";
  });

  // Phase 2: scan → request → OTP / in-app approval → doctor read (logged) → revoke → 403. Uses the demo accounts.
  await step("consent", async () => {
    const pw = process.env.DEMO_USER_PASSWORD;
    assert.ok(pw, "DEMO_USER_PASSWORD missing; run npm run db:demo-users first");
    const signIn = async (email: string) => {
      const r = await fetch(`${BASE}/api/auth/sign-in/email`, {
        method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ email, password: pw }),
      });
      assert.equal(r.status, 200, `sign-in ${email} ${r.status}`);
      return r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    };
    const as = (cookie: string) => async (path: string, method = "GET", body?: unknown) => {
      const r = await fetch(`${BASE}/api/v1${path}`, {
        method, headers: { cookie, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    };
    const patient = as(await signIn("demo-patient@example.com"));
    const reception = as(await signIn("demo-reception@example.com"));
    const doctor = as(await signIn("demo-doctor@example.com"));

    const card = (await patient("/card")).body;
    assert.match(card.healthId, /^SS-\d{4}-\d{4}-\d{4}$/);
    const { orgs } = (await reception("/checkin/orgs")).body;
    const orgId = orgs[0].id;

    assert.equal((await patient("/checkin/lookup", "POST", { orgId, healthId: card.healthId })).status, 403, "patients cannot use check-in");
    const look = await reception("/checkin/lookup", "POST", { orgId, healthId: card.healthId });
    assert.equal(look.status, 200, JSON.stringify(look.body));
    assert.deepEqual(Object.keys(look.body).sort(), ["age", "cardId", "healthId", "name"], "reception must see identity only");

    const { doctors } = (await reception(`/checkin/doctors?orgId=${orgId}`)).body;
    const doctorId = doctors[0].id;
    const newRequest = async () => {
      const r = await reception("/checkin/requests", "POST", { orgId, cardId: look.body.cardId, doctorId, scopes: ["summary"], durationHours: 1 });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body.requestId as string;
    };

    // Path A: OTP read out to reception (code comes from the simulated-SMS inbox).
    const reqA = await newRequest();
    const { rows: [sms] } = await pool.query("select body from notifications where data->>'requestId' = $1", [reqA]);
    const otp = sms.body.match(/code is (\d{6})/)[1];
    assert.equal((await reception(`/checkin/requests/${reqA}/otp`, "POST", { otp: otp === "000000" ? "111111" : "000000" })).status, 403, "wrong OTP");
    const okA = await reception(`/checkin/requests/${reqA}/otp`, "POST", { otp });
    assert.equal(okA.status, 200, JSON.stringify(okA.body));
    const grantA = okA.body.grant.id;
    assert.equal((await reception(`/checkin/requests/${reqA}/otp`, "POST", { otp })).status, 409, "OTP cannot be reused");

    const logsBefore = (await pool.query("select count(*)::int n from access_logs where grant_id = $1", [grantA])).rows[0].n;
    const read = await doctor(`/doctor/patients/${grantA}`);
    assert.equal(read.status, 200, JSON.stringify(read.body));
    assert.ok(read.body.allergies && read.body.bloodGroup, "summary fields");
    const logsAfter = (await pool.query("select count(*)::int n from access_logs where grant_id = $1", [grantA])).rows[0].n;
    assert.equal(logsAfter, logsBefore + 1, "every read is logged");
    assert.equal((await reception(`/doctor/patients/${grantA}`)).status, 403, "only the named doctor can read");

    assert.equal((await patient(`/card/grants/${grantA}`, "DELETE")).status, 200);
    assert.equal((await doctor(`/doctor/patients/${grantA}`)).status, 403, "revoked grant must stop reads");

    // Path B: patient approves in the app. First prove the live approval prompt receives the new request.
    const me = (await patient("/me")).body;
    const renewed = await patient("/realtime/my-requests", "POST", { userId: me.id });
    assert.ok(renewed.status === 200 && renewed.body.capability && renewed.body.queryFingerprint, `renewal ${renewed.status}`);
    const { createRealtime, pendingRequestsQuery } = await import("../src/lib/realtime");
    const rt = createRealtime({ url: process.env.NEON_REALTIME_URL!, secret: process.env.NEON_REALTIME_SECRET!, db: new URL(process.env.DATABASE_URL!).pathname.slice(1) });
    let reqB: string;
    try {
      const sub = await rt.subscribe(pendingRequestsQuery(card.id));
      await new Promise((r) => setTimeout(r, 1500)); // initial snapshot first
      const arrived = new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("live approval prompt got no change within 20s")), 20000);
        sub.onChange(() => { clearTimeout(t); resolve(); });
      });
      reqB = await newRequest();
      await arrived;
      assert.ok(sub.getSnapshot().data?.some((r) => r.id === reqB), "live rows include the new request");
    } finally {
      rt.close();
    }
    const pending = (await patient("/card/requests")).body.requests;
    assert.ok(pending.some((r: { id: string }) => r.id === reqB) && !("otpHash" in pending[0]), "pending list, no OTP hash");
    const okB = await patient(`/card/requests/${reqB}`, "POST", { action: "approve" });
    assert.equal(okB.status, 200, JSON.stringify(okB.body));
    assert.equal((await doctor(`/doctor/patients/${okB.body.grant.id}`)).status, 200);
    assert.equal((await patient(`/card/grants/${okB.body.grant.id}`, "DELETE")).status, 200);

    // Live-query renewal refuses a page loaded for someone else.
    assert.equal((await patient("/realtime/my-requests", "POST", { userId: "someone-else" })).status, 401);

    // Emergency page: public, shows blood group, unknown token is not an error page.
    const emg = await fetch(`${BASE}/e/${card.emergencyToken}`);
    assert.equal(emg.status, 200);
    assert.ok((await emg.text()).includes("EMERGENCY INFORMATION"));
    assert.ok((await (await fetch(`${BASE}/e/not-a-real-token-xxxxxx`)).text()).includes("not valid"));
    return "identity-only lookup, OTP (wrong/right/no reuse), live approval prompt + renewal, in-app approve, logged read, other staff 403, revoke → 403, emergency page";
  });

  // Phase 3: doctor directory, capacity under parallel booking, payment state machine, cancel → refund, queue.
  await step("booking", async () => {
    const pw = process.env.DEMO_USER_PASSWORD!;
    const signIn = async (email: string) => {
      const r = await fetch(`${BASE}/api/auth/sign-in/email`, {
        method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ email, password: pw }),
      });
      assert.equal(r.status, 200, `sign-in ${email} ${r.status}`);
      return r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    };
    const as = (cookie: string) => async (path: string, method = "GET", body?: unknown) => {
      const r = await fetch(`${BASE}/api/v1${path}`, { method, headers: { cookie, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    };
    const patient = as(await signIn("demo-patient@example.com"));
    const other = as(await signIn("demo-reception@example.com")); // also has the patient role
    const doctor = as(await signIn("demo-doctor@example.com"));

    const { doctors } = await (await fetch(`${BASE}/api/v1/doctors`)).json();
    assert.ok(doctors.length >= 12, "doctor directory");
    assert.equal((await fetch(`${BASE}/doctors`, { redirect: "manual" })).status, 200, "/doctors is public");

    // A capacity-1 session tomorrow, created by the demo doctor through the API.
    const { body: sess } = await doctor("/doctor/sessions");
    assert.ok(Array.isArray(sess.sessions));
    const { rows: [aff] } = await pool.query(
      "select a.id from doctor_affiliations a join doctors d on d.user_id = a.doctor_id where d.bmdc_reg_no = 'DEMO-A-00001' limit 1");
    const tomorrow = new Date(Date.now() + 6 * 3600_000 + 86400_000).toISOString().slice(0, 10);
    assert.equal((await doctor("/doctor/sessions", "POST", { affiliationId: aff.id, date: "2020-01-01", start: "09:00", end: "10:00", capacity: 1 })).status, 400, "past session refused");
    const made = await doctor("/doctor/sessions", "POST", { affiliationId: aff.id, date: tomorrow, start: "06:00", end: "06:30", capacity: 1 });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const sessionId = made.body.id;
    try {
      // Two patients race for the last seat: exactly one wins.
      const race = await Promise.all([patient("/appointments", "POST", { sessionId }), other("/appointments", "POST", { sessionId })]);
      assert.deepEqual(race.map((r) => r.status).sort(), [201, 409], `race ${race.map((r) => r.status)}`);
      const mine = race.find((r) => r.status === 201)!;
      const winner = race[0].status === 201 ? patient : other;
      assert.equal((await winner("/appointments", "POST", { sessionId })).status, 409, "no double booking");
      assert.equal(mine.body.serialNo, 1);
      const apptId = mine.body.id;

      // Fail, then retry and pay.
      const p1 = await winner(`/appointments/${apptId}/payments`, "POST", { method: "bkash" });
      assert.equal(p1.status, 201);
      assert.equal((await winner(`/payments/${p1.body.id}/confirm`, "POST", { outcome: "fail" })).body.status, "failed");
      const p2 = await winner(`/appointments/${apptId}/payments`, "POST", { method: "nagad" });
      const paid = await winner(`/payments/${p2.body.id}/confirm`, "POST", { outcome: "success" });
      assert.equal(paid.body.status, "paid");
      assert.match(paid.body.receiptNo, /^SSR-\d{8}-\d{6}$/);
      assert.equal((await winner(`/payments/${p2.body.id}/confirm`, "POST", { outcome: "success" })).status, 409, "no double payment");
      assert.equal((await winner(`/appointments/${apptId}/payments`, "POST", { method: "card" })).status, 409, "already paid");
      const otherUser = winner === patient ? other : patient;
      assert.equal((await otherUser(`/payments/${p2.body.id}/confirm`, "POST", { outcome: "success" })).status, 404, "cannot touch others' payments");

      // Cancel → refund; the seat frees up.
      const c = await winner(`/appointments/${apptId}/cancel`, "POST");
      assert.ok(c.status === 200 && c.body.refunded, `cancel ${c.status}`);
      assert.equal((await winner(`/appointments/${apptId}`)).body.payment.status, "refunded");
      const again = await otherUser("/appointments", "POST", { sessionId });
      assert.equal(again.status, 201, "freed seat can be booked");
      assert.equal(again.body.serialNo, 2, "cancelled serials are not reused");
      const cash = await otherUser(`/appointments/${again.body.id}/payments`, "POST", { method: "cash" });
      assert.ok(cash.status === 201 && cash.body.checkoutUrl === null, "cash has no online checkout");
      assert.equal((await otherUser(`/payments/${cash.body.id}/confirm`, "POST", { outcome: "success" })).status, 409, "cash is paid at the counter");

      const { orgs } = (await other("/checkin/orgs")).body;
      assert.equal((await other(`/checkin/queue?orgId=${orgs[0].id}`)).status, 200);
      assert.equal((await patient(`/checkin/queue?orgId=${orgs[0].id}`)).status, 403, "queue is staff-only");
    } finally {
      await pool.query("delete from doctor_sessions where id = $1", [sessionId]);
    }
    return "public directory, past session refused, 1-seat race (201+409), no double booking, fail→retry→paid+receipt, no double pay, cancel→refund, serials not reused, cash, staff-only queue";
  });

  // Phase 4: scopes gate reports and prescriptions, every access is logged, hospitals add but cannot browse, uploads are checked.
  await step("records", async () => {
    const patient = apiAs(await demoSignIn("demo-patient@example.com"));
    const reception = apiAs(await demoSignIn("demo-reception@example.com")); // also has the patient role
    const doctor = apiAs(await demoSignIn("demo-doctor@example.com"));
    const card = (await patient("/card")).body;
    const { orgs } = (await reception("/checkin/orgs")).body;
    const orgId = orgs[0].id;
    const { doctors } = (await reception(`/checkin/doctors?orgId=${orgId}`)).body;
    const me = (await doctor("/me")).body;
    const doctorId = (doctors.find((d: { id: string }) => d.id === me.id) ?? doctors[0]).id;
    const grant = async (scopes: string[]) => {
      const look = (await reception("/checkin/lookup", "POST", { orgId, healthId: card.healthId })).body;
      const r = await reception("/checkin/requests", "POST", { orgId, cardId: look.cardId, doctorId, scopes, durationHours: 1 });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const ok = await patient(`/card/requests/${r.body.requestId}`, "POST", { action: "approve" });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      return ok.body.grant.id as string;
    };
    const logs = async (g: string) => (await pool.query("select count(*)::int n from access_logs where grant_id = $1", [g])).rows[0].n as number;
    const created: { reports: string[]; records: string[] } = { reports: [], records: [] };
    const pdf = new TextEncoder().encode("%PDF-1.4\n% smoke test file\n%%EOF\n");
    try {
      // Summary-only consent: no reports or past prescriptions, but the doctor can write today's record.
      const g1 = await grant(["summary"]);
      assert.equal((await doctor(`/doctor/patients/${g1}/reports`)).status, 403, "reports need the reports scope");
      assert.equal((await doctor(`/doctor/patients/${g1}/records`)).status, 403, "past records need the prescriptions scope");
      assert.equal((await doctor(`/doctor/patients/${g1}/records`, "POST", { items: [] })).status, 400, "empty record refused");
      const rec = await doctor(`/doctor/patients/${g1}/records`, "POST", {
        notes: "Smoke test visit", items: [{ medicineName: "Paracetamol", dose: "500 mg", frequency: "1+1+1", days: 3 }],
      });
      assert.equal(rec.status, 201, JSON.stringify(rec.body));
      created.records.push(rec.body.id);
      assert.equal((await reception(`/doctor/patients/${g1}/records`, "POST", { notes: "x", items: [] })).status, 403, "non-doctors cannot write");
      assert.equal((await patient(`/card/grants/${g1}`, "DELETE")).status, 200);
      assert.equal((await doctor(`/doctor/patients/${g1}/records`, "POST", { notes: "late", items: [] })).status, 403, "revoked grant cannot write");

      // Hospital adds a report by Health ID but cannot list the patient's file.
      const up = await reception("/checkin/reports", "POST", uploadForm(pdf, { orgId, healthId: card.healthId, title: "Smoke upload", kind: "lab" }));
      assert.equal(up.status, 201, JSON.stringify(up.body));
      created.reports.push(up.body.id);
      assert.equal((await reception(`/records/reports/${up.body.id}`)).status, 404, "staff cannot open the report they added");
      assert.equal((await patient("/checkin/reports", "POST", uploadForm(pdf, { orgId, healthId: card.healthId, title: "x", kind: "lab" }))).status, 403, "patients cannot upload for others");

      // Patient uploads: wrong first bytes and oversized files are refused.
      const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
      assert.equal((await patient("/records/reports", "POST", uploadForm(html, { title: "fake.pdf", kind: "lab" }))).status, 400, "content sniffing");
      const big = new Uint8Array(4 * 1024 * 1024 + 1); big.set(pdf);
      assert.equal((await patient("/records/reports", "POST", uploadForm(big, { title: "big", kind: "lab" }))).status, 400, "size cap");
      const own = await patient("/records/reports", "POST", uploadForm(pdf, { title: "Smoke own", kind: "other" }));
      assert.equal(own.status, 201, JSON.stringify(own.body));
      created.reports.push(own.body.id);
      const mine = (await patient("/records/reports")).body as { id: string }[];
      assert.ok(mine.some((r) => r.id === up.body.id) && mine.some((r) => r.id === own.body.id), "patient sees hospital and own uploads");
      const detail = await patient(`/records/reports/${own.body.id}`);
      assert.ok(detail.status === 200 && detail.body.url && !("fileKey" in detail.body.report), "detail has a link, never the storage key");

      // Real files never go to free-tier Gemini.
      if (process.env.GEMINI_PAID_TIER !== "true") {
        const sum = await patient(`/records/reports/${own.body.id}/summary`, "POST", { lang: "en" });
        assert.equal(sum.status, geminiConfigured() ? 403 : 503, `non-sample report must not be summarized: ${JSON.stringify(sum.body)}`);
      }

      // Full consent: list and download, each logged.
      const g2 = await grant(["summary", "reports", "prescriptions"]);
      const before = await logs(g2);
      const list = await doctor(`/doctor/patients/${g2}/reports`);
      assert.equal(list.status, 200, JSON.stringify(list.body));
      assert.ok(list.body.some((r: { id: string }) => r.id === up.body.id) && !("fileKey" in list.body[0]), "doctor list, no storage key");
      const dl = await doctor(`/doctor/patients/${g2}/reports/${up.body.id}`);
      assert.equal(dl.status, 200);
      assert.equal(new TextDecoder().decode((await (await fetch(dl.body.url)).arrayBuffer()).slice(0, 5)), "%PDF-", "signed link serves the file");
      const recs = await doctor(`/doctor/patients/${g2}/records`);
      assert.ok(recs.body.some((r: { id: string; prescription: { items: unknown[] } | null }) => r.id === rec.body.id && r.prescription?.items.length === 1), "past record with prescription");
      assert.equal(await logs(g2), before + 3, "list, download and records read are each logged");
      assert.equal((await reception(`/doctor/patients/${g2}/reports`)).status, 403, "only the named doctor");
      assert.equal((await patient(`/card/grants/${g2}`, "DELETE")).status, 200);
      assert.equal((await doctor(`/doctor/patients/${g2}/reports/${up.body.id}`)).status, 403, "revoked grant cannot download");
    } finally {
      if (created.records.length) await pool.query("delete from medical_records where id = any($1)", [created.records]);
      if (created.reports.length) {
        const { rows } = await pool.query("delete from diagnostic_reports where id = any($1) returning file_key", [created.reports]);
        await Promise.all(rows.map((r) => deleteObject(r.file_key)));
      }
    }
    return "summary scope 403 on reports/records, write record + prescription, revoke stops writes, hospital upload without listing, sniff + size cap, no storage key sent, free tier refuses real files, logged list/download/read, signed link";
  });

  // Phase 5: owner-only tracker writes (no IDOR), real dose slots only, one row per dose, emergency phrases, CHW add-not-browse.
  await step("tracker", async () => {
    const patient = apiAs(await demoSignIn("demo-patient@example.com"));
    const other = apiAs(await demoSignIn("demo-reception@example.com")); // a different patient
    const otherId = (await other("/me")).body.id;
    const chw = apiAs(await demoSignIn("demo-chw@example.com"));
    const me = (await patient("/me")).body;
    const card = (await patient("/card")).body;
    const startedAt = new Date();
    const made: { schedules: string[]; logs: string[]; children: string[] } = { schedules: [], logs: [], children: [] };
    try {
      // A dose time 30 minutes from now (markable: up to 60 minutes early is allowed).
      const t = new Date(Math.floor((Date.now() + 30 * 60_000) / 60_000) * 60_000);
      const dhaka = new Date(t.getTime() + 6 * 3_600_000).toISOString();
      const hhmm = dhaka.slice(11, 16);
      const med = await patient("/tracker/medications", "POST", { name: "Smoke test medicine", dose: "1 tablet", times: [hhmm] });
      assert.equal(med.status, 201, JSON.stringify(med.body));
      made.schedules.push(med.body.id);
      const dose = { scheduleId: med.body.id, scheduledAt: t.toISOString() };
      assert.equal((await patient("/tracker/doses", "POST", { ...dose, status: "taken" })).status, 200);
      assert.equal((await patient("/tracker/doses", "POST", { ...dose, status: "skipped" })).status, 200);
      const { rows } = await pool.query("select status from dose_logs where schedule_id = $1", [med.body.id]);
      assert.deepEqual(rows.map((r) => r.status), ["skipped"], "one row per dose; the answer can change");
      assert.equal((await patient("/tracker/doses", "POST", { ...dose, scheduledAt: new Date(t.getTime() + 60_000).toISOString(), status: "taken" })).status, 400, "not a dose time");
      assert.equal((await other("/tracker/doses", "POST", { ...dose, status: "taken" })).status, 404, "cannot log someone else's dose");
      assert.equal((await other(`/tracker/medications/${med.body.id}/stop`, "POST")).status, 404, "cannot stop someone else's medicine");
      const overview = (await patient("/tracker/medications")).body;
      const sameDhakaDay = dhaka.slice(0, 10) === new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10); // false 23:30-24:00
      if (sameDhakaDay) assert.ok(overview.today.some((d: { scheduleId: string; status: string }) => d.scheduleId === med.body.id && d.status === "skipped"), "today shows the dose");
      assert.ok("percent" in overview.adherence7 && "owed" in overview.adherence30, "adherence returned");
      assert.equal((await patient(`/tracker/medications/${med.body.id}/stop`, "POST")).status, 200);
      const after = (await patient("/tracker/medications")).body;
      assert.ok(!after.medicines.find((m: { id: string }) => m.id === med.body.id)?.active, "stopped medicine is no longer active");
      assert.equal((await patient("/tracker/doses", "POST", { ...dose, status: "taken" })).status, 400, "no dose is owed after stopping");

      // Health log: validated per kind; emergency phrases flagged; private to the patient.
      const bp = await patient("/tracker/logs", "POST", { kind: "bp", value: { systolic: 128, diastolic: 82 } });
      assert.equal(bp.status, 201, JSON.stringify(bp.body));
      made.logs.push(bp.body.id);
      assert.equal(bp.body.emergency, false);
      assert.equal((await patient("/tracker/logs", "POST", { kind: "bp", value: { systolic: 70, diastolic: 120 } })).status, 400, "impossible reading");
      const sym = await patient("/tracker/logs", "POST", { kind: "symptom", value: { text: "chest pain since morning", severity: 3 } });
      made.logs.push(sym.body.id);
      assert.equal(sym.body.emergency, true, "emergency phrase detected");
      assert.ok(!(await other("/tracker/logs")).body.some((l: { id: string }) => l.id === bp.body.id), "logs are private");

      // Children: owner-only, known vaccine codes only.
      const kid = await patient("/tracker/children", "POST", { name: "Smoke Child", dob: "2026-01-10" });
      assert.equal(kid.status, 201, JSON.stringify(kid.body));
      made.children.push(kid.body.id);
      assert.equal((await patient(`/tracker/children/${kid.body.id}/vaccines`, "POST", { code: "penta1", givenOn: "2026-02-21" })).status, 200);
      assert.equal((await patient(`/tracker/children/${kid.body.id}/vaccines`, "POST", { code: "made-up", givenOn: "2026-02-21" })).status, 400);
      assert.equal((await patient(`/tracker/children/${kid.body.id}/vaccines`, "POST", { code: "bcg", givenOn: "2025-12-01" })).status, 400, "before birth");
      assert.equal((await other(`/tracker/children/${kid.body.id}/vaccines`, "POST", { code: "bcg", givenOn: "2026-01-10" })).status, 404, "not your child");
      const kids = (await patient("/tracker/children")).body;
      assert.equal(kids.find((k: { id: string }) => k.id === kid.body.id).vaccines.find((v: { code: string }) => v.code === "penta1").status, "given");

      // Pregnancy: one active at a time.
      const lmp = new Date(Date.now() - 70 * 86_400_000).toISOString().slice(0, 10);
      const preg = await other("/tracker/pregnancy", "POST", { lmp });
      assert.equal(preg.status, 201, JSON.stringify(preg.body));
      assert.equal((await other("/tracker/pregnancy", "POST", { lmp })).status, 409, "only one active pregnancy");
      assert.equal((await other("/tracker/pregnancy")).body.weeks, 10);
      assert.equal((await other("/tracker/pregnancy/end", "POST")).status, 200);

      // CHW: add a visit (+ BP) by Health ID, logged for the patient; cannot read the patient's tracker.
      const logsBefore = (await pool.query("select count(*)::int n from access_logs where patient_id = $1 and action = 'chw_visit'", [me.id])).rows[0].n;
      const visit = await chw("/chw/visits", "POST", { healthId: card.healthId, notes: "Smoke test visit", bp: { systolic: 140, diastolic: 90 } });
      assert.equal(visit.status, 201, JSON.stringify(visit.body));
      assert.equal((await pool.query("select count(*)::int n from access_logs where patient_id = $1 and action = 'chw_visit'", [me.id])).rows[0].n, logsBefore + 1, "visit is logged");
      assert.ok((await patient("/tracker/visits")).body.some((v: { id: string }) => v.id === visit.body.id), "patient sees the visit");
      assert.ok(!(await chw("/tracker/logs")).body.some((l: { value: { systolic?: number } }) => l.value.systolic === 140), "CHW sees only their own tracker");
      assert.equal((await other("/chw/visits", "POST", { healthId: card.healthId, notes: "x" })).status, 403, "only CHWs record visits");
      assert.equal((await chw("/chw/visits", "POST", { healthId: card.healthId, notes: "x", referredOrgId: randomUUID() })).status, 400, "unknown referral hospital");
    } finally {
      if (made.schedules.length) await pool.query("delete from medication_schedules where id = any($1)", [made.schedules]);
      if (made.logs.length) await pool.query("delete from health_logs where id = any($1)", [made.logs]);
      if (made.children.length) await pool.query("delete from children where id = any($1)", [made.children]);
      await pool.query("delete from pregnancies where patient_id = $1 and created_at >= $2", [otherId, startedAt]);
      await pool.query("delete from health_logs where patient_id = $1 and recorded_by <> $1 and logged_at >= $2", [me.id, startedAt]);
      await pool.query("delete from chw_visits where patient_id = $1 and visited_at >= $2", [me.id, startedAt]);
    }
    return "dose slots only, one row per dose, no IDOR on doses/medicines/children, stop keeps history, readings validated, emergency phrase flagged, logs private, one active pregnancy, CHW visit by Health ID logged + no browsing";
  });

  // Phase 6: SOS assigns the nearest free demo ambulance, double tap returns the same trip, owner-only tick/cancel,
  // and every end (cancel, completion) frees the ambulance. Restores the fleet afterwards.
  await step("ambulance", async () => {
    const patient = apiAs(await demoSignIn("demo-patient@example.com"));
    const other = apiAs(await demoSignIn("demo-reception@example.com"));
    const me = (await patient("/me")).body;
    const pickup = { lat: 23.8069, lng: 90.3687 };
    // A trip left open by manual testing would turn the first request into a "double tap": end it and free its ambulance.
    await pool.query(`with ended as (update ambulance_requests set status = 'cancelled', cancelled_at = now()
      where patient_id = $1 and status in ('assigned','en_route','arrived','to_hospital') returning ambulance_id)
      update ambulances set status = 'available' where id in (select ambulance_id from ended)`, [me.id]);
    const fleetBefore = (await pool.query("select id, kind, status, lat, lng, location_updated_at from ambulances")).rows;
    const made: string[] = [];
    const ambOf = async (id: string) => (await pool.query(
      "select a.id, a.kind, a.status, a.lat, a.lng from ambulance_requests r join ambulances a on a.id = r.ambulance_id where r.id = $1", [id])).rows[0];
    try {
      assert.equal((await patient("/sos", "POST", { lat: 51.5, lng: -0.1 })).status, 400, "pickup outside Bangladesh");
      const sos = await patient("/sos", "POST", { ...pickup, needIcu: true });
      assert.equal(sos.status, 201, JSON.stringify(sos.body));
      made.push(sos.body.id);
      const again = await patient("/sos", "POST", { ...pickup, needIcu: true });
      assert.deepEqual([again.status, again.body.id], [200, sos.body.id], "double tap returns the same trip");
      const amb = await ambOf(sos.body.id);
      assert.equal(amb.status, "dispatched");
      if (fleetBefore.some((a) => a.status === "available" && a.kind === "icu")) assert.equal(amb.kind, "icu", "ICU ambulance preferred");

      assert.equal((await other(`/sos/${sos.body.id}/tick`, "POST")).status, 404, "cannot advance someone else's trip");
      assert.equal((await other(`/sos/${sos.body.id}/cancel`, "POST")).status, 404, "cannot cancel someone else's trip");
      assert.equal((await other("/realtime/my-trip", "POST", { userId: me.id })).status, 401, "cannot seal another patient's live trip");
      const tick = await patient(`/sos/${sos.body.id}/tick`, "POST");
      assert.ok(["assigned", "en_route"].includes(tick.body.status), JSON.stringify(tick.body));

      assert.equal((await patient(`/sos/${sos.body.id}/cancel`, "POST")).status, 200);
      assert.equal((await ambOf(sos.body.id)).status, "available", "cancel frees the ambulance");
      assert.equal((await patient(`/sos/${sos.body.id}/cancel`, "POST")).status, 409, "already ended");

      // Two SOS at the same moment both get an ambulance, and different ones (no false "none free").
      const otherId = (await other("/me")).body.id;
      await pool.query(`with ended as (update ambulance_requests set status = 'cancelled', cancelled_at = now()
        where patient_id = $1 and status in ('assigned','en_route','arrived','to_hospital') returning ambulance_id)
        update ambulances set status = 'available' where id in (select ambulance_id from ended)`, [otherId]);
      const [a1, a2] = await Promise.all([patient("/sos", "POST", pickup), other("/sos", "POST", pickup)]);
      assert.deepEqual([a1.status, a2.status], [201, 201], JSON.stringify([a1.body, a2.body]));
      made.push(a1.body.id, a2.body.id);
      assert.notEqual((await ambOf(a1.body.id)).id, (await ambOf(a2.body.id)).id, "different ambulances");
      assert.equal((await patient(`/sos/${a1.body.id}/cancel`, "POST")).status, 200);
      assert.equal((await other(`/sos/${a2.body.id}/cancel`, "POST")).status, 200);

      // Completion: pretend the trip started 3 hours ago, then one tick finishes it and frees the ambulance.
      const trip = await patient("/sos", "POST", pickup);
      assert.equal(trip.status, 201, JSON.stringify(trip.body));
      made.push(trip.body.id);
      await pool.query("update ambulance_requests set assigned_at = now() - interval '3 hours' where id = $1", [trip.body.id]);
      assert.equal((await patient(`/sos/${trip.body.id}/tick`, "POST")).body.status, "completed");
      const done = (await pool.query("select status, en_route_at, arrived_at, completed_at from ambulance_requests where id = $1", [trip.body.id])).rows[0];
      assert.ok(done.status === "completed" && done.en_route_at && done.arrived_at && done.completed_at, "all steps stamped");
      const freed = await ambOf(trip.body.id);
      assert.equal(freed.status, "available", "completion frees the ambulance");
      assert.equal(freed.lat, Math.round(freed.lat * 100) / 100, "public fleet position is rounded (no exact pickup on /map)");
    } finally {
      if (made.length) await pool.query("delete from ambulance_requests where id = any($1)", [made]);
      for (const a of fleetBefore) {
        await pool.query("update ambulances set status = $2, lat = $3, lng = $4, location_updated_at = $5 where id = $1", [a.id, a.status, a.lat, a.lng, a.location_updated_at]);
      }
    }
    return "pickup validated, nearest free (ICU) ambulance dispatched, double tap = same trip, 2 parallel SOS = 2 ambulances, no IDOR on tick/cancel/live query, cancel + completion free the ambulance, steps stamped";
  });

  // Medicine: public search, 2-hour holds against reported stock, no overselling under a race, pharmacy collect and stock edits.
  await step("medicine", async () => {
    const patient = apiAs(await demoSignIn("demo-patient@example.com"));
    const other = apiAs(await demoSignIn("demo-reception@example.com"));
    const shop = apiAs(await demoSignIn("demo-pharmacy@example.com"));
    const [inv] = (await pool.query(`select i.id, i.on_hand, i.price_bdt, i.pharmacy_id, p.is_24h, o.lat, o.lng from medicine_inventory i
      join organizations o on o.id = i.pharmacy_id join pharmacies p on p.org_id = o.id
      where o.name = 'Shefa Pharmacy' order by i.id limit 1`)).rows;
    assert.ok(inv, "no stock at Shefa Pharmacy; run npm run db:seed");
    const ids = [(await patient("/me")).body.id, (await other("/me")).body.id];
    await pool.query("delete from medicine_reservations where inventory_id = $1 and patient_id = any($2)", [inv.id, ids]);
    // Open around the clock for the test, with 5 on the shelf; restored below.
    await pool.query("update pharmacies set is_24h = true where org_id = $1", [inv.pharmacy_id]);
    await pool.query("update medicine_inventory set on_hand = 5 where id = $1", [inv.id]);
    try {
      const name = (await pool.query("select m.generic_name from medicines m join medicine_inventory i on i.medicine_id = m.id where i.id = $1", [inv.id])).rows[0].generic_name;
      // Searched from the shop's own location so it ranks first (results are capped).
      const searchUrl = `${BASE}/api/v1/medicines?q=${encodeURIComponent(name.slice(0, 5))}&lat=${inv.lat}&lng=${inv.lng}`;
      const search = await (await fetch(searchUrl)).json();
      const hit = search.results.find((r: { inventoryId: string }) => r.inventoryId === inv.id);
      assert.equal(hit?.available, 5, "signed-out search shows reported units");
      assert.ok(!("onHand" in hit), "raw counts stay internal");

      const h = await patient("/medicine-holds", "POST", { inventoryId: inv.id, qty: 3 });
      assert.equal(h.status, 201, JSON.stringify(h.body));
      assert.equal((await patient("/medicine-holds", "POST", { inventoryId: inv.id, qty: 1 })).status, 409, "one hold per item");
      const short = await other("/medicine-holds", "POST", { inventoryId: inv.id, qty: 3 });
      assert.equal(short.status, 409);
      assert.match(short.body.error, /Only 2/);
      assert.equal((await shop(`/pharmacy/stock/${inv.id}`, "PATCH", { onHand: 2 })).status, 409, "stock below held units refused");
      assert.equal((await patient(`/pharmacy/stock/${inv.id}`, "PATCH", { onHand: 9 })).status, 403, "patients cannot edit stock");
      const board = await shop(`/pharmacy/stock?orgId=${inv.pharmacy_id}`);
      assert.ok(board.body.holds.some((x: { id: string }) => x.id === h.body.id), "pharmacy sees the hold");
      assert.equal((await shop(`/pharmacy/holds/${h.body.id}/collect`, "POST")).status, 200);
      assert.equal((await pool.query("select on_hand from medicine_inventory where id = $1", [inv.id])).rows[0].on_hand, 2, "collect lowers stock");
      assert.equal((await patient(`/medicine-holds/${h.body.id}/cancel`, "POST")).status, 404, "collected hold cannot be cancelled");

      // Last unit, two people at once: exactly one gets it.
      await pool.query("update medicine_inventory set on_hand = 1 where id = $1", [inv.id]);
      const race = await Promise.all([patient, other].map((c) => c("/medicine-holds", "POST", { inventoryId: inv.id, qty: 1 })));
      assert.deepEqual(race.map((r) => r.status).sort(), [201, 409], JSON.stringify(race.map((r) => r.body)));
      // An expired hold frees its units with no cleanup job.
      await pool.query("update medicine_reservations set expires_at = now() - interval '1 minute' where inventory_id = $1 and status = 'held'", [inv.id]);
      const after = await (await fetch(searchUrl)).json();
      assert.equal(after.results.find((r: { inventoryId: string }) => r.inventoryId === inv.id)?.available, 1, "expired hold no longer counts");
    } finally {
      await pool.query("delete from medicine_reservations where inventory_id = $1 and patient_id = any($2)", [inv.id, ids]);
      await pool.query("update medicine_inventory set on_hand = $2, price_bdt = $3 where id = $1", [inv.id, inv.on_hand, inv.price_bdt]);
      await pool.query("update pharmacies set is_24h = $2 where org_id = $1", [inv.pharmacy_id, inv.is_24h]);
    }
    return "public search, hold/one-per-item/only-N, stock edit below holds refused, collect lowers stock, last-unit race = 1 winner, expiry frees units";
  });

  // Blood: consent-gated donor contact, request cap, bank inventory and drives restricted to their own staff.
  await step("blood", async () => {
    const patient = apiAs(await demoSignIn("demo-patient@example.com"));
    const other = apiAs(await demoSignIn("demo-reception@example.com"));
    const donor = apiAs(await demoSignIn("demo-donor@example.com"));
    const bank = apiAs(await demoSignIn("demo-bloodbank@example.com"));
    const me = (await patient("/me")).body.id;
    await pool.query("delete from blood_requests where requester_id = $1", [me]);
    const hospitalId = (await pool.query("select org_id from hospitals order by org_id limit 1")).rows[0].org_id;
    const shopId = (await pool.query("select id from organizations where type = 'pharmacy' limit 1")).rows[0].id;
    const donorBefore = (await donor("/donor")).body.donor;
    assert.ok(donorBefore, "demo donor missing; run npm run db:demo-users");
    const [myBank] = (await bank("/blood-bank/inventory")).body.banks;
    const unitsBefore = (await pool.query("select units from blood_inventory where bank_id = $1 and blood_group = 'O-'", [myBank.id])).rows[0]?.units ?? 0;
    const drives: string[] = [];
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    try {
      const pub = await (await fetch(`${BASE}/api/v1/blood`)).json();
      assert.ok(pub.banks.length >= 2 && pub.drives.length >= 1, "public bank stock and drives");
      const req = { hospitalId, bloodGroup: "AB+", units: 2, urgency: "urgent", neededBy: soon };
      assert.equal((await patient("/blood-requests", "POST", { ...req, hospitalId: shopId })).status, 400, "must be a hospital");
      assert.equal((await patient("/blood-requests", "POST", { ...req, neededBy: new Date(Date.now() - 60_000).toISOString() })).status, 400);
      assert.equal((await patient("/blood-requests", "POST", { ...req, orgId: hospitalId })).status, 403, "only staff post for a hospital");
      const r = await patient("/blood-requests", "POST", req);
      assert.equal(r.status, 201, JSON.stringify(r.body));

      const seen = (await donor("/donor/requests")).body.requests.find((x: { id: string }) => x.id === r.body.id);
      assert.ok(seen, "compatible donor sees the request");
      assert.ok(!("requesterId" in seen), "no patient identity for donors");
      assert.deepEqual((await patient(`/blood-requests/${r.body.id}/contacts`)).body.donors, [], "no contact before a yes");
      assert.equal((await donor(`/donor/requests/${r.body.id}`, "POST", { response: "willing" })).status, 200);
      const contacts = (await patient(`/blood-requests/${r.body.id}/contacts`)).body.donors;
      assert.equal(contacts.length, 1);
      assert.equal(contacts[0].phone, donorBefore.phone);
      assert.equal((await other(`/blood-requests/${r.body.id}/contacts`)).status, 404, "nobody else sees donor phones");
      const { phone, ...rest } = donorBefore;
      await donor("/donor", "PUT", { ...rest, phone, contactConsent: false });
      assert.deepEqual((await patient(`/blood-requests/${r.body.id}/contacts`)).body.donors, [], "withdrawn consent hides the phone");
      await donor("/donor", "PUT", { ...rest, phone, contactConsent: true });
      assert.equal((await patient(`/blood-requests/${r.body.id}/close`, "POST", { status: "fulfilled" })).status, 200);
      assert.deepEqual((await patient(`/blood-requests/${r.body.id}/contacts`)).body.donors, [], "closed request hides phones");

      for (let i = 0; i < 3; i++) assert.equal((await patient("/blood-requests", "POST", req)).status, 201);
      assert.equal((await patient("/blood-requests", "POST", req)).status, 409, "open request cap");

      assert.equal((await bank("/blood-bank/inventory", "PUT", { bankId: myBank.id, bloodGroup: "O-", units: unitsBefore + 1 })).status, 200);
      const otherBank = (await pool.query("select id from organizations where type = 'blood_bank' and id <> $1 limit 1", [myBank.id])).rows[0].id;
      assert.equal((await bank("/blood-bank/inventory", "PUT", { bankId: otherBank, bloodGroup: "O-", units: 1 })).status, 403, "own bank only");
      assert.equal((await patient("/blood-bank/inventory", "PUT", { bankId: myBank.id, bloodGroup: "O-", units: 1 })).status, 403);

      const drive = { orgId: myBank.id, title: "Smoke drive", startsAt: soon, address: "Mirpur-10" };
      assert.equal((await bank("/drives", "POST", { ...drive, startsAt: new Date(Date.now() - 60_000).toISOString() })).status, 400);
      const d = await bank("/drives", "POST", drive);
      assert.equal(d.status, 201, JSON.stringify(d.body));
      drives.push(d.body.id);
      assert.equal((await patient("/drives", "POST", drive)).status, 403);
    } finally {
      await pool.query("delete from blood_requests where requester_id = $1", [me]);
      if (drives.length) await pool.query("delete from donation_drives where id = any($1)", [drives]);
      await pool.query("update blood_inventory set units = $2 where bank_id = $1 and blood_group = 'O-'", [myBank.id, unitsBefore]);
      await pool.query("update blood_donors set contact_consent = $2 where user_id = (select user_id from profiles where phone = $1)", [donorBefore.phone, donorBefore.contactConsent]);
    }
    return "hospital-only requests, donor sees no patient identity, phone only after yes + consent + owner + open, cap 3, bank/drive edits own-org only";
  });

  // Gemini: model reachable, and the fictional sample report gets a summary with code-decided flags.
  await step("gemini", async () => {
    if (!geminiConfigured()) return "SKIP  no GEMINI_API_KEY";
    const model = await geminiPing();
    const patient = apiAs(await demoSignIn("demo-patient@example.com"));
    const sample = ((await patient("/records/reports")).body as { id: string; isDemo: boolean }[]).find((r) => r.isDemo);
    assert.ok(sample, "sample report missing; run npm run db:demo-users");
    const sum = await patient(`/records/reports/${sample.id}/summary`, "POST", { lang: "en" });
    assert.equal(sum.status, 200, JSON.stringify(sum.body));
    assert.match(sum.body.summaryMd, /This is not a diagnosis/);
    const hb = sum.body.flaggedValues.find((v: { name: string }) => /haemoglobin|hemoglobin/i.test(v.name));
    assert.equal(hb?.flag, "low", "Hb 10.4 against 12.0-15.5 is marked low by code");
    return `${model}: sample report summarized, ${sum.body.flaggedValues.length} values flagged in code`;
  });

  await pool.end();
  for (const [name, r] of results) console.log(`${name.padEnd(15)} ${r}`);
  if (results.some(([, r]) => r.startsWith("FAIL"))) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });
