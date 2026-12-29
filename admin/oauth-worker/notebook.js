// API behind the learning notebook page (/cekydelearningnotebook/), served
// by the same Worker as the /admin login under /notebook/*. Records live in
// the D1 database bound as NOTEBOOK_DB; the password is the Worker secret
// NOTEBOOK_PASSWORD (set through .github/workflows/set-cloudflare-secrets.yml).
// Neither ever appears in the public repo. If either is missing, every
// /notebook/* route answers 503 not_configured and the login routes in
// worker.js keep working.
//
//   POST   /notebook/login             {password} -> {token, expires}
//   GET    /notebook/corrections       -> {corrections: [...newest first]}
//   POST   /notebook/corrections       {said, correct, note?, example?, language?} -> 201 record
//   POST   /notebook/corrections/import {records: [{said, correct, note?, example?, language?, created_at?}]}
//                                       -> {imported, skipped}  (all or nothing; same said + correct skipped)
//   DELETE /notebook/corrections/<id>  -> 204
//
// Everything but login needs "Authorization: Bearer <token>". Tokens are
// "v1.<expiry unix seconds>.<HMAC>", keyed by the password, so changing the
// password signs every device out.

const SITE_ORIGIN = "https://ce-ky.github.io";
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const TOKEN_TTL_SECONDS = 180 * 24 * 60 * 60;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_MAX_FAILURES = 10;
const MAX_BODY_BYTES = 20 * 1024;
const MAX_FIELD_LENGTH = 2000;
const MAX_IMPORT_BYTES = 1024 * 1024;
const MAX_IMPORT_RECORDS = 500;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const FIELDS = ["said", "correct", "note", "example", "language"];
const REQUIRED_FIELDS = ["said", "correct"];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS corrections (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     said TEXT NOT NULL,
     correct TEXT NOT NULL,
     note TEXT NOT NULL DEFAULT '',
     example TEXT NOT NULL DEFAULT '',
     language TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS login_failures_ip_at ON login_failures (ip, at)`,
];

let schemaReady = false;

export function notebookStatus(env) {
  return {
    has_notebook_db: Boolean(env.NOTEBOOK_DB),
    has_notebook_password: Boolean(env.NOTEBOOK_PASSWORD),
  };
}

export async function handleNotebook(request, env, url) {
  const cors = corsHeaders(request.headers.get("Origin"));
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  const respond = (status, body) => jsonResponse(status, body, cors);

  try {
    if (!env.NOTEBOOK_DB || !env.NOTEBOOK_PASSWORD) {
      return respond(503, { error: "not_configured" });
    }
    const db = env.NOTEBOOK_DB;
    await ensureSchema(db);

    const path = url.pathname.replace(/\/+$/, "");
    if (path === "/notebook/login" && request.method === "POST") {
      return await login(request, env, db, respond);
    }

    if (!(await isAuthorized(request, env.NOTEBOOK_PASSWORD))) {
      return respond(401, { error: "unauthorized" });
    }

    if (path === "/notebook/corrections" && request.method === "GET") {
      return await listCorrections(db, respond);
    }
    if (path === "/notebook/corrections" && request.method === "POST") {
      return await createCorrection(request, db, respond);
    }
    if (path === "/notebook/corrections/import" && request.method === "POST") {
      return await importCorrections(request, db, respond);
    }
    const match = path.match(/^\/notebook\/corrections\/(\d+)$/);
    if (match && request.method === "DELETE") {
      return await deleteCorrection(db, Number(match[1]), respond);
    }
    return respond(404, { error: "not_found" });
  } catch (err) {
    console.error("notebook error", err && err.stack || err);
    return respond(500, { error: "server_error" });
  }
}

// ---------- HTTP helpers ----------

function corsHeaders(origin) {
  const allowed = origin && (origin === SITE_ORIGIN || LOCAL_ORIGIN.test(origin));
  return allowed ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { Vary: "Origin" };
}

function jsonResponse(status, body, headers) {
  if (body === null) return new Response(null, { status, headers });
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}

const TOO_LARGE = Symbol("too large");

// Returns the parsed JSON object; TOO_LARGE if the body is over maxBytes;
// null if it is not JSON or not an object.
async function readJsonObject(request, maxBytes = MAX_BODY_BYTES) {
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > maxBytes) return TOO_LARGE;
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) return TOO_LARGE;
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch (e) {
    return null;
  }
}

// ---------- Password and tokens ----------

async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function base64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(password, payload) {
  const keyBytes = await sha256("notebook-session:" + password);
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return base64url(new Uint8Array(sig));
}

async function makeToken(password, expires) {
  const payload = "v1." + expires;
  return payload + "." + (await sign(password, payload));
}

async function isAuthorized(request, password) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer (v1\.(\d+))\.([A-Za-z0-9_-]+)$/);
  if (!match) return false;
  if (Number(match[2]) <= Math.floor(Date.now() / 1000)) return false;
  const expected = await sign(password, match[1]);
  const enc = new TextEncoder();
  return equalBytes(enc.encode(expected), enc.encode(match[3]));
}

async function login(request, env, db, respond) {
  const body = await readJsonObject(request);
  if (!body || typeof body.password !== "string") {
    return respond(400, { error: "invalid", field: "password" });
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Math.floor(Date.now() / 1000);
  const recent = await db
    .prepare("SELECT COUNT(*) AS n FROM login_failures WHERE ip = ? AND at > ?")
    .bind(ip, now - LOGIN_WINDOW_SECONDS)
    .first();
  if (recent && recent.n >= LOGIN_MAX_FAILURES) {
    return respond(429, { error: "too_many_attempts" });
  }

  const ok = equalBytes(await sha256(body.password), await sha256(env.NOTEBOOK_PASSWORD));
  if (!ok) {
    await db.batch([
      db.prepare("INSERT INTO login_failures (ip, at) VALUES (?, ?)").bind(ip, now),
      db.prepare("DELETE FROM login_failures WHERE at < ?").bind(now - 24 * 60 * 60),
    ]);
    return respond(401, { error: "wrong_password" });
  }

  const expires = now + TOKEN_TTL_SECONDS;
  return respond(200, { token: await makeToken(env.NOTEBOOK_PASSWORD, expires), expires });
}

// ---------- Corrections ----------

async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  schemaReady = true;
}

async function listCorrections(db, respond) {
  const { results } = await db
    .prepare(
      "SELECT id, said, correct, note, example, language, created_at FROM corrections " +
      "ORDER BY created_at DESC, id DESC")
    .all();
  return respond(200, { corrections: results || [] });
}

// The record's fields as stored (strings, trimmed), or the first bad field.
function cleanRecord(body) {
  const record = {};
  for (const field of FIELDS) {
    let value = body[field] == null ? "" : body[field];
    if (typeof value !== "string") return { field };
    value = value.trim();
    if (value.length > MAX_FIELD_LENGTH) return { field };
    if (!value && REQUIRED_FIELDS.includes(field)) return { field };
    record[field] = value;
  }
  return { record };
}

async function createCorrection(request, db, respond) {
  const body = await readJsonObject(request);
  if (!body || body === TOO_LARGE) return respond(400, { error: "invalid", field: "body" });

  const { record, field } = cleanRecord(body);
  if (!record) return respond(400, { error: "invalid", field });

  const row = await db
    .prepare(
      "INSERT INTO corrections (said, correct, note, example, language, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?) RETURNING id, said, correct, note, example, language, created_at")
    .bind(record.said, record.correct, record.note, record.example, record.language, new Date().toISOString())
    .first();
  return respond(201, row);
}

// A stored date: "2026-12-21T12:00:00.000Z". Refuses dates that don't exist
// (2026-02-30 would otherwise roll over to March).
function cleanDate(value) {
  if (typeof value !== "string" || !ISO_UTC.test(value)) return null;
  const date = new Date(value);
  if (isNaN(date)) return null;
  const iso = date.toISOString();
  return iso.slice(0, 19) === value.slice(0, 19) ? iso : null;
}

// Many records at once, from the page's import. Every record is checked
// first; then the ones whose said + correct are not saved yet (nor earlier
// in the same import) go in with one statement, so it is all or nothing.
// The records travel as one JSON parameter: no SQL text from the page runs.
async function importCorrections(request, db, respond) {
  const body = await readJsonObject(request, MAX_IMPORT_BYTES);
  if (body === TOO_LARGE) return respond(413, { error: "too_large" });
  if (!body) return respond(400, { error: "invalid", field: "body" });
  const records = body.records;
  if (!Array.isArray(records) || !records.length) return respond(400, { error: "invalid", field: "records" });
  if (records.length > MAX_IMPORT_RECORDS) return respond(413, { error: "too_large" });

  const now = new Date().toISOString();
  const cleaned = [];
  for (let index = 0; index < records.length; index++) {
    const item = records[index];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return respond(400, { error: "invalid", index, field: "record" });
    }
    const { record, field } = cleanRecord(item);
    if (!record) return respond(400, { error: "invalid", index, field });
    if (item.created_at == null || item.created_at === "") {
      record.created_at = now;
    } else {
      record.created_at = cleanDate(item.created_at);
      if (!record.created_at) return respond(400, { error: "invalid", index, field: "created_at" });
    }
    cleaned.push(record);
  }

  const key = (r) => r.said + "\u0000" + r.correct;
  const { results } = await db.prepare("SELECT said, correct FROM corrections").all();
  const seen = new Set((results || []).map(key));
  const kept = [];
  for (const record of cleaned) {
    if (seen.has(key(record))) continue;
    seen.add(key(record));
    kept.push(record);
  }

  if (kept.length) {
    await db
      .prepare(
        "INSERT INTO corrections (said, correct, note, example, language, created_at) " +
        "SELECT json_extract(value, '$.said'), json_extract(value, '$.correct'), " +
        "json_extract(value, '$.note'), json_extract(value, '$.example'), " +
        "json_extract(value, '$.language'), json_extract(value, '$.created_at') " +
        "FROM json_each(?) ORDER BY key")
      .bind(JSON.stringify(kept))
      .run();
  }
  return respond(200, { imported: kept.length, skipped: cleaned.length - kept.length });
}

async function deleteCorrection(db, id, respond) {
  const result = await db.prepare("DELETE FROM corrections WHERE id = ?").bind(id).run();
  if (!result.meta || !result.meta.changes) return respond(404, { error: "not_found" });
  return respond(204, null);
}
