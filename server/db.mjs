import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

const DAY = 86_400_000;
// Brasília (UTC-3). O Brasil não tem horário de verão desde 2019.
const TZ_OFFSET = -3 * 3_600_000;
const TZ_SQL = "'-3 hours'";
const MAX_CLICKS_PER_VISIT = 200;

export function openDb(file) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY,
      started_at INTEGER NOT NULL,
      landing TEXT NOT NULL,
      source TEXT NOT NULL,
      campaign TEXT NOT NULL,
      device TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS visits_started ON visits (started_at);
    CREATE TABLE IF NOT EXISTS pages (
      visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
      path TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      scroll INTEGER NOT NULL DEFAULT 0,
      ms INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (visit_id, path)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS clicks (
      id INTEGER PRIMARY KEY,
      visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
      at INTEGER NOT NULL,
      path TEXT NOT NULL,
      kind TEXT NOT NULL,
      label TEXT NOT NULL,
      section TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS clicks_visit ON clicks (visit_id);
    CREATE TABLE IF NOT EXISTS sections (
      visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
      section TEXT NOT NULL,
      ms INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (visit_id, section)
    ) WITHOUT ROWID;
  `);
  db.prepare("INSERT OR IGNORE INTO meta VALUES ('secret', ?)").run(randomBytes(32).toString("hex"));
  return db;
}

export const getSecret = (db) => db.prepare("SELECT value FROM meta WHERE key = 'secret'").get().value;

/** Grava um lote já validado. Tempos são incrementos; scroll é o máximo atingido. */
export function record(db, hit, now = Date.now()) {
  db.exec("BEGIN");
  try {
    // A origem e a página de entrada são as do primeiro lote.
    db.prepare("INSERT OR IGNORE INTO visits (id, started_at, landing, source, campaign, device) VALUES (?, ?, ?, ?, ?, ?)")
      .run(hit.id, now, hit.path, hit.source, hit.campaign, hit.device);
    db.prepare(`
      INSERT INTO pages (visit_id, path, views, scroll, ms) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (visit_id, path) DO UPDATE SET
        views = views + excluded.views,
        scroll = max(scroll, excluded.scroll),
        ms = ms + excluded.ms
    `).run(hit.id, hit.path, hit.pageview ? 1 : 0, hit.scroll, hit.ms);

    const section = db.prepare(`
      INSERT INTO sections VALUES (?, ?, ?)
      ON CONFLICT (visit_id, section) DO UPDATE SET ms = ms + excluded.ms
    `);
    for (const [name, ms] of hit.sections) section.run(hit.id, name, ms);

    if (hit.clicks.length) {
      const { n } = db.prepare("SELECT count(*) n FROM clicks WHERE visit_id = ?").get(hit.id);
      const click = db.prepare("INSERT INTO clicks (visit_id, at, path, kind, label, section) VALUES (?, ?, ?, ?, ?, ?)");
      for (const c of hit.clicks.slice(0, Math.max(0, MAX_CLICKS_PER_VISIT - n))) {
        click.run(hit.id, now, hit.path, c.kind, c.label, c.section);
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const localMidnight = (now) => Math.floor((now + TZ_OFFSET) / DAY) * DAY - TZ_OFFSET;

export function getStats(db, { days, device, page = "all" }, now = Date.now()) {
  const from = localMidnight(now) - (days - 1) * DAY;
  // Mesmo trecho do período anterior, para não comparar um dia pela metade com um inteiro.
  const inPeriod = { from, to: now, device };
  const beforePeriod = { from: from - days * DAY, to: now - days * DAY, device };

  // Com uma página escolhida, tudo (visitas, cliques, tempo) se refere só a ela.
  const period = "v.started_at BETWEEN :from AND :to AND (:device = 'all' OR v.device = :device)";
  const pages = `pages p JOIN visits v ON v.id = p.visit_id WHERE ${period} AND (:page = 'all' OR p.path = :page)`;
  const visits = `(SELECT v.*, max(p.scroll) scroll, sum(p.ms) ms, count(*) pages FROM ${pages} GROUP BY v.id) v`;
  const contact = `EXISTS (
    SELECT 1 FROM clicks c
    WHERE c.visit_id = v.id AND c.kind IN ('whatsapp', 'phone') AND (:page = 'all' OR c.path = :page)
  )`;
  const all = (sql, params = { ...inPeriod, page }) => db.prepare(sql).all(params);

  const totals = (range) => ({
    ...all(
      `SELECT count(*) visits, coalesce(sum(${contact}), 0) contacts, coalesce(avg(v.ms), 0) activeMs FROM ${visits}`,
      { ...range, page },
    )[0],
    ...all(`SELECT count(*) pages, coalesce(avg(p.scroll), 0) scroll FROM ${pages}`, { ...range, page })[0],
  });

  const hourly = days === 1;
  const bucket = hourly ? "%H" : "%Y-%m-%d";
  const counts = new Map(
    all(`
      SELECT strftime('${bucket}', v.started_at / 1000, 'unixepoch', ${TZ_SQL}) k, count(*) n
      FROM ${visits} GROUP BY k
    `).map((r) => [r.k, r.n]),
  );
  const keys = hourly
    ? Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"))
    : Array.from({ length: days }, (_, i) => new Date(from + i * DAY + TZ_OFFSET).toISOString().slice(0, 10));

  const [milestones] = all(`
    SELECT coalesce(sum(p.scroll >= 25), 0) a, coalesce(sum(p.scroll >= 50), 0) b,
      coalesce(sum(p.scroll >= 75), 0) c, coalesce(sum(p.scroll >= 95), 0) d
    FROM ${pages}
  `);

  const group = (column) =>
    all(`
      SELECT v.${column} name, count(*) visits, sum(${contact}) contacts
      FROM ${visits} WHERE v.${column} <> '' GROUP BY name ORDER BY visits DESC, name LIMIT 10
    `);

  return {
    since: db.prepare("SELECT min(started_at) t FROM visits").get().t,
    totals: totals(inPeriod),
    previous: totals(beforePeriod),
    series: keys.map((key) => ({ key, visits: counts.get(key) ?? 0 })),
    scroll: [
      { percent: 25, pages: milestones.a },
      { percent: 50, pages: milestones.b },
      { percent: 75, pages: milestones.c },
      { percent: 100, pages: milestones.d },
    ],
    // Sempre a lista completa: é também o filtro de página.
    pages: all(`
      SELECT p.path, count(*) visits, avg(p.scroll) scroll, avg(p.ms) ms,
        sum(EXISTS (
          SELECT 1 FROM clicks c
          WHERE c.visit_id = v.id AND c.path = p.path AND c.kind IN ('whatsapp', 'phone')
        )) contacts
      FROM ${pages} GROUP BY p.path ORDER BY visits DESC, p.path LIMIT 50
    `, { ...inPeriod, page: "all" }),
    // As seções só existem na página inicial.
    sections: all(`
      SELECT s.section name, count(*) visits, avg(s.ms) ms
      FROM sections s JOIN visits v ON v.id = s.visit_id WHERE ${period} GROUP BY name
    `, inPeriod),
    clicks: all(`
      SELECT c.kind, c.label, c.section, count(*) clicks, count(DISTINCT c.visit_id) visits
      FROM clicks c JOIN visits v ON v.id = c.visit_id WHERE ${period} AND (:page = 'all' OR c.path = :page)
      GROUP BY c.kind, c.label, c.section ORDER BY clicks DESC, c.label LIMIT 60
    `),
    sources: group("source"),
    campaigns: group("campaign"),
    recent: all(`
      SELECT v.started_at startedAt, v.landing, v.pages, v.source, v.device, v.scroll, v.ms activeMs,
        (SELECT count(*) FROM clicks c WHERE c.visit_id = v.id AND (:page = 'all' OR c.path = :page)) clicks,
        ${contact} contact
      FROM ${visits} ORDER BY v.started_at DESC LIMIT 20
    `),
  };
}
