import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { createApi } from "./api.mjs";
import { openDb } from "./db.mjs";
import { campaignName, createCollectors, parseMoney, parseRivalAds, createPittol, getReport, initPittol, orderGroup, periodFor, saveActiveAds, saveRange, trafficChannel } from "./pittol.mjs";

const NOW = Date.UTC(2026, 11, 17, 15); // 17/12/2026, 12h em Brasília
const ENV = {
  PITTOL_VTEX_ACCOUNT: "loja", PITTOL_VTEX_APP_KEY: "chave", PITTOL_VTEX_APP_TOKEN: "token-vtex",
  PITTOL_GOOGLE_ADS_CUSTOMER_ID: "123-456-7890", GOOGLE_ADS_DEVELOPER_TOKEN: "dev",
  GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "segredo", GOOGLE_REFRESH_TOKEN: "refresh",
  PITTOL_META_ACCOUNT_ID: "act_99", PITTOL_META_TOKEN: "token-meta", PITTOL_GA4_PROPERTY_ID: "55",
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const quiet = { log() {}, error() {} };

/** Simula as APIs e guarda o que foi pedido. */
function fakeApis(answer) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url: new URL(url), init });
    if (String(url).startsWith("https://oauth2.")) return json({ access_token: "acesso", expires_in: 3600 });
    return answer(new URL(url), init, calls.length);
  };
  return { calls, collectors: createCollectors(ENV, { fetcher, retryDelay: 0 }) };
}

test("períodos terminam ontem e o mês compara os mesmos dias", () => {
  assert.deepEqual(periodFor("1", NOW), { current: { from: "2026-12-16", to: "2026-12-16" }, previous: { from: "2026-12-15", to: "2026-12-15" } });
  assert.deepEqual(periodFor("7", NOW), { current: { from: "2026-12-10", to: "2026-12-16" }, previous: { from: "2026-12-03", to: "2026-12-09" } });
  assert.deepEqual(periodFor("14", NOW), { current: { from: "2026-12-03", to: "2026-12-16" }, previous: { from: "2026-11-19", to: "2026-12-02" } });
  assert.deepEqual(periodFor("month", NOW), { current: { from: "2026-12-01", to: "2026-12-16" }, previous: { from: "2026-11-01", to: "2026-11-16" } });
  // Ontem foi 30/03: fevereiro termina antes.
  assert.deepEqual(periodFor("month", Date.UTC(2027, 2, 31, 15)).previous, { from: "2027-02-01", to: "2027-02-28" });
  // Às 22h de Brasília já é outro dia em UTC.
  assert.equal(periodFor("1", Date.UTC(2026, 11, 18, 1)).current.to, "2026-12-16");
});

test("VTEX: pagina, usa o dia de Brasília e soma sem guardar clientes", async () => {
  const order = (status, totalValue, paymentNames = "Pix") => ({ orderId: "1", clientName: "Fulano", status, totalValue, totalItems: 2, paymentNames });
  const { calls, collectors } = fakeApis((url) =>
    url.searchParams.get("page") === "1"
      ? json({ list: [order("invoiced", 10_050), order("invoiced", 5_000)], paging: { pages: 2 } })
      : json({ list: [order("canceled", 900, null)], paging: { pages: 2 } }));
  const rows = await collectors.vtex("2026-12-16", "2026-12-16");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.searchParams.get("f_creationDate"), "creationDate:[2026-12-16T03:00:00.000Z TO 2026-12-17T02:59:59.999Z]");
  assert.deepEqual(rows, [
    { date: "2026-12-16", status: "invoiced", payment: "Pix", orders: 2, items: 4, cents: 15_050 },
    { date: "2026-12-16", status: "canceled", payment: "Não informado", orders: 1, items: 2, cents: 900 },
  ]);
});

test("Google Ads e GA4 convertem as respostas e dividem o mesmo acesso", async () => {
  const { calls, collectors } = fakeApis((url) =>
    url.hostname.startsWith("googleads")
      ? json([{ results: [{ campaign: { id: "7", name: "PMax" }, segments: { date: "2026-12-16" }, metrics: { costMicros: "1328455213", impressions: "10", clicks: "5", conversions: 1.5, conversionsValue: 99.9 } }] }, {}])
      : json({ rows: [
        ["Direct", "(direct)", "(none)", "(not set)", "12", "1", "50.5"],
        ["Unassigned", "meta | ig", "Instagram_Stories", "(not set)", "8", "2", "30"],
        ["Mobile Push Notifications", "meta | fb", "Facebook_Mobile_Feed", "(not set)", "4", "1", "20"],
      ].map((v) => ({ dimensionValues: ["20261216", ...v.slice(0, 4)].map((value) => ({ value })), metricValues: v.slice(4).map((value) => ({ value })) })) }));
  assert.deepEqual(await collectors.google("2026-12-16", "2026-12-16"), [
    { date: "2026-12-16", id: "7", name: "PMax", cost: 1328.455213, impressions: 10, clicks: 5, conversions: 1.5, value: 99.9 },
  ]);
  assert.deepEqual(await collectors.ga4("2026-12-16", "2026-12-16"), [
    { date: "2026-12-16", channel: "Direct", campaign: "", sessions: 12, purchases: 1, revenue: 50.5 },
    { date: "2026-12-16", channel: "meta", campaign: "", sessions: 12, purchases: 3, revenue: 50 },
  ]);
  assert.match(calls[1].url.pathname, /customers\/1234567890\//);
  assert.equal(calls.filter((c) => c.url.hostname.startsWith("oauth2")).length, 1);
});

test("Meta: segue as páginas e não põe o token no endereço", async () => {
  const row = (id) => ({ date_start: "2026-12-16", campaign_id: id, campaign_name: id, spend: "10.5", impressions: "9", inline_link_clicks: "3", actions: [{ action_type: "purchase", value: "8" }, { action_type: "omni_purchase", value: "2" }], action_values: [{ action_type: "omni_purchase", value: "300.4" }] });
  const { calls, collectors } = fakeApis((url) =>
    url.searchParams.get("after") ? json({ data: [row("b")], paging: { cursors: { after: "z" } } })
      : json({ data: [row("a")], paging: { next: "https://x", cursors: { after: "p2" } } }));
  const rows = await collectors.meta("2026-12-16", "2026-12-16");
  assert.deepEqual(rows.map((r) => [r.id, r.cost, r.conversions, r.value]), [["a", 10.5, 2, 300.4], ["b", 10.5, 2, 300.4]]);
  assert.ok(calls.every((c) => !c.url.href.includes("token-meta") && c.url.pathname.includes("/act_99/")));
});

test("criativos: lê os ativos, descarta conjunto encerrado e endereço que não é https", async () => {
  const ad = (id, extra) => ({ id, name: `Anúncio ${id}`, campaign: { name: "C" }, creative: { thumbnail_url: "https://img/1" }, preview_shareable_link: "https://fb.me/1", ...extra });
  const { calls, collectors } = fakeApis((url) =>
    url.pathname.endsWith("/ads")
      ? json({ data: [ad("1"), ad("2", { adset: { end_time: "2026-12-13T00:00:00-0300" } }), ad("3", { adset: { end_time: "2026-12-31T00:00:00-0300" }, creative: { thumbnail_url: "javascript:x", image_url: "https://img/3" }, preview_shareable_link: undefined })] })
      : json({ data: [{ date_start: "2026-12-16", ad_id: "1", spend: "2.5", actions: [{ action_type: "omni_purchase", value: "1" }], action_values: [{ action_type: "omni_purchase", value: "80" }] }, { date_start: "2026-12-16", ad_id: "2", spend: "1" }] }));
  assert.deepEqual(await collectors.activeAds(NOW), [
    { id: "1", name: "Anúncio 1", campaign: "C", image: "https://img/1", link: "https://fb.me/1" },
    { id: "3", name: "Anúncio 3", campaign: "C", image: "https://img/3", link: "" },
  ]);
  assert.equal(calls[0].url.searchParams.get("effective_status"), '["ACTIVE"]');
  assert.deepEqual(await collectors.creatives("2026-12-16", "2026-12-16"), [
    { date: "2026-12-16", id: "1", cost: 2.5, conversions: 1, value: 80 },
    { date: "2026-12-16", id: "2", cost: 1, conversions: 0, value: 0 },
  ]);
});

test("criativos: nos últimos 7 dias, separa quem gastou sem vender de quem tem o maior ROAS", () => {
  const db = openDb(":memory:");
  initPittol(db);
  const row = (id, date, cost, conversions = 0, value = 0) => ({ id, date: `2026-12-${date}`, cost, conversions, value });
  assert.equal(getReport(db, "7", NOW).creatives, null);
  saveRange(db, "creatives", "2026-12-01", "2026-12-16", [
    row("vendeu-antes", "09", 5, 1, 90), row("vendeu-antes", "10", 4), row("vendeu-antes", "16", 4),
    row("novo", "16", 6),
    row("gastou-5", "02", 50), row("gastou-5", "16", 5),
    row("vendeu-na-semana", "10", 20, 1, 30), row("vendeu-na-semana", "16", 20),
    row("roas-7", "16", 10, 3, 70),
    row("roas-20", "15", 5, 2, 100), row("roas-20", "16", 5, 1, 100),
    row("duas-vendas", "16", 0.1, 2, 200),
    row("pausado", "16", 50),
  ]);
  const ids = ["vendeu-antes", "novo", "gastou-5", "vendeu-na-semana", "roas-7", "roas-20", "duas-vendas"];
  saveActiveAds(db, ids.map((id) => ({ id, name: id, campaign: "C", image: "", link: "" })));
  const { from, to, noSales, topRoas } = getReport(db, "7", NOW).creatives;
  assert.deepEqual([from, to], ["2026-12-10", "2026-12-16"]);
  assert.deepEqual(noSales.map((a) => [a.id, a.cost, a.since, a.lastSale, a.lastSaleValue]), [
    ["vendeu-antes", 8, "2026-12-09", "2026-12-09", 90],
    ["novo", 6, "2026-12-16", null, 0],
  ]);
  assert.deepEqual(topRoas.map((a) => [a.id, a.cost, a.value]), [["roas-20", 10, 200], ["roas-7", 10, 70]]);
  // As listas não mudam com o período escolhido.
  assert.deepEqual(getReport(db, "1", NOW).creatives, { from, to, noSales, topRoas });
  assert.deepEqual(getReport(db, "90", NOW).creatives, { from, to, noSales, topRoas });
});

test("repete quando a API está ocupada e explica o erro definitivo", async () => {
  const busy = fakeApis((url, init, n) => (n === 1 ? json({}, 429) : json({ list: [], paging: { pages: 0 } })));
  assert.deepEqual(await busy.collectors.vtex("2026-12-16", "2026-12-16"), []);
  const denied = fakeApis(() => json({ error: { message: "Token inválido" } }, 400));
  await assert.rejects(denied.collectors.meta("2026-12-16", "2026-12-16"), /respondeu 400\. Token inválido/);
  assert.equal(denied.calls.length, 1);
});

test("VTEX: separa chave errada, falta de permissão e chaves trocadas", async () => {
  const collect = (authStatus, env = {}) => {
    const fetcher = async (url) =>
      String(url).includes("/apptoken/login") ? json({ authStatus }, authStatus === "Success" ? 200 : 401) : json({ title: "Unauthorized" }, 401);
    return createCollectors({ ...ENV, ...env }, { fetcher, retryDelay: 0 }).vtex("2026-12-16", "2026-12-16");
  };
  await assert.rejects(collect("WrongCredentials"), /não reconheceu o par/);
  await assert.rejects(collect("Success"), /não tem permissão para ver pedidos/);
  await assert.rejects(collect("Outro"), /respondeu 401/);
  await assert.rejects(collect("WrongCredentials", { PITTOL_VTEX_APP_TOKEN: "vtexappkey-loja-X" }), /trocadas/);
});

test("ignora espaços e aspas colados junto com a chave", async () => {
  let headers;
  const fetcher = async (url, init) => {
    headers = init.headers;
    return json({ list: [], paging: { pages: 0 } });
  };
  const env = { ...ENV, PITTOL_VTEX_APP_KEY: ' "chave"\n', PITTOL_VTEX_APP_TOKEN: " token-vtex " };
  await createCollectors(env, { fetcher }).vtex("2026-12-16", "2026-12-16");
  assert.deepEqual([headers["x-vtex-api-appkey"], headers["x-vtex-api-apptoken"]], ["chave", "token-vtex"]);
});

test("primeira coleta busca 180 dias; as seguintes refazem 14 e uma falha preserva os dados", async () => {
  const db = openDb(":memory:");
  let now = NOW;
  let broken = false;
  const ranges = [];
  const collectors = {
    activeAds: async () => [],
    creatives: async () => [],
    async meta(from, to) {
      if (broken) throw new Error("fora do ar");
      ranges.push([from, to]);
      return [{ date: to, id: "1", name: "C", cost: 10, impressions: 1, clicks: 1, conversions: 1, value: 20 }];
    },
  };
  const env = { PITTOL_META_ACCOUNT_ID: "1", PITTOL_META_TOKEN: "t" };
  const service = createPittol({ db, env, collectors, clock: () => now, log: quiet });
  await service.sync();
  assert.equal(ranges.length, 6);
  assert.deepEqual([ranges[0][0], ranges.at(-1)[1]], ["2026-06-20", "2026-12-16"]);

  now += 86_400_000;
  await service.sync();
  assert.deepEqual(ranges.slice(6), [["2026-12-03", "2026-12-17"]]);

  broken = true;
  now += 86_400_000;
  await service.sync();
  const { sources, totals } = service.report("7");
  const meta = sources.find((s) => s.id === "meta");
  assert.equal(meta.error, "fora do ar");
  assert.equal(meta.through, "2026-12-17");
  // Falta o dia 18: melhor não somar do que somar incompleto.
  assert.equal(totals.meta, null);
  assert.equal(sources.find((s) => s.id === "vtex").configured, false);
});

test("VTEX: completa o ano anterior de trás para a frente e retoma de onde parou", async () => {
  const db = openDb(":memory:");
  let broken = true;
  const ranges = [];
  const collectors = {
    async vtex(from, to) {
      if (broken && from < "2026-05-01") throw new Error("fora do ar");
      ranges.push([from, to]);
      return [{ date: to, status: "invoiced", payment: "Pix", orders: 1, items: 1, cents: 100 }];
    },
  };
  const env = { PITTOL_VTEX_ACCOUNT: "a", PITTOL_VTEX_APP_KEY: "b", PITTOL_VTEX_APP_TOKEN: "c" };
  const service = createPittol({ db, env, collectors, clock: () => NOW, log: quiet });
  const vtex = () => service.report("7").sources.find((s) => s.id === "vtex");
  await service.sync();
  assert.deepEqual([vtex().since, vtex().through, vtex().error], ["2026-05-21", "2026-12-16", "fora do ar"]);
  assert.notEqual(service.report("7").totals.vtex, null);
  assert.equal(service.report("90").lastYear.revenue, null);

  broken = false;
  ranges.length = 0;
  await service.sync();
  assert.deepEqual(ranges.slice(0, 2), [["2026-12-03", "2026-12-16"], ["2026-04-21", "2026-05-20"]]);
  assert.deepEqual([vtex().since, vtex().error], ["2025-09-13", null]);
  assert.notEqual(service.report("90").lastYear.revenue, null);
  ranges.length = 0;
  await service.sync();
  assert.equal(ranges.length, 1);
});

test("receita do ano anterior usa as mesmas datas", () => {
  const db = openDb(":memory:");
  initPittol(db);
  const row = (date, status, cents) => ({ date, status, payment: "Pix", orders: 1, items: 1, cents });
  saveRange(db, "vtex", "2025-12-10", "2026-12-16", [
    row("2025-12-10", "invoiced", 5_000),
    row("2025-12-10", "canceled", 900),
    row("2025-12-17", "invoiced", 700),
    row("2026-12-10", "invoiced", 8_000),
  ]);
  const r = getReport(db, "7", NOW);
  assert.deepEqual(r.lastYear, { from: "2025-12-10", to: "2025-12-16", revenue: 50 });
  assert.deepEqual(r.series.map((d) => d.revenueLastYear), [50, 0, 0, 0, 0, 0, 0]);
  assert.equal(getReport(db, "30", NOW).lastYear.revenue, null);
  // 29/2 não existe no ano anterior: vale o dia 28.
  assert.equal(getReport(db, "1", Date.parse("2028-03-01T15:00:00Z")).lastYear.from, "2027-02-28");
});

test("resumo separa pedidos aprovados, pendentes e cancelados", () => {
  const db = openDb(":memory:");
  initPittol(db);
  const row = (date, status, orders, cents) => ({ date, status, payment: "Pix", orders, items: orders, cents });
  saveRange(db, "vtex", "2026-12-03", "2026-12-16", [
    row("2026-12-09", "invoiced", 1, 5_000),
    row("2026-12-10", "invoiced", 2, 20_000),
    row("2026-12-10", "payment-pending", 1, 700),
    row("2026-12-16", "handling", 1, 10_000),
    row("2026-12-16", "canceled", 3, 900),
  ]);
  const ad = (date, name, cost) => ({ date, id: "1", name, cost, impressions: 1, clicks: 1, conversions: 1, value: 1 });
  saveRange(db, "google", "2026-12-10", "2026-12-16", [ad("2026-12-10", "Nome antigo", 5), ad("2026-12-16", "Nome novo", 7)]);

  const r = getReport(db, "7", NOW);
  assert.deepEqual(r.totals.vtex, { orders: 3, revenue: 300, items: 3, pending: 1, pendingRevenue: 7, canceled: 3, canceledRevenue: 9 });
  assert.equal(r.before.vtex.revenue, 50);
  assert.equal(r.totals.google.cost, 12);
  assert.equal(r.before.google, null);
  assert.equal(r.series.length, 7);
  assert.deepEqual(r.series[0], { date: "2026-12-10", revenue: 200, revenueLastYear: null, orders: 2, google: 5, meta: null, sessions: null });
  assert.equal(r.campaigns[0].name, "Nome novo");
  assert.equal(orderGroup("ready-for-handling"), "approved");
});

test("reconhece os anúncios do Meta que o GA4 classifica errado", () => {
  const META_ID = "120000000000000001";
  const of = (source, medium, campaignId = "(not set)") => trafficChannel({ channel: "GA4", source, medium, campaignId });
  const meta = (campaign = "") => ({ channel: "meta", campaign });
  assert.deepEqual(of("meta | ig", "Instagram_Feed"), meta());
  assert.deepEqual(of("meta+|+fb", "Facebook_Mobile_Feed"), meta());
  assert.deepEqual(of("ig", "paid_social"), meta());
  assert.deepEqual(of("fb", "paid", META_ID), meta(META_ID));
  assert.deepEqual(of("chatgpt.com", "paid", META_ID), meta(META_ID));
  // Orgânico, Google (IDs menores) e o ChatGPT de verdade ficam no canal do GA4.
  const same = { channel: "GA4", campaign: "" };
  for (const args of [["ig", "social"], ["meta", "social"], ["google", "cpc", "21987654321"], ["chatgpt.com", "referral"]]) assert.deepEqual(of(...args), same);
});

test("separa o tráfego de outra conta do Meta, se a nossa já trouxe dados", () => {
  const db = openDb(":memory:");
  initPittol(db);
  const visit = (channel, campaign, sessions) => ({ date: "2026-12-16", channel, campaign, sessions, purchases: 1, revenue: 10 });
  saveRange(db, "ga4", "2026-12-10", "2026-12-16", [visit("Direct", "", 1), visit("meta", "", 5), visit("meta", "100", 4), visit("meta", "200", 3)]);
  const traffic = () => getReport(db, "7", NOW).traffic.map((t) => [t.name, t.sessions]);
  assert.deepEqual(traffic(), [["meta", 12], ["Direct", 1]]);
  saveRange(db, "meta", "2026-12-10", "2026-12-16", [{ date: "2026-12-10", id: "100", name: "C", cost: 1, impressions: 1, clicks: 1, conversions: 0, value: 0 }]);
  assert.deepEqual(traffic(), [["meta", 9], ["meta-other", 3], ["Direct", 1]]);
  assert.equal(getReport(db, "7", NOW).totals.ga4.sessions, 13);
});

test("caminho: coleta a primeira visita e a da compra, com as campanhas do Meta reconhecidas", async () => {
  const cells = (list) => list.map((value) => ({ value }));
  const { calls, collectors } = fakeApis((url, init) => {
    const buying = JSON.parse(init.body).metrics[0].name === "ecommercePurchases";
    const google = ["Cross-network", "google / cpc", "[HA] PMAX", "21987654321"];
    const meta = ["Unassigned", "meta+|+ig / Instagram_Feed", "[HA]+Vendas+|+SC", "120000000000000001"];
    const direct = ["Direct", "(direct) / (none)", "(direct)", "(not set)"];
    return json({ rows: (buying
      ? [[meta, direct, "2", "150.5"], [google, google, "1", "80"]].map(([a, b, ...m]) => ({ dimensionValues: cells(["20261216", ...a, ...b]), metricValues: cells(m) }))
      : [[meta, "40"], [direct, "0"]].map(([a, ...m]) => ({ dimensionValues: cells(["20261216", ...a]), metricValues: cells(m) }))) });
  });
  const date = "2026-12-16";
  const meta = ["meta", "120000000000000001", "[HA] Vendas | SC"];
  assert.deepEqual(await collectors.paths(date, date), [
    { date, first: meta, last: ["Direct", "", ""], newUsers: 0, purchases: 2, revenue: 150.5 },
    { date, first: ["Cross-network", "", "[HA] PMAX"], last: ["Cross-network", "", "[HA] PMAX"], newUsers: 0, purchases: 1, revenue: 80 },
    { date, first: meta, last: ["", "", ""], newUsers: 40, purchases: 0, revenue: 0 },
  ]);
  // O GA4 aceita no máximo 9 dimensões.
  assert.equal(JSON.parse(calls[1].init.body).dimensions.length, 9);
  assert.deepEqual(["%5BHA%5D+Vendas", "50% off", "A + B", "(not set)"].map(campaignName), ["[HA] Vendas", "50% off", "A + B", ""]);
});

test("caminho: separa quem trouxe de quem fechou", () => {
  const db = openDb(":memory:");
  initPittol(db);
  assert.equal(getReport(db, "7", NOW).paths, null);
  const row = (first, last, newUsers, purchases = 0, revenue = 0) => ({ date: "2026-12-16", first, last, newUsers, purchases, revenue });
  const none = ["", "", ""];
  const ours = ["meta", "100", "Nome antigo"];
  const search = ["Paid Search", "", "Institucional"];
  saveRange(db, "meta", "2026-12-10", "2026-12-16", [{ date: "2026-12-10", id: "100", name: "Social", cost: 1, impressions: 1, clicks: 1, conversions: 0, value: 0 }]);
  saveRange(db, "paths", "2026-12-10", "2026-12-16", [
    row(ours, none, 30), row(["meta", "200", ""], none, 9), row(["Direct", "", ""], none, 5),
    row(ours, search, 0, 2, 200), row(search, search, 0, 1, 50), row(["Direct", "", ""], ours, 0, 1, 70),
  ]);
  const { origins, flows } = getReport(db, "7", NOW).paths;
  const label = (o) => o.name || o.channel;
  assert.deepEqual(Object.fromEntries(origins.map((o) => [label(o), [o.newUsers, o.brought, o.closed, o.closedRevenue]])), {
    Social: [30, 2, 1, 70], "meta-other": [9, 0, 0, 0], Direct: [5, 1, 0, 0], Institucional: [0, 1, 3, 250],
  });
  assert.deepEqual(flows.map(([first, last, purchases]) => `${label(origins[first])} > ${label(origins[last])}: ${purchases}`).sort(), [
    "Direct > Social: 1", "Institucional > Institucional: 1", "Social > Institucional: 2",
  ]);
});

test("concorrentes: confere a lista enviada e troca a anterior inteira", () => {
  const ad = { id: "11", page: "Loja A", title: "Tênis  \n novo", started: "2026-11-20", link: "https://outro.site" };
  // Número curto demais não é um anúncio.
  assert.equal(parseRivalAds({ ads: [ad] }), null);
  assert.deepEqual(parseRivalAds({ ads: [{ ...ad, id: "12345" }] }), [
    { id: "12345", page: "Loja A", title: "Tênis novo", body: "", started: "2026-11-20", link: "https://www.facebook.com/ads/library/?id=12345", details: {} },
  ]);
  const tags = { offer: "desconto", category: "tênis", format: "vídeo", hook: "preço", destination: "loja online", ended: "2026-12-17", idea: "Testar cupom" };
  assert.deepEqual(parseRivalAds({ ads: [{ ...ad, id: "12345", ...tags }] })[0].details, tags);
  assert.equal(parseRivalAds({ ads: [{ ...ad, id: "12345", offer: "brinde" }] }), null);
  assert.equal(parseRivalAds({ ads: [{ ...ad, id: "12345", ended: "hoje" }] }), null);
  for (const bad of [null, {}, { ads: "x" }, { ads: [{ ...ad, id: "12345", started: "ontem" }] }, { ads: [{ ...ad, id: "abc12345" }] }]) {
    assert.equal(parseRivalAds(bad), null);
  }

  const db = openDb(":memory:");
  const service = createPittol({ db, env: {}, collectors: {}, clock: () => NOW, log: quiet });
  assert.equal(service.report("7").rivals, null);
  service.saveRivals(parseRivalAds({ ads: [{ ...ad, id: "12345" }, { ...ad, id: "67890", started: "2026-12-10" }] }));
  service.saveRivals(parseRivalAds({ ads: [{ ...ad, id: "67890", started: "2026-12-10" }] }));
  const { checked, ads } = service.report("7").rivals;
  assert.equal(checked, "2026-12-17");
  assert.deepEqual(ads.map((a) => a.id), ["67890"]);
  // A ordem enviada vale mais que a data, e a classificação volta junto.
  service.saveRivals(parseRivalAds({ ads: [{ ...ad, id: "67890", started: "2026-12-10", ...tags }, { ...ad, id: "12345" }] }));
  const sent = service.report("7").rivals.ads;
  assert.deepEqual(sent.map((a) => [a.id, a.offer]), [["67890", "desconto"], ["12345", undefined]]);
});

test("concorrentes: tabela antiga ganha as colunas novas sem perder a lista", () => {
  const db = openDb(":memory:");
  db.exec(`
    CREATE TABLE pittol_rival_ads (ad_id TEXT PRIMARY KEY, page TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, started TEXT NOT NULL, link TEXT NOT NULL) WITHOUT ROWID;
    INSERT INTO pittol_rival_ads VALUES ('12345', 'Loja A', 'Tênis', '', '2026-11-20', 'x');
  `);
  initPittol(db);
  initPittol(db); // Reiniciar não tenta criar de novo.
  assert.deepEqual({ ...db.prepare("SELECT ad_id, position, details FROM pittol_rival_ads").get() }, { ad_id: "12345", position: 0, details: "{}" });
});

test("banco antigo: descarta só o tráfego e busca os 180 dias de novo", async () => {
  const db = openDb(":memory:");
  initPittol(db);
  db.exec(`
    CREATE TABLE pittol_ga4 (date TEXT, channel TEXT, sessions INTEGER, purchases REAL, revenue REAL);
    INSERT INTO pittol_sync (source, since, through, last_ok) VALUES ('ga4', '2026-06-20', '2026-12-16', ${NOW}), ('meta', '2026-06-20', '2026-12-16', ${NOW});
  `);
  const starts = [];
  const collectors = { ga4: async (from) => (starts.push(from), []) };
  const env = { PITTOL_GA4_PROPERTY_ID: "1", GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", GOOGLE_REFRESH_TOKEN: "c" };
  const service = createPittol({ db, env, collectors, clock: () => NOW, log: quiet });
  assert.equal(service.report("7").sources.find((s) => s.id === "meta").through, "2026-12-16");
  await service.sync();
  assert.deepEqual([starts[0], starts.length], ["2026-06-20", 6]);
  initPittol(db); // Reiniciar não apaga de novo.
  assert.equal(db.prepare("SELECT through FROM pittol_sync WHERE source = 'ga4'").get().through, "2026-12-16");
});

test("a senha da Pittol não abre o /admin, nem o contrário", async () => {
  const db = openDb(":memory:");
  const pittol = createPittol({ db, env: {}, collectors: {}, log: quiet });
  const server = createServer(createApi({ db, password: "mesma-senha", pittol, pittolPassword: "mesma-senha" }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = async (area) =>
    (await fetch(`${base}/${area}/login`, { method: "POST", body: '{"password":"mesma-senha"}' })).headers.get("set-cookie").split(";")[0];
  const open = async (path, cookie) => (await fetch(`${base}/${path}`, { headers: { cookie } })).status;

  const client = await login("pittol");
  const admin = await login("admin");
  assert.equal(await open("pittol/report?range=month", client), 200);
  assert.equal(await open("pittol/report", ""), 401);
  assert.equal(await open("pittol/report", admin.replace("ha_admin", "ha_pittol")), 401);
  assert.equal(await open("admin/stats", client.replace("ha_pittol", "ha_admin")), 401);
  assert.equal((await fetch(`${base}/pittol/refresh`, { method: "POST" })).status, 401);
  server.close();
});

test("saldo: lê o valor nos dois formatos do Meta", () => {
  assert.equal(parseMoney("Saldo disponível (R$1.234,56 BRL)"), 1234.56);
  assert.equal(parseMoney("Available balance (R$1,234.56 BRL)"), 1234.56);
  assert.equal(parseMoney("Saldo disponível (R$ 1.234 BRL)"), 1234);
  assert.equal(parseMoney("Saldo disponível (R$0,00 BRL)"), 0);
  assert.equal(parseMoney("Visa"), null);
});

test("saldo: usa o orçamento vigente do Google e separa pré-pago, limite e cartão no Meta", async () => {
  let budgets = [];
  let account = {};
  const fetcher = async (url) => {
    const body = url.includes("oauth2") ? { access_token: "a", expires_in: 3600 } : url.includes("googleads") ? [{ results: budgets.map((accountBudget) => ({ accountBudget })) }] : account;
    return { ok: true, status: 200, json: async () => body };
  };
  const { balance } = createCollectors({ PITTOL_GOOGLE_ADS_CUSTOMER_ID: "1", PITTOL_META_ACCOUNT_ID: "2" }, { fetcher, retryDelay: 0 });
  const old = { adjustedSpendingLimitType: "INFINITE", amountServedMicros: "9", approvedStartDateTime: "2018-01-01 00:00:00", approvedEndDateTime: "2023-01-01 00:00:00" };
  const live = { adjustedSpendingLimitMicros: "5000000000", amountServedMicros: "4250500000", approvedStartDateTime: "2023-01-01 00:00:00" };
  budgets = [old, live];
  assert.deepEqual(await balance("google", NOW), { kind: "balance", amount: 749.5 });
  budgets = [{ ...old, approvedEndDateTime: undefined }];
  assert.deepEqual(await balance("google", NOW), { kind: "none", amount: null });

  account = { is_prepay_account: true, funding_source_details: { type: 20, display_string: "Saldo disponível (R$1.500,00 BRL)" }, spend_cap: "0" };
  assert.deepEqual(await balance("meta"), { kind: "balance", amount: 1500 });
  account = { is_prepay_account: true };
  await assert.rejects(balance("meta"), /não informou o saldo/);
  account = { is_prepay_account: false, funding_source_details: { type: 1, display_string: "VISA *1234" }, spend_cap: "100000", amount_spent: "25000" };
  assert.deepEqual(await balance("meta"), { kind: "limit", amount: 750 });
  account = { ...account, spend_cap: "0" };
  assert.deepEqual(await balance("meta"), { kind: "none", amount: null });
});

test("saldo: média dos últimos 7 dias em qualquer período, e uma falha mantém o último valor", async () => {
  const db = openDb(":memory:");
  let broken = false;
  const collectors = {
    activeAds: async () => [],
    creatives: async () => [],
    meta: async (from, to) => (to === "2026-12-16" ? [{ date: to, id: "1", name: "C", cost: 700, impressions: 1, clicks: 1, conversions: 0, value: 0 }] : []),
    async balance() {
      if (broken) throw new Error("fora do ar");
      return { kind: "balance", amount: 300 };
    },
  };
  const service = createPittol({ db, env: { PITTOL_META_ACCOUNT_ID: "1", PITTOL_META_TOKEN: "t" }, collectors, clock: () => NOW, log: quiet });
  assert.deepEqual(service.report("7").balances, []);
  await service.sync();
  assert.deepEqual(service.report("90").balances, [{ channel: "meta", kind: "balance", amount: 300, checked: NOW, error: null, daily: 100 }]);
  broken = true;
  await service.sync();
  const [{ amount, error }] = service.report("1").balances;
  assert.deepEqual([amount, error], [300, "fora do ar"]);
});
