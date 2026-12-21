import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getSecret, getStats, record } from "./db.mjs";
import { parseRivalAds, RANGES as PITTOL_RANGES } from "./pittol.mjs";

const SESSION_MS = 14 * 86_400_000;
const MAX_BODY = 16_384;
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit/i;
const KINDS = new Set(["whatsapp", "phone", "link", "button", "other"]);
const DEVICES = new Set(["mobile", "tablet", "desktop"]);
const RANGES = new Set([1, 7, 30, 90]);
const REFRESH_MS = 5 * 60_000;

const text = (value, max) =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";
const integer = (value, max) => Math.round(Math.min(max, Math.max(0, Number(value) || 0)));

/** Endpoint público: nada do que chega aqui é confiável. Retorna null se for inválido. */
export function parseHit(body) {
  if (!body || typeof body !== "object" || !/^[\w-]{16,40}$/.test(body.id ?? "")) return null;
  const sections = body.sections && typeof body.sections === "object" ? Object.entries(body.sections) : [];
  return {
    id: body.id,
    pageview: body.pageview === true,
    path: /^\/[^?#]*$/.test(body.path ?? "") ? text(body.path, 120) : "/",
    source: text(body.source, 80).toLowerCase() || "direto",
    campaign: text(body.campaign, 120),
    device: DEVICES.has(body.device) ? body.device : "desktop",
    scroll: integer(body.scroll, 100),
    ms: integer(body.ms, 300_000),
    sections: sections
      .filter(([name]) => /^[a-z-]{1,30}$/.test(name))
      .slice(0, 20)
      .map(([name, ms]) => [name, integer(ms, 300_000)]),
    clicks: (Array.isArray(body.clicks) ? body.clicks : [])
      .slice(0, 50)
      .filter((c) => c && KINDS.has(c.kind) && text(c.label, 80))
      .map((c) => ({ kind: c.kind, label: text(c.label, 80), section: text(c.section, 30) })),
  };
}

function rateLimiter(limit, windowMs) {
  let hits = new Map();
  let resetAt = 0;
  return (key) => {
    if (Date.now() > resetAt) {
      hits = new Map();
      resetAt = Date.now() + windowMs;
    }
    const n = (hits.get(key) ?? 0) + 1;
    hits.set(key, n);
    return n <= limit;
  };
}

// O último endereço é o que o proxy (Traefik, no EasyPanel) viu; os anteriores o cliente pode forjar.
// Usado só em memória, para limitar abuso. Nunca é gravado.
const clientIp = (req) =>
  String(req.headers["x-forwarded-for"] ?? "").split(",").pop().trim() || req.socket.remoteAddress || "";

async function readJson(req, max = MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

const sha = (value) => createHash("sha256").update(value).digest();
const safeEqual = (a, b) => timingSafeEqual(sha(a), sha(b));

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", ...headers });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

/** Área com senha própria. O cookie de uma não vale na outra: muda o nome, o caminho e a chave. */
function createArea({ db, password, variable, name, path, scope = "" }) {
  // A senha entra na chave: trocá-la encerra as sessões abertas.
  const key = createHmac("sha256", getSecret(db)).update(scope + (password ?? "")).digest();
  const sign = (expires) => createHmac("sha256", key).update(String(expires)).digest("base64url");
  const allowLogin = rateLimiter(10, 15 * 60_000);
  const cookie = (req, value, maxAge) => {
    const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    return { "set-cookie": `${name}=${value}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}` };
  };

  return {
    isLoggedIn(req) {
      if (!password) return false;
      const found = (req.headers.cookie ?? "").split(/;\s*/).find((c) => c.startsWith(`${name}=`));
      const [expires, signature] = (found?.slice(name.length + 1) ?? "").split(".");
      return Number(expires) > Date.now() && safeEqual(signature ?? "", sign(expires));
    },
    async login(req, res) {
      if (!password) return send(res, 503, { error: `Defina a variável ${variable} no servidor.` });
      if (!allowLogin(clientIp(req))) return send(res, 429, { error: "Muitas tentativas. Espere 15 minutos." });
      const body = await readJson(req);
      if (typeof body?.password !== "string" || !safeEqual(body.password, password)) {
        return send(res, 401, { error: "Senha incorreta." });
      }
      const expires = Date.now() + SESSION_MS;
      return send(res, 200, { ok: true }, cookie(req, `${expires}.${sign(expires)}`, SESSION_MS / 1000));
    },
    logout: (req, res) => send(res, 200, { ok: true }, cookie(req, "", 0)),
  };
}

export function createApi({ db, password, pittol, pittolPassword }) {
  const allowHit = rateLimiter(600, 60_000);
  const admin = createArea({ db, password, variable: "ADMIN_PASSWORD", name: "ha_admin", path: "/api/admin" });
  const client = createArea({
    db, password: pittolPassword, variable: "PITTOL_PASSWORD", name: "ha_pittol", path: "/api/pittol", scope: "pittol:",
  });

  /** Responde às rotas /api/*. */
  return async function handle(req, res) {
    const url = new URL(req.url, "http://localhost");
    const route = `${req.method} ${url.pathname}`;
    const site = req.headers["sec-fetch-site"];
    if (req.method === "POST" && site && site !== "same-origin") return send(res, 403, { error: "Origem inválida" });

    switch (route) {
      case "GET /api/health":
        return send(res, 200, { ok: true });

      case "POST /api/collect": {
        if (!allowHit(clientIp(req))) return send(res, 429);
        const hit = parseHit(await readJson(req));
        if (!hit) return send(res, 400);
        if (!BOTS.test(req.headers["user-agent"] ?? "bot")) record(db, hit);
        res.writeHead(204).end();
        return;
      }

      case "POST /api/admin/login":
        return admin.login(req, res);

      case "POST /api/admin/logout":
        return admin.logout(req, res);

      case "GET /api/admin/stats": {
        if (!admin.isLoggedIn(req)) return send(res, 401, { error: "Entre para ver o painel." });
        const days = Number(url.searchParams.get("days"));
        const device = url.searchParams.get("device");
        const page = url.searchParams.get("page");
        return send(res, 200, getStats(db, {
          days: RANGES.has(days) ? days : 7,
          device: DEVICES.has(device) ? device : "all",
          page: page?.startsWith("/") ? page : "all",
        }));
      }

      case "POST /api/pittol/login":
        return client.login(req, res);

      case "POST /api/pittol/logout":
        return client.logout(req, res);

      case "GET /api/pittol/report": {
        if (!client.isLoggedIn(req)) return send(res, 401, { error: "Entre para ver o painel." });
        const range = url.searchParams.get("range");
        return send(res, 200, pittol.report(PITTOL_RANGES.has(range) ? range : "7"));
      }

      case "POST /api/pittol/rivals": {
        if (!client.isLoggedIn(req)) return send(res, 401, { error: "Entre para ver o painel." });
        const ads = parseRivalAds(await readJson(req, 1_048_576));
        if (!ads) return send(res, 400, { error: "Lista de anúncios inválida." });
        return send(res, 200, { saved: pittol.saveRivals(ads) });
      }

      case "POST /api/pittol/refresh": {
        if (!client.isLoggedIn(req)) return send(res, 401, { error: "Entre para ver o painel." });
        if (!pittol.isSyncing()) {
          if (Date.now() - pittol.lastTry() < REFRESH_MS) {
            return send(res, 429, { error: "Os dados acabaram de ser atualizados. Espere 5 minutos." });
          }
          pittol.sync();
        }
        return send(res, 202, { ok: true });
      }

      default:
        return send(res, 404, { error: "Não encontrado" });
    }
  };
}
