// Dados diários da Pittol: coleta de VTEX, Google Ads, Meta Ads e GA4, e o resumo do /dashboard/pittol.
// O repositório é público: contas e chaves vêm só de variáveis de ambiente (veja .env.example).

const DAY = 86_400_000;
const TZ_OFFSET = -3 * 3_600_000; // Brasília, sem horário de verão.
const SYNC_HOUR = 6;
const BACKFILL_DAYS = 180; // Cobre o período de 90 dias e o anterior a ele.
// Por anúncio e por caminho são muito mais linhas, e a tela não compara com o período anterior.
const SHORT_BACKFILL_DAYS = 90;
const SHORT_BACKFILL = new Set(["creatives", "paths"]);
const VTEX_HISTORY_DAYS = 460; // 90 dias e os mesmos dias do ano anterior, com alguma folga.
const RESYNC_DAYS = 14; // Pedidos são cancelados e conversões são atribuídas dias depois.
const CHUNK_DAYS = 30;
const RETRY_MS = 3_600_000;
const BALANCE_MS = 3_600_000; // O saldo muda ao longo do dia: é conferido de hora em hora.
const BALANCE_PACE_DAYS = 7; // A duração usa o gasto médio dos últimos 7 dias completos.

const GOOGLE_ADS_API = "https://googleads.googleapis.com/v26";
const META_API = "https://graph.facebook.com/v27.0";

const CREATIVES_DAYS = 7; // As duas listas de criativos usam sempre os últimos 7 dias.
const NO_SALES_MIN_COST = 5;
const TOP_ROAS_MIN_SALES = 3; // Com uma venda e centavos de gasto, o ROAS passa de 1.000x e não diz nada.

export const SOURCES = ["vtex", "google", "meta", "creatives", "ga4", "paths"];
export const RANGES = new Set(["1", "7", "14", "30", "month", "90"]);

const REQUIRED = {
  vtex: ["PITTOL_VTEX_ACCOUNT", "PITTOL_VTEX_APP_KEY", "PITTOL_VTEX_APP_TOKEN"],
  google: [
    "PITTOL_GOOGLE_ADS_CUSTOMER_ID",
    "GOOGLE_ADS_DEVELOPER_TOKEN",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
  ],
  meta: ["PITTOL_META_ACCOUNT_ID", "PITTOL_META_TOKEN"],
  creatives: ["PITTOL_META_ACCOUNT_ID", "PITTOL_META_TOKEN"],
  ga4: ["PITTOL_GA4_PROPERTY_ID", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"],
  paths: ["PITTOL_GA4_PROPERTY_ID", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"],
};
const MAX_RIVAL_ADS = 500;
/** Classificação dos anúncios dos concorrentes: só estas opções são aceitas. */
const RIVAL_TAGS = {
  offer: ["desconto", "parcelamento", "frete grátis", "leve mais", "outra", "sem oferta"],
  category: ["tênis", "sandálias", "infantil", "bolsas e outros", "várias"],
  format: ["imagem", "vídeo", "carrossel"],
  hook: ["preço", "conforto", "moda", "presente/data comercial", "outro"],
  destination: ["loja online", "WhatsApp", "loja física", "outro"],
};

// O que não está em nenhuma das listas é pedido aprovado (pagamento confirmado em diante).
const CANCELED = new Set(["canceled", "cancel", "canceling", "cancellation-requested", "request-cancel"]);
const PENDING = new Set([
  "payment-pending",
  "waiting-for-seller-confirmation",
  "waiting-for-order-authorization",
  "order-created",
  "order-completed",
  "on-order-completed",
  "on-order-completed-ffm",
  "order-accepted",
  "incomplete",
]);
export const orderGroup = (status) => (CANCELED.has(status) ? "canceled" : PENDING.has(status) ? "pending" : "approved");

/**
 * O GA4 não reconhece as UTMs dos anúncios ("meta | ig / Instagram_Stories") e os espalha por vários canais.
 * O Meta também põe o ID da campanha (15 dígitos ou mais; os do Google são menores) em links sem UTM:
 * ele vai junto para separar anúncios de outra conta.
 */
export function trafficChannel({ channel, source, medium, campaignId }) {
  const id = /^\d{15,}$/.test(campaignId) ? campaignId : "";
  const tagged = /^meta[\s+]*\|/i.test(source);
  const paid = /^(ig|fb|an|th|wa|msg|instagram|facebook)$/i.test(source) && /^paid/i.test(medium);
  return id || tagged || paid ? { channel: "meta", campaign: id } : { channel, campaign: "" };
}

/** Nome da campanha sem a codificação de endereço ("[HA]+Vendas"); vazio para "(not set)", "(organic)" etc. */
export function campaignName(raw) {
  let name = raw ?? "";
  if (!name.includes(" ")) name = name.replaceAll("+", " ");
  try {
    name = decodeURIComponent(name);
  } catch {
    // Um "%" comum no nome não é codificação.
  }
  return /^\(.*\)$/.test(name) ? "" : name.trim();
}

/* ---------- Datas (texto AAAA-MM-DD, no horário de Brasília) ---------- */

export const localDate = (time) => new Date(time + TZ_OFFSET).toISOString().slice(0, 10);
const addDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
/** A mesma data um ano antes; 29/2 vira 28/2. */
const yearBefore = (date) => (date.endsWith("-02-29") ? `${date.slice(0, 8)}28` : date).replace(/^\d{4}/, (year) => year - 1);
const eachDay = (from, to) => Array.from({ length: daysBetween(from, to) }, (_, i) => addDays(from, i));

/** Só dias completos: todo período termina ontem. */
export function periodFor(range, now) {
  const to = addDays(localDate(now), -1);
  if (range !== "month") {
    const days = Number(range);
    const from = addDays(to, 1 - days);
    return { current: { from, to }, previous: { from: addDays(from, -days), to: addDays(from, -1) } };
  }
  // Mês de ontem até ontem, contra os mesmos dias do mês anterior.
  const from = `${to.slice(0, 8)}01`;
  const lastOfPrevious = addDays(from, -1);
  const sameDay = `${lastOfPrevious.slice(0, 8)}${to.slice(8)}`;
  return {
    current: { from, to },
    previous: { from: `${lastOfPrevious.slice(0, 8)}01`, to: sameDay < lastOfPrevious ? sameDay : lastOfPrevious },
  };
}

/* ---------- Banco ---------- */

export function initPittol(db) {
  // A tabela antiga guardava só o canal do GA4. Sem ela e sem o registro da coleta, os 180 dias são buscados de novo.
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pittol_ga4'").get()) {
    db.exec("BEGIN; DROP TABLE pittol_ga4; DELETE FROM pittol_sync WHERE source = 'ga4'; COMMIT;");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pittol_ads (
      channel TEXT NOT NULL,
      date TEXT NOT NULL,
      campaign_id TEXT NOT NULL,
      campaign TEXT NOT NULL,
      cost REAL NOT NULL,
      impressions INTEGER NOT NULL,
      clicks INTEGER NOT NULL,
      conversions REAL NOT NULL,
      value REAL NOT NULL,
      PRIMARY KEY (channel, date, campaign_id)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS pittol_ad_days (
      date TEXT NOT NULL,
      ad_id TEXT NOT NULL,
      cost REAL NOT NULL,
      conversions REAL NOT NULL,
      value REAL NOT NULL,
      PRIMARY KEY (ad_id, date)
    ) WITHOUT ROWID;
    -- Só os anúncios ativos na última coleta.
    CREATE TABLE IF NOT EXISTS pittol_active_ads (
      ad_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      campaign TEXT NOT NULL,
      image TEXT NOT NULL,
      link TEXT NOT NULL
    ) WITHOUT ROWID;
    -- Principais anúncios dos concorrentes na última busca, na ordem enviada. details guarda a classificação em JSON.
    CREATE TABLE IF NOT EXISTS pittol_rival_ads (
      ad_id TEXT PRIMARY KEY,
      page TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      started TEXT NOT NULL,
      link TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      details TEXT NOT NULL DEFAULT '{}'
    ) WITHOUT ROWID;
    -- Último saldo lido de cada conta de anúncios. amount é nulo quando a conta não tem saldo a informar.
    CREATE TABLE IF NOT EXISTS pittol_balances (
      channel TEXT PRIMARY KEY,
      kind TEXT,
      amount REAL,
      checked INTEGER,
      last_try INTEGER,
      error TEXT
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS pittol_traffic (
      date TEXT NOT NULL,
      channel TEXT NOT NULL,
      campaign_id TEXT NOT NULL,
      sessions INTEGER NOT NULL,
      purchases REAL NOT NULL,
      revenue REAL NOT NULL,
      PRIMARY KEY (date, channel, campaign_id)
    ) WITHOUT ROWID;
    -- Primeira visita do cliente e visita em que ele comprou, já somadas. Usuários novos vêm em linhas sem a segunda parte.
    CREATE TABLE IF NOT EXISTS pittol_paths (
      date TEXT NOT NULL,
      first_channel TEXT NOT NULL,
      first_id TEXT NOT NULL,
      first_campaign TEXT NOT NULL,
      last_channel TEXT NOT NULL,
      last_id TEXT NOT NULL,
      last_campaign TEXT NOT NULL,
      new_users INTEGER NOT NULL,
      purchases REAL NOT NULL,
      revenue REAL NOT NULL,
      PRIMARY KEY (date, first_channel, first_id, first_campaign, last_channel, last_id, last_campaign)
    ) WITHOUT ROWID;
    -- Pedidos já somados por dia: nenhum dado de cliente é gravado.
    CREATE TABLE IF NOT EXISTS pittol_vtex (
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      payment TEXT NOT NULL,
      orders INTEGER NOT NULL,
      items INTEGER NOT NULL,
      cents INTEGER NOT NULL,
      PRIMARY KEY (date, status, payment)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS pittol_sync (
      source TEXT PRIMARY KEY,
      since TEXT,
      through TEXT,
      last_ok INTEGER,
      last_try INTEGER,
      error TEXT
    ) WITHOUT ROWID;
  `);
  // A lista de concorrentes guardada antes da classificação não tinha estas colunas.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('pittol_rival_ads') WHERE name = 'details'").get()) {
    db.exec("ALTER TABLE pittol_rival_ads ADD COLUMN position INTEGER NOT NULL DEFAULT 0; ALTER TABLE pittol_rival_ads ADD COLUMN details TEXT NOT NULL DEFAULT '{}';");
  }
}

const ADS_INSERT = "INSERT INTO pittol_ads VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
const adsRow = (channel) => (r) =>
  [channel, r.date, r.id, r.name, r.cost, r.impressions, r.clicks, r.conversions, r.value];
const STORE = {
  vtex: {
    clear: "DELETE FROM pittol_vtex WHERE date BETWEEN ? AND ?",
    insert: "INSERT INTO pittol_vtex VALUES (?, ?, ?, ?, ?, ?)",
    row: (r) => [r.date, r.status, r.payment, r.orders, r.items, r.cents],
  },
  google: { clear: "DELETE FROM pittol_ads WHERE channel = 'google' AND date BETWEEN ? AND ?", insert: ADS_INSERT, row: adsRow("google") },
  meta: { clear: "DELETE FROM pittol_ads WHERE channel = 'meta' AND date BETWEEN ? AND ?", insert: ADS_INSERT, row: adsRow("meta") },
  creatives: {
    clear: "DELETE FROM pittol_ad_days WHERE date BETWEEN ? AND ?",
    insert: "INSERT INTO pittol_ad_days VALUES (?, ?, ?, ?, ?)",
    row: (r) => [r.date, r.id, r.cost, r.conversions, r.value],
  },
  ga4: {
    clear: "DELETE FROM pittol_traffic WHERE date BETWEEN ? AND ?",
    insert: "INSERT INTO pittol_traffic VALUES (?, ?, ?, ?, ?, ?)",
    row: (r) => [r.date, r.channel, r.campaign, r.sessions, r.purchases, r.revenue],
  },
  paths: {
    clear: "DELETE FROM pittol_paths WHERE date BETWEEN ? AND ?",
    insert: "INSERT INTO pittol_paths VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    row: (r) => [r.date, ...r.first, ...r.last, r.newUsers, r.purchases, r.revenue],
  },
};

/** Troca os dias do intervalo pelos recém-coletados e registra até onde a fonte foi. */
export function saveRange(db, source, from, to, rows) {
  const { clear, insert, row } = STORE[source];
  db.exec("BEGIN");
  try {
    db.prepare(clear).run(from, to);
    const statement = db.prepare(insert);
    for (const r of rows) statement.run(...row(r));
    db.prepare(`
      INSERT INTO pittol_sync (source, since, through) VALUES (?, ?, ?)
      ON CONFLICT (source) DO UPDATE SET
        since = min(coalesce(since, excluded.since), excluded.since),
        through = max(coalesce(through, excluded.through), excluded.through)
    `).run(source, from, to);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Troca a lista de anúncios ativos pela recém-coletada. */
export function saveActiveAds(db, ads) {
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM pittol_active_ads");
    const statement = db.prepare("INSERT INTO pittol_active_ads VALUES (?, ?, ?, ?, ?)");
    for (const ad of ads) statement.run(ad.id, ad.name, ad.campaign, ad.image, ad.link);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/**
 * Anúncios dos concorrentes enviados pelo Claude, que os busca na Biblioteca de Anúncios:
 * a API do Meta não libera anúncios comerciais do Brasil para o servidor. Nulo se algo não confere.
 */
export function parseRivalAds(body) {
  const list = body?.ads;
  if (!Array.isArray(list) || list.length > MAX_RIVAL_ADS) return null;
  const text = (value, max) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const ads = [];
  for (const ad of list) {
    const id = String(ad?.id ?? "");
    if (!/^\d{5,25}$/.test(id) || !/^\d{4}-\d\d-\d\d$/.test(ad.started ?? "")) return null;
    const details = {};
    for (const [tag, options] of Object.entries(RIVAL_TAGS)) {
      if (ad[tag] === undefined) continue;
      if (!options.includes(ad[tag])) return null;
      details[tag] = ad[tag];
    }
    if (ad.ended !== undefined) {
      if (!/^\d{4}-\d\d-\d\d$/.test(ad.ended)) return null;
      details.ended = ad.ended;
    }
    if (ad.idea) details.idea = text(ad.idea, 300);
    ads.push({ id, page: text(ad.page, 200), title: text(ad.title, 500), body: text(ad.body, 2000), started: ad.started, link: `https://www.facebook.com/ads/library/?id=${id}`, details });
  }
  return ads;
}

/** Troca os anúncios dos concorrentes pela lista nova e guarda o dia da busca. */
export function saveRivalAds(db, ads, checked) {
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM pittol_rival_ads");
    const statement = db.prepare("INSERT OR REPLACE INTO pittol_rival_ads (ad_id, page, title, body, started, link, position, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    ads.forEach((ad, i) => statement.run(ad.id, ad.page, ad.title, ad.body, ad.started, ad.link, i, JSON.stringify(ad.details)));
    db.prepare(`
      INSERT INTO pittol_sync (source, since, through, last_ok, error) VALUES ('rivals', ?, ?, ?, NULL)
      ON CONFLICT (source) DO UPDATE SET since = excluded.since, through = excluded.through, last_ok = excluded.last_ok, error = NULL
    `).run(checked, checked, Date.now());
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/* ---------- Coleta ---------- */

/** Valor em reais de um texto do Meta: "Saldo disponível (R$1.234,56 BRL)" ou "Available balance (R$1,234.56 BRL)". */
export function parseMoney(text) {
  const [found] = String(text ?? "").match(/-?\d[\d.,]*/) ?? [];
  if (!found) return null;
  const [, whole, decimals = ""] = found.match(/^(.*?)(?:[.,](\d{1,2}))?$/);
  return Number(`${whole.replace(/[.,]/g, "")}.${decimals || "0"}`);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const num = (value) => Number(value) || 0;

/** Tira espaços, quebras de linha e aspas que costumam vir junto ao colar uma chave. */
const cleanEnv = (env) =>
  Object.fromEntries(Object.entries(env).map(([name, value]) => [name, String(value ?? "").trim().replace(/^(["'])(.*)\1$/, "$2").trim()]));

function apiMessage(body) {
  const error = (Array.isArray(body) ? body[0] : body)?.error;
  const detail = error?.details?.flatMap((d) => d.errors ?? []).map((e) => e.message).find(Boolean);
  if (error === "invalid_grant") return "O acesso do Google venceu ou foi revogado. Gere um novo GOOGLE_REFRESH_TOKEN.";
  return detail ?? error?.error_user_msg ?? error?.message ?? body?.error_description ?? body?.message ?? body?.title ?? "";
}

/** JSON com limite de tempo e novas tentativas quando a API está ocupada. */
async function fetchJson(fetcher, url, init, retryDelay) {
  for (let attempt = 1; ; attempt++) {
    let response;
    try {
      response = await fetcher(url, { ...init, signal: AbortSignal.timeout(90_000) });
    } catch (error) {
      if (attempt < 4) {
        await wait(retryDelay * 2 ** attempt);
        continue;
      }
      throw new Error(`Sem resposta de ${new URL(url).hostname} (${error.name}).`);
    }
    const body = await response.json().catch(() => null);
    if (response.ok && body !== null) return body;
    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      await wait(retryDelay * 2 ** attempt);
      continue;
    }
    const error = new Error(`${new URL(url).hostname} respondeu ${response.status}. ${apiMessage(body)}`.trim().slice(0, 300));
    throw Object.assign(error, { status: response.status, body });
  }
}

export function createCollectors(rawEnv, { fetcher = fetch, retryDelay = 1000 } = {}) {
  const env = cleanEnv(rawEnv);
  const call = (url, init) => fetchJson(fetcher, url, init, retryDelay);
  const digits = (name) => env[name].replace(/\D/g, "");

  const vtexHost = `https://${env.PITTOL_VTEX_ACCOUNT}.vtexcommercestable.com.br`;
  /** A VTEX dá o mesmo 401 para chave errada e para falta de permissão. O login de chaves separa os dois casos. */
  async function explainVtex(error) {
    if (error.status !== 401 && error.status !== 403) return error;
    if (/^vtexappkey-/.test(env.PITTOL_VTEX_APP_TOKEN)) {
      return new Error("As chaves da VTEX estão trocadas: a que começa com vtexappkey- vai em PITTOL_VTEX_APP_KEY.");
    }
    const status = await call(`${vtexHost}/api/vtexid/apptoken/login?an=${env.PITTOL_VTEX_ACCOUNT}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ appkey: env.PITTOL_VTEX_APP_KEY, apptoken: env.PITTOL_VTEX_APP_TOKEN }),
    }).then((body) => body.authStatus, (e) => e.body?.authStatus);
    if (status === "WrongCredentials") {
      return new Error("A VTEX não reconheceu o par de chaves. Confira PITTOL_VTEX_APP_KEY e PITTOL_VTEX_APP_TOKEN, e se a chave está ativa.");
    }
    if (status === "Success") {
      return new Error("A VTEX reconheceu a chave, mas ela não tem permissão para ver pedidos. Adicione um perfil com acesso ao OMS.");
    }
    return error;
  }

  let google = null;
  async function googleToken() {
    if (google && google.expires > Date.now()) return google.token;
    const body = await call("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        refresh_token: env.GOOGLE_REFRESH_TOKEN,
      }),
    });
    google = { token: body.access_token, expires: Date.now() + (body.expires_in - 120) * 1000 };
    return google.token;
  }
  const googlePost = async (url, body, headers = {}) =>
    call(url, {
      method: "POST",
      headers: { authorization: `Bearer ${await googleToken()}`, "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  const googleSearch = (query) =>
    googlePost(`${GOOGLE_ADS_API}/customers/${digits("PITTOL_GOOGLE_ADS_CUSTOMER_ID")}/googleAds:searchStream`, { query }, {
      "developer-token": env.GOOGLE_ADS_DEVELOPER_TOKEN,
      ...(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID && { "login-customer-id": digits("GOOGLE_ADS_LOGIN_CUSTOMER_ID") }),
    });

  /** Todas as páginas de uma consulta à conta de anúncios do Meta. */
  async function metaList(edge, params) {
    const rows = [];
    let after = "";
    do {
      const query = new URLSearchParams({ ...params, ...(after && { after }) });
      const body = await call(`${META_API}/act_${digits("PITTOL_META_ACCOUNT_ID")}/${edge}?${query}`, {
        headers: { authorization: `Bearer ${env.PITTOL_META_TOKEN}` },
      });
      if (!Array.isArray(body.data)) throw new Error("O Meta respondeu em um formato inesperado.");
      rows.push(...body.data);
      after = body.paging?.next ? body.paging.cursors.after : "";
    } while (after);
    return rows;
  }
  const metaByDay = (level, fields, from, to) =>
    metaList("insights", { level, time_increment: "1", time_range: JSON.stringify({ since: from, until: to }), fields, limit: "200" });
  /** Linhas de um relatório do GA4, por dia. */
  async function ga4Report(from, to, dimensions, metrics, filter) {
    const body = await googlePost(
      `https://analyticsdata.googleapis.com/v1beta/properties/${digits("PITTOL_GA4_PROPERTY_ID")}:runReport`,
      {
        dateRanges: [{ startDate: from, endDate: to }],
        dimensions: ["date", ...dimensions].map((name) => ({ name })),
        metrics: metrics.map((name) => ({ name })),
        limit: "100000",
        ...filter,
      },
    );
    if (body.rowCount > 100_000) throw new Error("O Analytics trouxe mais linhas do que cabe em uma consulta.");
    return (body.rows ?? []).map(({ dimensionValues, metricValues }) => {
      const [date, ...rest] = dimensionValues.map((d) => d.value);
      return { date: date.replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3"), dimensions: rest, metrics: metricValues.map((m) => num(m.value)) };
    });
  }
  const metaPurchases = (list) => num(list?.find((a) => a.action_type === "omni_purchase")?.value);
  const https = (url) => (/^https:\/\//.test(url ?? "") ? url : "");

  /**
   * Saldo de cada conta agora. kind: "balance" é dinheiro pré-pago; "limit" é o que falta para o limite de gastos da conta;
   * "none" é conta cobrada depois do gasto, sem saldo nem limite.
   */
  const balances = {
    async google(now) {
      const batches = await googleSearch(`
        SELECT account_budget.adjusted_spending_limit_micros, account_budget.adjusted_spending_limit_type, account_budget.amount_served_micros,
          account_budget.approved_start_date_time, account_budget.approved_end_date_time
        FROM account_budget WHERE account_budget.status = 'APPROVED'`);
      const time = new Date(now + TZ_OFFSET).toISOString().slice(0, 19).replace("T", " ");
      const budget = batches
        .flatMap((batch) => batch.results ?? [])
        .map((r) => r.accountBudget)
        .find((b) => (b.approvedStartDateTime ?? "") <= time && (!b.approvedEndDateTime || b.approvedEndDateTime > time));
      if (!budget || budget.adjustedSpendingLimitType === "INFINITE" || budget.adjustedSpendingLimitMicros === undefined) return { kind: "none", amount: null };
      return { kind: "balance", amount: (num(budget.adjustedSpendingLimitMicros) - num(budget.amountServedMicros)) / 1e6 };
    },
    async meta() {
      const fields = "is_prepay_account,funding_source_details,spend_cap,amount_spent";
      const account = await call(`${META_API}/act_${digits("PITTOL_META_ACCOUNT_ID")}?${new URLSearchParams({ fields })}`, {
        headers: { authorization: `Bearer ${env.PITTOL_META_TOKEN}` },
      });
      const details = account.funding_source_details;
      // O texto só é o saldo em conta pré-paga; no cartão ele traz os últimos números do cartão.
      if (account.is_prepay_account || details?.type === 20) {
        const amount = parseMoney(details?.display_string);
        if (amount === null) throw new Error("O Meta não informou o saldo da conta pré-paga. O token pode não ter permissão para ver o pagamento.");
        return { kind: "balance", amount };
      }
      // Limite e gasto vêm em centavos; limite zero é conta sem limite.
      if (num(account.spend_cap) > 0) return { kind: "limit", amount: (num(account.spend_cap) - num(account.amount_spent)) / 100 };
      return { kind: "none", amount: null };
    },
  };

  return {
    balance: (channel, now = Date.now()) => balances[channel](now),

    async vtex(from, to) {
      const rows = new Map();
      for (const date of eachDay(from, to)) {
        // O dia de Brasília vai das 3h às 3h em UTC.
        const start = new Date(Date.parse(date) - TZ_OFFSET);
        const end = new Date(start.getTime() + DAY - 1);
        for (let page = 1, pages = 1; page <= pages; page++) {
          const query = new URLSearchParams({
            f_creationDate: `creationDate:[${start.toISOString()} TO ${end.toISOString()}]`,
            orderBy: "creationDate,asc",
            per_page: "100",
            page: String(page),
          });
          const body = await call(`${vtexHost}/api/oms/pvt/orders?${query}`, {
            headers: {
              accept: "application/json",
              "x-vtex-api-appkey": env.PITTOL_VTEX_APP_KEY,
              "x-vtex-api-apptoken": env.PITTOL_VTEX_APP_TOKEN,
            },
          }).catch(async (error) => {
            throw await explainVtex(error);
          });
          if (!Array.isArray(body.list) || !body.paging) throw new Error("A VTEX respondeu em um formato inesperado.");
          pages = body.paging.pages;
          // A VTEX só entrega 30 páginas por consulta; melhor avisar do que somar pela metade.
          if (pages > 30) throw new Error(`Mais de 3.000 pedidos em ${date}: passou do limite da consulta da VTEX.`);
          for (const order of body.list) {
            const status = order.status || "desconhecido";
            const payment = order.paymentNames || "Não informado";
            const key = JSON.stringify([date, status, payment]);
            const row = rows.get(key) ?? { date, status, payment, orders: 0, items: 0, cents: 0 };
            row.orders += 1;
            row.items += num(order.totalItems);
            row.cents += Math.round(num(order.totalValue));
            rows.set(key, row);
          }
        }
      }
      return [...rows.values()];
    },

    async google(from, to) {
      const batches = await googleSearch(`
        SELECT campaign.id, campaign.name, segments.date, metrics.cost_micros, metrics.impressions,
          metrics.clicks, metrics.conversions, metrics.conversions_value
        FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}'`);
      return batches.flatMap((batch) => batch.results ?? []).map(({ campaign, segments, metrics }) => ({
        date: segments.date,
        id: String(campaign.id),
        name: campaign.name,
        cost: num(metrics.costMicros) / 1e6,
        impressions: num(metrics.impressions),
        clicks: num(metrics.clicks),
        conversions: num(metrics.conversions),
        value: num(metrics.conversionsValue),
      }));
    },

    async meta(from, to) {
      const fields = "campaign_id,campaign_name,spend,impressions,inline_link_clicks,actions,action_values";
      return (await metaByDay("campaign", fields, from, to)).map((r) => ({
        date: r.date_start,
        id: r.campaign_id,
        name: r.campaign_name,
        cost: num(r.spend),
        impressions: num(r.impressions),
        clicks: num(r.inline_link_clicks),
        conversions: metaPurchases(r.actions),
        value: metaPurchases(r.action_values),
      }));
    },

    async creatives(from, to) {
      return (await metaByDay("ad", "ad_id,spend,actions,action_values", from, to)).map((r) => ({
        date: r.date_start,
        id: r.ad_id,
        cost: num(r.spend),
        conversions: metaPurchases(r.actions),
        value: metaPurchases(r.action_values),
      }));
    },

    /** Anúncios ativos com a imagem. O Meta mantém como ativo o conjunto que já passou da data de fim: esses ficam fora. */
    async activeAds(now = Date.now()) {
      const ads = await metaList("ads", {
        effective_status: JSON.stringify(["ACTIVE"]),
        fields:
          "id,name,campaign{name},adset{end_time},preview_shareable_link,creative.thumbnail_width(480).thumbnail_height(480){thumbnail_url,image_url}",
        limit: "50",
      });
      return ads
        .filter((ad) => !(Date.parse(ad.adset?.end_time) < now))
        .map((ad) => ({
          id: ad.id,
          name: ad.name ?? "",
          campaign: ad.campaign?.name ?? "",
          image: https(ad.creative?.thumbnail_url) || https(ad.creative?.image_url),
          link: https(ad.preview_shareable_link),
        }));
    },

    async ga4(from, to) {
      const report = await ga4Report(from, to, ["sessionDefaultChannelGroup", "sessionSource", "sessionMedium", "sessionCampaignId"], [
        "sessions",
        "ecommercePurchases",
        "purchaseRevenue",
      ]);
      const rows = new Map();
      for (const { date, dimensions, metrics } of report) {
        const [group, source, medium, campaignId] = dimensions;
        const [sessions, purchases, revenue] = metrics;
        const { channel, campaign } = trafficChannel({ channel: group, source, medium, campaignId });
        const key = JSON.stringify([date, channel, campaign]);
        const row = rows.get(key) ?? { date, channel, campaign, sessions: 0, purchases: 0, revenue: 0 };
        row.sessions += sessions;
        row.purchases += purchases;
        row.revenue += revenue;
        rows.set(key, row);
      }
      return [...rows.values()];
    },

    /** De onde o cliente veio na primeira visita e de onde veio na visita em que comprou. */
    async paths(from, to) {
      const visit = (prefix) => ["DefaultChannelGroup", "SourceMedium", "CampaignName", "CampaignId"].map((name) => prefix + name);
      const touch = ([group, sourceMedium, name, campaignId]) => {
        const [source, medium = ""] = sourceMedium.split(" / ");
        const { channel, campaign: id } = trafficChannel({ channel: group, source, medium, campaignId });
        return [channel, id, campaignName(name)];
      };
      const bought = { metricFilter: { filter: { fieldName: "ecommercePurchases", numericFilter: { operation: "GREATER_THAN", value: { int64Value: "0" } } } } };
      const purchases = await ga4Report(from, to, [...visit("firstUser"), ...visit("session")], ["ecommercePurchases", "purchaseRevenue"], bought);
      const arrivals = await ga4Report(from, to, visit("firstUser"), ["newUsers"]);
      const rows = new Map();
      const add = (date, first, last, values) => {
        const key = JSON.stringify([date, first, last]);
        const row = rows.get(key) ?? { date, first, last, newUsers: 0, purchases: 0, revenue: 0 };
        for (const [name, value] of Object.entries(values)) row[name] += value;
        rows.set(key, row);
      };
      for (const { date, dimensions, metrics } of purchases) {
        add(date, touch(dimensions.slice(0, 4)), touch(dimensions.slice(4)), { purchases: metrics[0], revenue: metrics[1] });
      }
      for (const { date, dimensions, metrics } of arrivals) {
        if (metrics[0] > 0) add(date, touch(dimensions), ["", "", ""], { newUsers: metrics[0] });
      }
      return [...rows.values()];
    },
  };
}

/* ---------- Resumo para a tela ---------- */

export function getReport(db, range, now = Date.now()) {
  const { current, previous } = periodFor(range, now);
  const sync = new Map(db.prepare("SELECT * FROM pittol_sync").all().map((s) => [s.source, s]));
  const covers = (source, { from, to }) => {
    const s = sync.get(source);
    return Boolean(s?.since && s.since <= from && s.through >= to);
  };
  const all = (sql, { from, to }) => db.prepare(sql).all({ from, to });
  const when = "date BETWEEN :from AND :to";

  const totals = (period) => {
    const vtex = { orders: 0, revenue: 0, items: 0, pending: 0, pendingRevenue: 0, canceled: 0, canceledRevenue: 0 };
    for (const r of all(`SELECT status, sum(orders) orders, sum(items) items, sum(cents) cents FROM pittol_vtex WHERE ${when} GROUP BY status`, period)) {
      const group = orderGroup(r.status);
      if (group === "approved") {
        vtex.orders += r.orders;
        vtex.items += r.items;
        vtex.revenue += r.cents / 100;
      } else {
        vtex[group] += r.orders;
        vtex[`${group}Revenue`] += r.cents / 100;
      }
    }
    const ads = { google: null, meta: null };
    for (const { channel, ...sums } of all(`
      SELECT channel, sum(cost) cost, sum(impressions) impressions, sum(clicks) clicks, sum(conversions) conversions, sum(value) value
      FROM pittol_ads WHERE ${when} GROUP BY channel`, period)) ads[channel] = sums;
    const noAds = { cost: 0, impressions: 0, clicks: 0, conversions: 0, value: 0 };
    const [ga4] = all(`
      SELECT coalesce(sum(sessions), 0) sessions, coalesce(sum(purchases), 0) purchases, coalesce(sum(revenue), 0) revenue
      FROM pittol_traffic WHERE ${when}`, period);
    // Sem todos os dias do período a soma enganaria: fica nula e a tela explica.
    return {
      vtex: covers("vtex", period) ? vtex : null,
      google: covers("google", period) ? (ads.google ?? noAds) : null,
      meta: covers("meta", period) ? (ads.meta ?? noAds) : null,
      ga4: covers("ga4", period) ? ga4 : null,
    };
  };

  const byDate = new Map(eachDay(current.from, current.to).map((date) => {
    const has = (source, empty) => (covers(source, { from: date, to: date }) ? empty : null);
    const revenueLastYear = covers("vtex", { from: yearBefore(date), to: yearBefore(date) }) ? 0 : null;
    return [date, { date, revenue: has("vtex", 0), revenueLastYear, orders: has("vtex", 0), google: has("google", 0), meta: has("meta", 0), sessions: has("ga4", 0) }];
  }));
  for (const r of all(`SELECT date, status, sum(orders) orders, sum(cents) cents FROM pittol_vtex WHERE ${when} GROUP BY date, status`, current)) {
    if (orderGroup(r.status) !== "approved") continue;
    const day = byDate.get(r.date);
    day.revenue += r.cents / 100;
    day.orders += r.orders;
  }
  const lastYear = { from: yearBefore(current.from), to: yearBefore(current.to) };
  const revenueLastYear = new Map();
  for (const r of all(`SELECT date, status, sum(cents) cents FROM pittol_vtex WHERE ${when} GROUP BY date, status`, lastYear)) {
    if (orderGroup(r.status) === "approved") revenueLastYear.set(r.date, (revenueLastYear.get(r.date) ?? 0) + r.cents / 100);
  }
  for (const day of byDate.values()) {
    if (day.revenueLastYear !== null) day.revenueLastYear = revenueLastYear.get(yearBefore(day.date)) ?? 0;
  }
  for (const r of all(`SELECT date, channel, sum(cost) cost FROM pittol_ads WHERE ${when} GROUP BY date, channel`, current)) byDate.get(r.date)[r.channel] = r.cost;
  for (const r of all(`SELECT date, sum(sessions) sessions FROM pittol_traffic WHERE ${when} GROUP BY date`, current)) byDate.get(r.date).sessions = r.sessions;

  const payments = new Map();
  for (const r of all(`SELECT payment, status, sum(orders) orders, sum(cents) cents FROM pittol_vtex WHERE ${when} GROUP BY payment, status`, current)) {
    if (orderGroup(r.status) !== "approved") continue;
    const p = payments.get(r.payment) ?? { name: r.payment, orders: 0, revenue: 0 };
    p.orders += r.orders;
    p.revenue += r.cents / 100;
    payments.set(r.payment, p);
  }

  /** Anúncios ativos do Meta nos últimos 7 dias: os que gastaram sem vender e os de maior ROAS. */
  const creatives = () => {
    const week = { from: addDays(current.to, 1 - CREATIVES_DAYS), to: current.to };
    if (!covers("creatives", week)) return null;
    const rows = all(`
      WITH history AS (
        SELECT ad_id, min(date) since, max(CASE WHEN conversions > 0 THEN date END) last_sale
        FROM pittol_ad_days WHERE date <= :to AND (cost > 0 OR conversions > 0) GROUP BY ad_id
      )
      SELECT a.ad_id id, a.name, a.campaign, a.image, a.link, h.since, h.last_sale lastSale, coalesce(s.value, 0) lastSaleValue,
        sum(d.cost) cost, sum(d.conversions) conversions, sum(d.value) value
      FROM pittol_active_ads a JOIN history h USING (ad_id) JOIN pittol_ad_days d USING (ad_id)
        LEFT JOIN pittol_ad_days s ON s.ad_id = a.ad_id AND s.date = h.last_sale
      WHERE d.date BETWEEN :from AND :to
      GROUP BY a.ad_id`, week);
    return {
      ...week,
      noSales: rows.filter((ad) => ad.conversions === 0 && ad.cost > NO_SALES_MIN_COST).sort((a, b) => b.cost - a.cost),
      topRoas: rows
        .filter((ad) => ad.conversions >= TOP_ROAS_MIN_SALES && ad.cost > 0)
        .sort((a, b) => b.value / b.cost - a.value / a.cost),
    };
  };

  /** Saldo das contas e gasto médio por dia, sempre dos últimos 7 dias: não muda com o período escolhido. */
  const balances = () => {
    const to = addDays(localDate(now), -1);
    const pace = { from: addDays(to, 1 - BALANCE_PACE_DAYS), to };
    const spent = new Map(all(`SELECT channel, sum(cost) cost FROM pittol_ads WHERE ${when} GROUP BY channel`, pace).map((r) => [r.channel, r.cost]));
    return db.prepare("SELECT channel, kind, amount, checked, error FROM pittol_balances ORDER BY channel").all().map((b) => ({
      ...b,
      daily: covers(b.channel, pace) ? (spent.get(b.channel) ?? 0) / BALANCE_PACE_DAYS : null,
    }));
  };

  /** Anúncios dos concorrentes, na ordem em que foram enviados. */
  const rivals = () => {
    const s = db.prepare("SELECT through FROM pittol_sync WHERE source = 'rivals'").get();
    if (!s?.through) return null;
    const ads = db.prepare("SELECT ad_id id, page, title, body, started, link, details FROM pittol_rival_ads ORDER BY position, started, ad_id").all();
    return { checked: s.through, ads: ads.map(({ details, ...ad }) => ({ ...ad, ...JSON.parse(details) })) };
  };

  /** Quem trouxe o cliente (primeira visita) e quem fechou a venda (visita da compra), por canal e por campanha. */
  const paths = () => {
    if (!covers("paths", current)) return null;
    const ownMeta = new Map(db.prepare("SELECT campaign_id id, campaign name, max(date) FROM pittol_ads WHERE channel = 'meta' GROUP BY campaign_id").all().map((c) => [c.id, c.name]));
    // Mesma regra da tabela de sessões: campanha do Meta que nunca apareceu na nossa conta é de outra.
    const touch = (channel, id, campaign) => {
      if (channel !== "meta" || !id || !ownMeta.size) return { channel, campaign };
      return ownMeta.has(id) ? { channel, campaign: ownMeta.get(id) } : { channel: "meta-other", campaign: "" };
    };
    const origins = new Map();
    const index = (channel, id, name) => {
      const origin = touch(channel, id, name);
      const key = JSON.stringify([origin.channel, origin.campaign]);
      if (!origins.has(key)) {
        origins.set(key, { index: origins.size, channel: origin.channel, name: origin.campaign, newUsers: 0, brought: 0, closed: 0, closedRevenue: 0 });
      }
      return origins.get(key);
    };
    const flows = new Map();
    for (const r of all(`
      SELECT first_channel, first_id, first_campaign, last_channel, last_id, last_campaign,
        sum(new_users) newUsers, sum(purchases) purchases, sum(revenue) revenue
      FROM pittol_paths WHERE ${when}
      GROUP BY first_channel, first_id, first_campaign, last_channel, last_id, last_campaign`, current)) {
      const first = index(r.first_channel, r.first_id, r.first_campaign);
      first.newUsers += r.newUsers;
      first.brought += r.purchases;
      if (!r.last_channel) continue;
      const last = index(r.last_channel, r.last_id, r.last_campaign);
      last.closed += r.purchases;
      last.closedRevenue += r.revenue;
      const key = `${first.index}|${last.index}`;
      const flow = flows.get(key) ?? [first.index, last.index, 0];
      flow[2] += r.purchases;
      flows.set(key, flow);
    }
    // São milhares de combinações: cada uma vai como [posição de quem trouxe, posição de quem fechou, compras].
    return { origins: [...origins.values()].map(({ index: _, ...origin }) => origin), flows: [...flows.values()] };
  };

  return {
    current,
    previous,
    creatives: creatives(),
    paths: paths(),
    rivals: rivals(),
    balances: balances(),
    totals: totals(current),
    before: totals(previous),
    lastYear: { ...lastYear, revenue: totals(lastYear).vtex?.revenue ?? null },
    series: [...byDate.values()],
    // O nome vem do dia mais recente: em SQLite, as colunas soltas acompanham o max().
    campaigns: all(`
      SELECT channel, campaign_id id, campaign name, max(date) lastDate, sum(cost) cost, sum(clicks) clicks,
        sum(conversions) conversions, sum(value) value
      FROM pittol_ads WHERE ${when} GROUP BY channel, campaign_id ORDER BY cost DESC, value DESC`, current),
    // É de outra conta a campanha do Meta que nunca apareceu na nossa. Sem dados do Meta não dá para saber.
    traffic: all(`
      SELECT CASE WHEN channel = 'meta' AND campaign_id <> ''
          AND EXISTS (SELECT 1 FROM pittol_ads WHERE channel = 'meta')
          AND campaign_id NOT IN (SELECT campaign_id FROM pittol_ads WHERE channel = 'meta')
        THEN 'meta-other' ELSE channel END name,
        sum(sessions) sessions, sum(purchases) purchases, sum(revenue) revenue
      FROM pittol_traffic WHERE ${when} GROUP BY name ORDER BY sessions DESC`, current),
    payments: [...payments.values()].sort((a, b) => b.revenue - a.revenue),
  };
}

/* ---------- Serviço: agenda, coleta e entrega ---------- */

export function createPittol({ db, env = process.env, collectors = createCollectors(env), clock = Date.now, log = console }) {
  initPittol(db);
  const state = (source) => db.prepare("SELECT * FROM pittol_sync WHERE source = ?").get(source);
  const mark = (source, values) => {
    db.prepare("INSERT OR IGNORE INTO pittol_sync (source) VALUES (?)").run(source);
    for (const [column, value] of Object.entries(values)) {
      db.prepare(`UPDATE pittol_sync SET ${column} = ? WHERE source = ?`).run(value, source);
    }
  };
  const filled = cleanEnv(env);
  const configured = (source) => REQUIRED[source].every((name) => filled[name]);

  /** Só a VTEX guarda o ano anterior, para comparar a receita. */
  const historyStart = () => addDays(localDate(clock()), -VTEX_HISTORY_DAYS);
  const lacksHistory = (source) => source === "vtex" && state(source)?.since > historyStart();

  async function collect(source) {
    const yesterday = addDays(localDate(clock()), -1);
    mark(source, { last_try: clock() });
    try {
      if (source === "creatives") saveActiveAds(db, await collectors.activeAds(clock()));
      const through = state(source).through;
      let from = through ? addDays(through < yesterday ? through : yesterday, 1 - RESYNC_DAYS) : addDays(yesterday, 1 - (SHORT_BACKFILL.has(source) ? SHORT_BACKFILL_DAYS : BACKFILL_DAYS));
      while (from <= yesterday) {
        const end = addDays(from, CHUNK_DAYS - 1);
        const to = end < yesterday ? end : yesterday;
        saveRange(db, source, from, to, await collectors[source](from, to));
        from = addDays(to, 1);
      }
      mark(source, { last_ok: clock(), error: null });
      // De trás para a frente: os dias guardados continuam sem buracos se a busca parar no meio.
      while (lacksHistory(source)) {
        const to = addDays(state(source).since, -1);
        const start = addDays(to, 1 - CHUNK_DAYS);
        from = start > historyStart() ? start : historyStart();
        saveRange(db, source, from, to, await collectors[source](from, to));
      }
      log.log(`Pittol: ${source} atualizado até ${yesterday}.`);
    } catch (error) {
      mark(source, { error: error.message });
      log.error(`Pittol: falha em ${source}: ${error.message}`);
    }
  }

  let running = null;
  /** Uma coleta por vez; quem chamar no meio recebe a que já está em curso. */
  const sync = (sources) => {
    running ??= Promise.all(sources.filter(configured).map(collect))
      .catch((error) => log.error(error))
      .finally(() => {
        running = null;
      });
    return running;
  };

  /** Uma falha guarda o motivo e mantém o último saldo lido, com a hora dele. */
  async function readBalance(channel) {
    db.prepare("INSERT INTO pittol_balances (channel, last_try) VALUES (?, ?) ON CONFLICT (channel) DO UPDATE SET last_try = excluded.last_try").run(channel, clock());
    try {
      const { kind, amount } = await collectors.balance(channel, clock());
      db.prepare("UPDATE pittol_balances SET kind = ?, amount = ?, checked = ?, error = NULL WHERE channel = ?").run(kind, amount, clock(), channel);
    } catch (error) {
      db.prepare("UPDATE pittol_balances SET error = ? WHERE channel = ?").run(error.message, channel);
      log.error(`Pittol: falha no saldo de ${channel}: ${error.message}`);
    }
  }
  const syncBalances = (force) => {
    const lastTry = (channel) => db.prepare("SELECT last_try FROM pittol_balances WHERE channel = ?").get(channel)?.last_try ?? 0;
    return Promise.all(["google", "meta"].filter((c) => configured(c) && (force || clock() - lastTry(c) >= BALANCE_MS)).map(readBalance));
  };

  const isDue = (source) => {
    const now = clock();
    const today = localDate(now);
    const syncTime = Date.parse(today) - TZ_OFFSET + SYNC_HOUR * 3_600_000;
    const s = state(source);
    if (!s?.through || lacksHistory(source)) return true;
    const lastDue = now >= syncTime ? syncTime : syncTime - DAY;
    return (s.last_ok ?? 0) < lastDue;
  };

  return {
    /** Confere a cada 10 minutos. Depois de uma falha, espera uma hora para tentar de novo. */
    start() {
      const check = (retryNow) => {
        const due = SOURCES.filter((source) => isDue(source) && (retryNow || clock() - (state(source)?.last_try ?? 0) > RETRY_MS));
        if (due.length) sync(due);
        syncBalances(retryNow);
      };
      check(true);
      const timer = setInterval(() => check(false), 600_000);
      timer.unref();
      return () => clearInterval(timer);
    },
    sync: () => Promise.all([sync(SOURCES), syncBalances(true)]),
    isSyncing: () => running !== null,
    /** Lista de anúncios dos concorrentes enviada pelo Claude. */
    saveRivals(ads) {
      saveRivalAds(db, ads, localDate(clock()));
      return ads.length;
    },
    lastTry: () => Math.max(0, ...SOURCES.map((source) => state(source)?.last_try ?? 0)),
    report: (range) => ({
      ...getReport(db, range, clock()),
      syncing: running !== null,
      sources: SOURCES.map((id) => {
        const s = state(id);
        return { id, configured: configured(id), since: s?.since ?? null, through: s?.through ?? null, lastOk: s?.last_ok ?? null, error: s?.error ?? null };
      }),
    }),
  };
}
