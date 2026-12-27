// The site's page (index.html) as uploaded from /manage. Only this one page can be replaced:
// /manage, storage.js and this Worker come from the repo and are never touched by an upload.
const MAX_PAGE_BYTES = 1_500_000; // a D1 row can hold 2 MB
const KEEP_PAGES = 100;

export async function servePage(request, env) {
  let row = null;
  try {
    row = await env.DB.prepare("SELECT html FROM pages ORDER BY id DESC LIMIT 1").first();
  } catch (err) {
    console.error(err); // fall back to the page in the repo
  }
  if (!row) return env.ASSETS.fetch(request);
  return new Response(request.method === "HEAD" ? null : row.html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
  });
}

// GET /pages: list. GET /pages/ID: one version. POST /pages: publish.
// POST /pages/ID/restore: publish an old version again. ID 0 is the original in the repo.
export async function pagesApi(request, env, path, reply) {
  const match = path.match(/^\/pages(?:\/(\d{1,9})(\/restore)?)?$/);
  if (!match) return reply(404, { error: "not_found" });
  const id = match[1] === undefined ? null : Number(match[1]);
  const { method } = request;

  if (id === null && method === "GET") {
    const { results } = await env.DB
      .prepare("SELECT id, note, created_at FROM pages ORDER BY id DESC").all();
    return reply(200, { pages: results });
  }
  if (id === null && method === "POST") {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_PAGE_BYTES) return reply(413, { error: "too_large" });
    const problem = findProblem(text);
    if (problem) return reply(400, { error: problem });
    return reply(200, { id: await publish(env.DB, text, "") });
  }
  if (id !== null && method === (match[2] ? "POST" : "GET")) {
    const html = await readPage(request, env, id);
    if (html === null) return reply(404, { error: "not_found" });
    if (!match[2]) return reply(200, { id, html });
    return reply(200, { id: await publish(env.DB, html, `restored:${id}`) });
  }
  return reply(405, { error: "method_not_allowed" });
}

function findProblem(text) {
  const html = text.replace(/<!--[\s\S]*?-->/g, "");
  if (!/^\s*(<!doctype html|<html)/i.test(html)) return "not_html";
  if (!/<\/html>\s*$/i.test(html)) return "cut_off";
  if (!/<script[^>]+src\s*=\s*["']?(\.?\/)?storage\.js["'\s>]/i.test(html)) return "no_storage";
  if (!/\bloadData\b/.test(html) || !/\bsaveData\b/.test(html)) return "no_storage";
  return null;
}

async function readPage(request, env, id) {
  if (id === 0) {
    const res = await env.ASSETS.fetch(new URL("/", request.url));
    return res.ok ? res.text() : null;
  }
  const row = await env.DB.prepare("SELECT html FROM pages WHERE id = ?").bind(id).first();
  return row ? row.html : null;
}

async function publish(db, html, note) {
  const { meta } = await db.prepare("INSERT INTO pages (html, note) VALUES (?, ?)").bind(html, note).run();
  const id = meta.last_row_id;
  await db.prepare("DELETE FROM pages WHERE id <= ?").bind(id - KEEP_PAGES).run();
  return id;
}
