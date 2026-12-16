import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { createApi, parseHit } from "./api.mjs";
import { getStats, openDb, record } from "./db.mjs";

const DAY = 86_400_000;
const hit = (n, extra = {}) =>
  parseHit({ id: `visita-de-teste-${n}`, pageview: true, device: "mobile", source: "google / cpc", ...extra });

test("parseHit recusa id inválido e limita os valores", () => {
  assert.equal(parseHit(null), null);
  assert.equal(parseHit({ id: "curto" }), null);
  const h = hit(1, {
    scroll: 999, ms: -5, device: "geladeira",
    sections: { hero: 1e9, "<b>": 1 },
    clicks: [{ kind: "hack", label: "x" }, { kind: "link", label: "a".repeat(500), section: "hero" }, null],
  });
  assert.equal(h.scroll, 100);
  assert.equal(h.ms, 0);
  assert.equal(h.device, "desktop");
  assert.deepEqual(h.sections, [["hero", 300_000]]);
  assert.equal(h.clicks.length, 1);
  assert.equal(h.clicks[0].label.length, 80);
});

test("lotes da mesma visita somam tempo e mantêm o maior scroll", () => {
  const db = openDb(":memory:");
  const now = Date.UTC(2026, 11, 15, 15);
  record(db, hit(1, { scroll: 60, ms: 1000, sections: { hero: 1000 } }), now);
  record(db, hit(1, { pageview: false, scroll: 30, ms: 500, sections: { hero: 500 }, clicks: [{ kind: "whatsapp", label: "Chamar", section: "hero" }] }), now);
  record(db, hit(2, { device: "desktop", scroll: 100 }), now);
  const s = getStats(db, { days: 7, device: "all" }, now);
  assert.equal(s.totals.visits, 2);
  assert.equal(s.totals.contacts, 1);
  assert.equal(s.totals.scroll, 80);
  assert.deepEqual(s.scroll.map((x) => x.pages), [2, 2, 1, 1]);
  assert.equal(s.sections[0].ms, 1500);
  assert.equal(getStats(db, { days: 7, device: "mobile" }, now).totals.visits, 1);
});

test("separa as páginas e aplica o filtro de página a tudo", () => {
  const db = openDb(":memory:");
  const now = Date.UTC(2026, 11, 15, 15);
  const post = "/blog/meu-post";
  record(db, hit(1, { path: "/", scroll: 100, ms: 1000, sections: { hero: 1000 } }), now);
  record(db, hit(1, { path: post, source: "direto", scroll: 40, ms: 3000, clicks: [{ kind: "whatsapp", label: "Chamar" }] }), now);
  record(db, hit(2, { path: "/", scroll: 20 }), now);

  const everything = getStats(db, { days: 7, device: "all" }, now);
  assert.equal(everything.totals.visits, 2);
  assert.equal(everything.totals.pages, 3);
  assert.equal(everything.totals.contacts, 1);
  assert.equal(everything.totals.activeMs, 2000);
  assert.deepEqual(everything.pages.map((p) => [p.path, p.visits, p.contacts]), [["/", 2, 0], [post, 1, 1]]);
  assert.deepEqual(everything.sources.map((s) => s.name), ["google / cpc"]);
  assert.equal(everything.recent.find((v) => v.pages === 2).landing, "/");

  const home = getStats(db, { days: 7, device: "all", page: "/" }, now);
  assert.equal(home.totals.contacts, 0);
  assert.equal(home.totals.scroll, 60);
  assert.equal(home.clicks.length, 0);
  assert.equal(home.pages.length, 2);
  const article = getStats(db, { days: 7, device: "all", page: post }, now);
  assert.equal(article.totals.visits, 1);
  assert.equal(article.totals.activeMs, 3000);
  assert.equal(article.totals.scroll, 40);
});

test("dias seguem o horário de Brasília e o período anterior não se mistura", () => {
  const db = openDb(":memory:");
  const now = Date.UTC(2026, 11, 15, 15);
  record(db, hit(1), Date.UTC(2026, 11, 15, 2, 59)); // 14/12 às 23:59
  record(db, hit(2), Date.UTC(2026, 11, 15, 3, 0)); // 15/12 às 00:00
  record(db, hit(3), now - 7 * DAY);
  const s = getStats(db, { days: 7, device: "all" }, now);
  assert.equal(s.series.length, 7);
  assert.deepEqual(s.series.slice(-2), [{ key: "2026-12-14", visits: 1 }, { key: "2026-12-15", visits: 1 }]);
  assert.equal(s.previous.visits, 1);
  const today = getStats(db, { days: 1, device: "all" }, now);
  assert.equal(today.totals.visits, 1);
  assert.equal(today.series[0].visits, 1);
});

const db = openDb(":memory:");
const server = createServer(createApi({ db, password: "senha-de-teste" }));
let base;
before(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
const post = (path, body, headers = {}) =>
  fetch(base + path, { method: "POST", body: JSON.stringify(body), headers: { "user-agent": "Mozilla/5.0", ...headers } });

test("coleta ignora robôs, outras origens e lixo", async () => {
  const body = { id: "0123456789abcdef", pageview: true };
  assert.equal((await post("/api/collect", body, { "user-agent": "Googlebot/2.1" })).status, 204);
  assert.equal((await post("/api/collect", body, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await post("/api/collect", { id: 1 })).status, 400);
  assert.equal((await post("/api/collect", { ...body, path: "x".repeat(20_000) })).status, 400);
  assert.equal(db.prepare("SELECT count(*) n FROM visits").get().n, 0);
  assert.equal((await post("/api/collect", body)).status, 204);
  assert.equal(db.prepare("SELECT count(*) n FROM visits").get().n, 1);
});

test("painel exige login, recusa cookie forjado e limita tentativas", async () => {
  const stats = (cookie = "") => fetch(`${base}/api/admin/stats?days=7`, { headers: { cookie } });
  assert.equal((await stats()).status, 401);
  assert.equal((await stats(`ha_admin=${Date.now() + DAY}.forjado`)).status, 401);

  const login = await post("/api/admin/login", { password: "senha-de-teste" }, { "x-forwarded-proto": "https" });
  const cookie = login.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly; SameSite=Strict; .*Secure/);
  const ok = await stats(cookie.split(";")[0]);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).totals.visits, 1);

  for (let i = 0; i < 9; i++) assert.equal((await post("/api/admin/login", { password: "errada" })).status, 401);
  assert.equal((await post("/api/admin/login", { password: "senha-de-teste" })).status, 429);
});

test("sem ADMIN_PASSWORD o painel fica bloqueado", async () => {
  const open = createServer(createApi({ db: openDb(":memory:"), password: undefined }));
  await new Promise((r) => open.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${open.address().port}/api/admin`;
  assert.equal((await fetch(`${url}/login`, { method: "POST", body: '{"password":""}' })).status, 503);
  assert.equal((await fetch(`${url}/stats`)).status, 401);
  open.close();
});
