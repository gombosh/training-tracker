import { findDataLoss } from "./guard.js";
import { servePage, pagesApi } from "./pages.js";

const MAX_BYTES = 500_000;
const KEEP_VERSIONS = 500;
const MIN_PASSCODE = 16;

export default {
  async fetch(request, env) {
    const reply = (status, body) =>
      Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

    const path = new URL(request.url).pathname;
    const isPages = path === "/pages" || path.startsWith("/pages/");
    if ((path === "/" || path === "/index.html") && ["GET", "HEAD"].includes(request.method)) {
      return servePage(request, env);
    }
    if (path !== "/data" && !isPages) return reply(404, { error: "not_found" });

    try {
      if (!env.PASSCODE || env.PASSCODE.length < MIN_PASSCODE) {
        return reply(500, { error: "passcode_missing_or_too_short" });
      }
      if (!(await authorized(request, env.PASSCODE))) return reply(401, { error: "bad_passcode" });
      if (isPages) return await pagesApi(request, env, path, reply);
      if (request.method === "GET") return reply(200, await latest(env.DB));
      if (request.method === "PUT") return await save(request, env.DB, reply);
      return reply(405, { error: "method_not_allowed" });
    } catch (err) {
      console.error(err);
      return reply(500, { error: "server_error" });
    }
  },
};

async function authorized(request, passcode) {
  let given = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  try {
    given = decodeURIComponent(given); // encoded by storage.js so Hebrew passcodes work
  } catch {
    return false;
  }
  const hash = (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([hash(given), hash(passcode)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function latest(db) {
  const row = await db.prepare("SELECT rev, data FROM saves ORDER BY rev DESC LIMIT 1").first();
  return row ? { rev: row.rev, data: JSON.parse(row.data) } : { rev: 0, data: null };
}

async function save(request, db, reply) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BYTES) return reply(413, { error: "too_large" });

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: "invalid_json" });
  }
  const { baseRev, data } = body ?? {};
  if (!Number.isInteger(baseRev) || baseRev < 0 || data === null || typeof data !== "object") {
    return reply(400, { error: "invalid_body" });
  }

  const current = await latest(db);
  if (current.rev !== baseRev) return reply(409, { error: "conflict" });
  const reason = findDataLoss(current.data, data);
  if (reason) {
    console.warn("Refused save:", reason);
    return reply(422, { error: "data_loss", reason });
  }

  // Inserts only if nobody saved since baseRev, so a stale device can't overwrite newer data.
  const result = await db
    .prepare("INSERT INTO saves (rev, data) SELECT ?1 + 1, ?2 WHERE (SELECT COALESCE(MAX(rev), 0) FROM saves) = ?1")
    .bind(baseRev, JSON.stringify(data))
    .run();
  if (result.meta.changes === 0) return reply(409, { error: "conflict" });

  const rev = baseRev + 1;
  await db.prepare("DELETE FROM saves WHERE rev <= ?").bind(rev - KEEP_VERSIONS).run();
  return reply(200, { rev });
}
