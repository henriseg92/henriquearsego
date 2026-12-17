// Servidor de produção: entrega o site (dist) e a API do painel. Sem dependências além do Node.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { createApi } from "./api.mjs";
import { openDb } from "./db.mjs";
import { createPittol } from "./pittol.mjs";

const PORT = Number(process.env.PORT) || 80;
const DIST = resolve(import.meta.dirname, "../dist");
const DB_FILE = join(resolve(process.env.DATA_DIR || "data"), "analytics.db");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".svg", ".txt", ".json", ".xml"]);
const compress = promisify(gzip);
const cache = new Map();

/** O dist não muda enquanto o container roda, então cada arquivo é lido uma vez. */
async function load(file) {
  if (!cache.has(file)) {
    const body = await readFile(file);
    const ext = extname(file).toLowerCase();
    cache.set(file, {
      body,
      zipped: COMPRESSIBLE.has(ext) ? await compress(body) : null,
      type: TYPES[ext] ?? "application/octet-stream",
    });
  }
  return cache.get(file);
}

async function serveStatic(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return void res.writeHead(405).end();

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    return void res.writeHead(400).end();
  }
  const file = resolve(DIST, `.${pathname}`);
  if (pathname.includes("\0") || (file !== DIST && !file.startsWith(DIST + sep))) return void res.writeHead(400).end();

  // O build gera um HTML pronto para cada página do blog (/blog/meu-post/index.html), com o SEO dela.
  let asset = await load(file)
    .catch(() => load(join(file, "index.html")))
    .catch(() => null);
  const hashed = pathname.startsWith("/assets/");
  if (!asset && hashed) return void res.writeHead(404).end();
  asset ??= await load(join(DIST, "index.html"));

  const zipped = asset.zipped && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "") ? asset.zipped : null;
  const body = zipped ?? asset.body;
  res.writeHead(200, {
    "content-type": asset.type,
    "content-length": body.length,
    "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
    "x-content-type-options": "nosniff",
    ...(asset.zipped && { vary: "accept-encoding" }),
    ...(zipped && { "content-encoding": "gzip" }),
    ...(/^\/(admin|dashboard)(\/|$)/i.test(pathname) && { "x-robots-tag": "noindex, nofollow, noarchive", "x-frame-options": "DENY" }),
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

const db = openDb(DB_FILE);
const pittol = createPittol({ db });
const api = createApi({
  db,
  password: process.env.ADMIN_PASSWORD,
  pittol,
  pittolPassword: process.env.PITTOL_PASSWORD,
});

const server = createServer(async (req, res) => {
  try {
    await (req.url.startsWith("/api/") ? api : serveStatic)(req, res);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Site no ar na porta ${PORT}. Dados em ${DB_FILE}`);
  if (!process.env.ADMIN_PASSWORD) console.warn("ADMIN_PASSWORD não definida: o painel /admin fica bloqueado.");
  if (!process.env.PITTOL_PASSWORD) console.warn("PITTOL_PASSWORD não definida: o /dashboard/pittol fica bloqueado.");
  pittol.start();
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
