import { Fragment, useState, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, LayoutList, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarRow, Empty, Panel, Segmented, Table } from "@/components/painel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getReport, refresh, type Ads, type Channel, type Creative, type Day, type Range, type Report, type Source, type SourceId, type Totals } from "./api";
import { cents, CHANNEL_COLORS, compact, day, fullDay, integer, money, OTHER_META, percent, period, ratio, roas, TRAFFIC_NAMES } from "./format";
import { Arrange } from "./Arrange";
import { useOrder, type Block } from "./order";
import Journey from "./Journey";
import InstagramPanel from "./Instagram";
import RivalsPanel from "./Rivals";

const RANGES: { value: Range; label: string }[] = [
  { value: "1", label: "Ontem" },
  { value: "7", label: "7 dias" },
  { value: "14", label: "14 dias" },
  { value: "30", label: "30 dias" },
  { value: "month", label: "Mês" },
  { value: "90", label: "90 dias" },
];
const SOURCE_NAMES: Record<SourceId, string> = { vtex: "VTEX", google: "Google Ads", meta: "Meta Ads", creatives: "Criativos do Meta", ga4: "Analytics", paths: "Caminho das compras", instagram: "Instagram" };
const CHANNELS: Channel[] = ["google", "meta"];
const FEW_CAMPAIGNS = 10;
const FEW_CREATIVES = 6;

/** Contas que cruzam fontes só saem quando todas têm o período completo. */
function summarize({ vtex, google, meta, ga4 }: Totals) {
  const cost = google && meta ? google.cost + meta.cost : null;
  return {
    revenue: vtex?.revenue ?? null,
    orders: vtex?.orders ?? null,
    ticket: ratio(vtex?.revenue, vtex?.orders),
    cost,
    roas: ratio(vtex?.revenue, cost),
    cpa: ratio(cost, vtex?.orders),
    sessions: ga4?.sessions ?? null,
    conversion: ratio(vtex?.orders, ga4?.sessions),
  };
}

type Tone = "up-good" | "up-bad" | "neutral";

const Change = ({ now, before, tone }: { now: number | null; before: number | null; tone: Tone }) => {
  const change = now === null ? null : ratio(now - (before ?? 0), before);
  if (change === null) return <span>Sem comparação</span>;
  const rounded = Math.round(change * 100);
  if (rounded === 0) return <span>Estável</span>;
  const good = tone === "neutral" ? null : rounded > 0 === (tone === "up-good");
  const Arrow = rounded > 0 ? ArrowUp : ArrowDown;
  return (
    <>
      <Arrow aria-hidden className={cn("h-3.5 w-3.5 shrink-0", good === true && "text-emerald-400", good === false && "text-red-400")} />
      <span>
        {integer(Math.abs(rounded))}% {rounded > 0 ? "acima" : "abaixo"}
      </span>
    </>
  );
};

const Stat = (props: { label: string; value: string; now: number | null; before: number | null; tone?: Tone; missing: SourceId[]; className?: string }) => (
  <div className={cn("min-w-0 rounded-xl border border-border/70 bg-card p-4 sm:p-5 lg:col-span-3", props.className)}>
    <p className="text-sm text-muted-foreground">{props.label}</p>
    <p className="mt-1 text-xl font-semibold sm:text-2xl">{props.value}</p>
    <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
      {props.missing.length ? (
        `Falta ${props.missing.map((id) => SOURCE_NAMES[id]).join(", ")}`
      ) : (
        <Change now={props.now} before={props.before} tone={props.tone ?? "up-good"} />
      )}
    </p>
  </div>
);

const Stats = ({ totals, before }: { totals: Totals; before: Totals }) => {
  const now = summarize(totals);
  const past = summarize(before);
  const missing = (...ids: SourceId[]) => ids.filter((id) => !totals[id]);
  const stat = (key: keyof typeof now) => ({ now: now[key], before: past[key] });
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-12">
      <Stat label="Pedidos aprovados" value={integer(now.orders)} {...stat("orders")} missing={missing("vtex")} />
      <Stat label="Investimento em anúncios" value={money(now.cost)} {...stat("cost")} tone="neutral" missing={missing("google", "meta")} />
      <Stat label="Receita ÷ investimento" value={roas(now.roas)} {...stat("roas")} missing={missing("vtex", "google", "meta")} />
      <Stat label="Ticket médio" value={cents(now.ticket)} {...stat("ticket")} missing={missing("vtex")} />
      <Stat className="lg:col-span-4" label="Investimento por pedido" value={cents(now.cpa)} {...stat("cpa")} tone="up-bad" missing={missing("vtex", "google", "meta")} />
      <Stat className="lg:col-span-4" label="Sessões no site" value={integer(now.sessions)} {...stat("sessions")} missing={missing("ga4")} />
      <Stat className="col-span-2 lg:col-span-4" label="Sessões que viram pedido" value={percent(now.conversion)} {...stat("conversion")} missing={missing("vtex", "ga4")} />
    </div>
  );
};

const AXIS_TICK = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };
const dateAxis = { dataKey: "date", tickFormatter: day, tickLine: false, axisLine: false, minTickGap: 24, tick: AXIS_TICK };
const valueAxis = { tickFormatter: compact, tickCount: 4, tickLine: false, axisLine: false, width: 56, tick: AXIS_TICK };
const REVENUE_LINES = [
  { key: "revenue", name: "Neste período", color: "hsl(var(--accent))" },
  { key: "revenueLastYear", name: "Um ano antes", color: "hsl(var(--muted-foreground))" },
] as const;

const Revenue = ({ report }: { report: Report }) => {
  const { series, current, previous, lastYear } = report;
  const now = report.totals.vtex?.revenue ?? null;
  const lines = REVENUE_LINES.filter((l) => series.some((d) => d[l.key] !== null));
  if (now === null && !lines.length) {
    return (
      <Panel title="Receita na loja">
        <Empty>Aparece aqui quando a VTEX estiver conectada.</Empty>
      </Panel>
    );
  }
  return (
    <Panel title="Receita na loja">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <p className="text-3xl font-semibold sm:text-4xl">{money(now)}</p>
          <p className="mt-2 flex flex-wrap items-center gap-1 text-sm">
            {lastYear.revenue === null ? (
              <span className="text-muted-foreground">
                {report.syncing ? "Buscando os pedidos do ano anterior." : "Faltam pedidos do ano anterior para comparar."}
              </span>
            ) : (
              <>
                <Change now={now} before={lastYear.revenue} tone="up-good" />
                <span className="text-muted-foreground">
                  em relação a {fullDay(lastYear.from)}
                  {lastYear.from !== lastYear.to && ` a ${fullDay(lastYear.to)}`} ({money(lastYear.revenue)})
                </span>
              </>
            )}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            <Change now={now} before={report.before.vtex?.revenue ?? null} tone="up-good" />
            <span>em relação a {period(previous)}</span>
          </p>
        </div>
        {series.length > 1 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center gap-2">
                <span aria-hidden className="h-0.5 w-4" style={{ background: l.color }} />
                {l.name}
              </li>
            ))}
          </ul>
        )}
      </div>
      {series.length > 1 && (
        <div
          className="mt-5 h-64 sm:h-80"
          role="img"
          aria-label={`Receita por dia, de ${period(current)}, comparada com as mesmas datas do ano anterior; os valores estão na tabela Dia a dia.`}
        >
          <ResponsiveContainer>
            <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
              <XAxis {...dateAxis} />
              <YAxis {...valueAxis} />
              <Tooltip
                cursor={{ stroke: "hsl(var(--muted-foreground) / 0.5)" }}
                content={({ active, payload }) => {
                  const d = payload?.[0]?.payload as Day | undefined;
                  if (!active || !d) return null;
                  return (
                    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm shadow-lg">
                      {lines.map((l) => (
                        <p key={l.key} className="flex items-center gap-2">
                          <span aria-hidden className="h-0.5 w-3" style={{ background: l.color }} />
                          <span className="font-semibold tabular-nums">{cents(d[l.key])}</span>
                          <span className="text-muted-foreground">{l.key === "revenue" ? fullDay(d.date) : "um ano antes"}</span>
                        </p>
                      ))}
                      {d.revenueLastYear !== null && (
                        <p className="mt-1 flex items-center gap-1 text-muted-foreground">
                          <Change now={d.revenue} before={d.revenueLastYear} tone="up-good" />
                        </p>
                      )}
                    </div>
                  );
                }}
              />
              {[...lines].reverse().map((l) => (
                <Line
                  key={l.key}
                  dataKey={l.key}
                  stroke={l.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  dot={false}
                  activeDot={{ r: 4, stroke: "hsl(var(--card))", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
};

type Series = { key: Channel; name: string; color: string };

const Daily = ({ days, series, label }: { days: Day[]; series: Series[]; label: string }) => (
  <>
    {series.length > 1 && (
      <ul className="mb-3 flex gap-4 text-sm text-muted-foreground">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
            {s.name}
          </li>
        ))}
      </ul>
    )}
    <div className="h-52" role="img" aria-label={`${label}; os valores estão na tabela Dia a dia.`}>
      <ResponsiveContainer>
        <BarChart data={days} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis {...dateAxis} />
          <YAxis {...valueAxis} />
          <Tooltip
            cursor={{ fill: "hsl(var(--foreground) / 0.05)" }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as Day | undefined;
              if (!active || !d) return null;
              return (
                <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm shadow-lg">
                  <p className="text-muted-foreground">{day(d.date)}</p>
                  {series.map((s) => (
                    <p key={s.key} className="flex items-center gap-2">
                      {series.length > 1 && <span aria-hidden className="h-0.5 w-3" style={{ background: s.color }} />}
                      <span className="font-semibold tabular-nums">{cents(d[s.key])}</span>
                      <span className="text-muted-foreground">{s.name}</span>
                    </p>
                  ))}
                </div>
              );
            }}
          />
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              stackId="total"
              fill={s.color}
              stroke="hsl(var(--card))"
              strokeWidth={series.length > 1 ? 1 : 0}
              maxBarSize={24}
              radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  </>
);

const ChannelName = ({ channel, children }: { channel: Channel; children: ReactNode }) => (
  <span className="flex min-w-[9rem] items-center gap-2">
    <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: CHANNEL_COLORS[channel] }} />
    <span className="break-words">{children}</span>
  </span>
);

const ADS_HEAD = ["Investimento", "Cliques", "Compras", "Receita atribuída", "ROAS", "Custo por compra"];
const adsCells = (a: Pick<Ads, "cost" | "clicks" | "conversions" | "value">) => [
  cents(a.cost),
  integer(a.clicks),
  integer(a.conversions),
  cents(a.value),
  roas(ratio(a.value, a.cost)),
  cents(ratio(a.cost, a.conversions)),
];

const Campaigns = ({ campaigns }: { campaigns: Report["campaigns"] }) => {
  const [channel, setChannel] = useState<Channel | "all">("all");
  const [showAll, setShowAll] = useState(false);
  const rows = campaigns.filter((c) => channel === "all" || c.channel === channel);
  return (
    <Panel title="Campanhas" hint="Da que mais investiu para a que menos investiu. Compras e receita são as que cada plataforma atribui a si.">
      <div className="mb-3 flex">
        <Segmented<Channel | "all">
          label="Plataforma"
          options={[{ value: "all", label: "Todas" }, ...CHANNELS.map((value) => ({ value, label: SOURCE_NAMES[value] }))]}
          value={channel}
          onChange={setChannel}
        />
      </div>
      {rows.length ? (
        <Table
          head={["Campanha", ...ADS_HEAD]}
          rows={(showAll ? rows : rows.slice(0, FEW_CAMPAIGNS)).map((c) => [
            <ChannelName channel={c.channel}>
              {c.name}
              <span className="sr-only"> ({SOURCE_NAMES[c.channel]})</span>
            </ChannelName>,
            ...adsCells(c),
          ])}
        />
      ) : (
        <Empty>Nenhuma campanha com dados neste período.</Empty>
      )}
      {rows.length > FEW_CAMPAIGNS && (
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Mostrar menos" : `Mostrar as ${rows.length} campanhas`}
        </Button>
      )}
    </Panel>
  );
};

// Abaixo disso, um ROAS alto ou baixo é sorte: R$ 3 gastos e uma venda de R$ 60 dariam 20x.
const GOOGLE_MIN_COST = 50;
const GOOGLE_TOP = 10;
type Campaign = Report["campaigns"][number];

const GoogleColumn = ({ title, hint, empty, rows, highlight }: {
  title: string;
  hint: string;
  empty: string;
  rows: Campaign[];
  highlight: (c: Campaign) => string;
}) => (
  <Panel title={rows.length ? `${title} (${rows.length})` : title} hint={hint}>
    {rows.length ? (
      <ol className="divide-y divide-border/70">
        {rows.map((c, i) => (
          <li key={c.id} className="flex gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
            <span className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="break-words">{c.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {cents(c.cost)} · {integer(c.conversions)} {Math.round(c.conversions) === 1 ? "compra" : "compras"} · {cents(c.value)}
              </p>
            </div>
            <span className="shrink-0 font-semibold tabular-nums">{highlight(c)}</span>
          </li>
        ))}
      </ol>
    ) : (
      <Empty>{empty}</Empty>
    )}
  </Panel>
);

/** Três listas sem repetição: quem vendeu até 1 vai para a terceira, e as outras duas comparam só quem vendeu mais. */
const GoogleRanking = ({ campaigns, range }: { campaigns: Campaign[]; range: string }) => {
  const google = campaigns.filter((c) => c.channel === "google" && c.cost >= GOOGLE_MIN_COST);
  const selling = google.filter((c) => c.conversions > 1).sort((a, b) => b.value / b.cost - a.value / a.cost);
  const low = google.filter((c) => c.conversions <= 1).sort((a, b) => b.cost - a.cost).slice(0, GOOGLE_TOP);
  const best = selling.slice(0, GOOGLE_TOP);
  // Uma campanha não aparece nas duas pontas quando há poucas.
  const worst = [...selling].reverse().filter((c) => !best.includes(c)).slice(0, GOOGLE_TOP);
  const rule = `${range}, campanhas com mais de ${money(GOOGLE_MIN_COST)} de investimento. Compras e receita atribuídas pelo próprio Google Ads.`;
  const roasOf = (c: Campaign) => roas(ratio(c.value, c.cost));
  return (
    <section aria-labelledby="google-ranking" className="space-y-3">
      <h2 id="google-ranking" className="flex items-center gap-2 font-semibold">
        <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: CHANNEL_COLORS.google }} />
        Google Ads: campanhas em destaque
      </h2>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <GoogleColumn title="Pior ROAS" hint={`${rule} Só as que tiveram mais de 1 compra, do menor ROAS para o maior.`} empty="Nenhuma campanha com mais de 1 compra fora das de maior ROAS." rows={worst} highlight={roasOf} />
        <GoogleColumn title="Melhor ROAS" hint={`${rule} Só as que tiveram mais de 1 compra, do maior ROAS para o menor.`} empty="Nenhuma campanha teve mais de 1 compra neste período." rows={best} highlight={roasOf} />
        <GoogleColumn
          title="Sem venda ou com venda baixa"
          hint={`${rule} Nenhuma ou 1 compra, do maior investimento para o menor.`}
          empty="Todas as campanhas com investimento relevante tiveram mais de 1 compra."
          rows={low}
          highlight={(c) => (c.conversions < 0.5 ? "0 compras" : roasOf(c))}
        />
      </div>
    </section>
  );
};

/** A imagem vem do Meta e o endereço dela vence: sem imagem, o resto do cartão continua útil. */
const CreativeImage = ({ src }: { src: string }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="px-3 text-center text-xs text-muted-foreground">Imagem indisponível</span>;
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-full w-full object-contain" />;
};

const CreativeCard = ({ ad, highlight, facts }: { ad: Creative; highlight: string; facts: [string, string][] }) => (
  <li className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border/70">
    <div className="flex aspect-square items-center justify-center bg-secondary/40">
      <CreativeImage key={ad.image} src={ad.image} />
    </div>
    <div className="flex flex-1 flex-col p-3 text-sm">
      <p className="font-semibold">{highlight}</p>
      <dl className="mt-1.5 space-y-0.5">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 break-words">{ad.name}</p>
      <p className="mt-0.5 break-words text-xs text-muted-foreground">{ad.campaign}</p>
      {ad.link && (
        <a
          href={ad.link}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-auto pt-2 text-accent underline-offset-4 hover:underline focus-visible:underline"
        >
          Ver anúncio<span className="sr-only"> {ad.name}</span>
        </a>
      )}
    </div>
  </li>
);

const CreativeColumn = ({ title, hint, empty, ads, children }: {
  title: string;
  hint: string;
  empty: string;
  ads: Creative[];
  children: (ad: Creative) => ReactNode;
}) => {
  const [showAll, setShowAll] = useState(false);
  return (
    <Panel title={ads.length ? `${title} (${ads.length})` : title} hint={hint}>
      {ads.length ? <ul className="grid grid-cols-2 gap-3">{(showAll ? ads : ads.slice(0, FEW_CREATIVES)).map(children)}</ul> : <Empty>{empty}</Empty>}
      {ads.length > FEW_CREATIVES && (
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Mostrar menos" : `Mostrar os ${ads.length} criativos`}
        </Button>
      )}
    </Panel>
  );
};

const Creatives = ({ from, to, noSales, topRoas }: NonNullable<Report["creatives"]>) => (
  <div className="grid items-start gap-4 lg:grid-cols-2">
    <CreativeColumn
      title="Criativos que gastam sem vender"
      hint={`Últimos 7 dias (${period({ from, to })}), seja qual for o período escolhido. Ativos no Meta, com mais de R$ 5 de gasto e nenhuma compra. Do maior gasto para o menor.`}
      empty="Nenhum criativo ativo gastou mais de R$ 5 sem vender nos últimos 7 dias."
      ads={noSales}
    >
      {(ad) => (
        <CreativeCard
          key={ad.id}
          ad={ad}
          highlight={`${cents(ad.cost)} sem vender`}
          facts={[
            ["Última venda", ad.lastSale ? `${day(ad.lastSale)}, ${cents(ad.lastSaleValue)}` : "Nenhuma em 90 dias"],
            // Quem começou no meio da semana ainda teve pouco tempo para vender.
            ...(ad.since > from ? [["Começou em", day(ad.since)] as [string, string]] : []),
          ]}
        />
      )}
    </CreativeColumn>
    <CreativeColumn
      title="Criativos com maior ROAS"
      hint={`Últimos 7 dias (${period({ from, to })}), seja qual for o período escolhido. Ativos no Meta, com 3 compras ou mais. Do maior ROAS para o menor.`}
      empty="Nenhum criativo ativo teve 3 compras ou mais nos últimos 7 dias."
      ads={topRoas}
    >
      {(ad) => (
        <CreativeCard
          key={ad.id}
          ad={ad}
          highlight={`ROAS ${roas(ratio(ad.value, ad.cost))}`}
          facts={[
            ["Investimento", cents(ad.cost)],
            ["Compras", integer(ad.conversions)],
            ["Receita", cents(ad.value)],
          ]}
        />
      )}
    </CreativeColumn>
  </div>
);

const Orders = ({ vtex, payments }: { vtex: NonNullable<Totals["vtex"]>; payments: Report["payments"] }) => (
  <div className="grid gap-4 lg:grid-cols-2">
    <Panel title="Situação dos pedidos" hint="Pedidos feitos no período, pela situação atual na VTEX. O valor inclui frete.">
      <Table
        head={["Situação", "Pedidos", "Valor"]}
        rows={[
          ["Aprovados", integer(vtex.orders), cents(vtex.revenue)],
          ["Aguardando pagamento ou confirmação", integer(vtex.pending), cents(vtex.pendingRevenue)],
          ["Cancelados", integer(vtex.canceled), cents(vtex.canceledRevenue)],
        ]}
      />
    </Panel>
    <Panel title="Formas de pagamento" hint="Parte da receita dos pedidos aprovados.">
      {payments.length ? (
        <ul className="space-y-3">
          {payments.slice(0, 6).map((p) => (
            <BarRow
              key={p.name}
              name={p.name}
              detail={money(p.revenue)}
              value={percent(ratio(p.revenue, vtex.revenue))}
              ratio={ratio(p.revenue, vtex.revenue) ?? 0}
            />
          ))}
        </ul>
      ) : (
        <Empty>Nenhum pedido aprovado neste período.</Empty>
      )}
    </Panel>
  </div>
);

/** Avisa só sobre o que muda a leitura dos números. */
const Problems = ({ sources, current, syncing }: { sources: Source[]; current: Report["current"]; syncing: boolean }) => {
  const problems = sources.flatMap((s) => {
    const name = SOURCE_NAMES[s.id];
    // Criativos e caminho usam o mesmo acesso do Meta Ads e do Analytics: um aviso basta.
    if (!s.configured) return s.id === "creatives" || s.id === "paths" ? [] : [`Falta conectar: ${name}.`];
    if (s.since && s.since <= current.from && s.through! >= current.to) return [];
    if (syncing) return [`Buscando os dados de ${name}. A primeira busca pode levar alguns minutos.`];
    const until = s.through ? `tem dados só até ${day(s.through)}` : "ainda não trouxe dados";
    return [`${name} ${until}.${s.error ? ` ${s.error}` : ""}`];
  });
  if (!problems.length) return null;
  return (
    <div role="status" className="mb-4 flex gap-3 rounded-xl border border-border/70 bg-card p-4 text-sm">
      <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
      <ul className="min-w-0 space-y-1 break-words">
        {problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
};

const Content = ({ report, arranging, onDone }: { report: Report; arranging: boolean; onDone: () => void }) => {
  const { totals, series } = report;
  const channels = CHANNELS.filter((c) => totals[c]);
  const has = (key: keyof Day) => series.some((d) => d[key] !== null);
  // Ordem padrão. Um bloco sem dados some, mas guarda o lugar na ordem da pessoa.
  const all: (Block & { node: ReactNode | false })[] = [
    { id: "receita", title: "Receita na loja", node: <Revenue report={report} /> },
    { id: "indicadores", title: "Indicadores", node: <Stats totals={totals} before={report.before} /> },
    { id: "caminho", title: "Quem traz e quem fecha a venda", node: report.paths && <Journey paths={report.paths} /> },
    {
      id: "investimento",
      title: "Investimento em anúncios por dia",
      node: series.length > 1 && (
          <Panel title="Investimento em anúncios por dia">
            {has("google") || has("meta") ? (
              <Daily
                days={series}
                label="Investimento por dia em cada plataforma"
                series={CHANNELS.filter(has).map((key) => ({ key, name: SOURCE_NAMES[key], color: CHANNEL_COLORS[key] }))}
              />
            ) : (
              <Empty>Aparece aqui quando o Google Ads ou o Meta Ads estiver conectado.</Empty>
            )}
          </Panel>
      ),
    },
    {
      id: "plataformas",
      title: "Plataformas de anúncio",
      node: channels.length > 0 && (
          <Panel
            title="Plataformas de anúncio"
            hint="Google e Meta podem contar a mesma venda. Por isso, a soma das duas não é a receita da loja."
          >
            <Table
              head={["Plataforma", ...ADS_HEAD]}
              rows={channels.map((c) => [<ChannelName channel={c}>{SOURCE_NAMES[c]}</ChannelName>, ...adsCells(totals[c]!)])}
            />
          </Panel>
      ),
    },
    {
      id: "google",
      title: "Google Ads: campanhas em destaque",
      node: totals.google && <GoogleRanking campaigns={report.campaigns} range={`Período escolhido (${period(report.current)})`} />,
    },
    { id: "criativos", title: "Criativos do Meta", node: report.creatives && <Creatives {...report.creatives} /> },
    { id: "concorrentes", title: "Anúncios dos concorrentes no Meta", node: report.rivals && <RivalsPanel rivals={report.rivals} /> },
    { id: "instagram", title: "Posts do Instagram (orgânico)", node: report.instagram && <InstagramPanel instagram={report.instagram} current={report.current} /> },
    { id: "pedidos", title: "Pedidos e formas de pagamento", node: totals.vtex && <Orders vtex={totals.vtex} payments={report.payments} /> },
    { id: "campanhas", title: "Campanhas", node: report.campaigns.length > 0 && <Campaigns campaigns={report.campaigns} /> },
    {
      id: "sessoes",
      title: "De onde vêm as sessões",
      node: report.traffic.length > 0 && (
          <Panel title="De onde vêm as sessões" hint="Compras e receita são as medidas pelo Analytics, não as da VTEX.">
            <Table
              head={["Canal", "Sessões", "Compras", "Taxa", "Receita"]}
              rows={report.traffic.map((t) => [
                TRAFFIC_NAMES[t.name] ?? t.name,
                integer(t.sessions),
                integer(t.purchases),
                percent(ratio(t.purchases, t.sessions)),
                cents(t.revenue),
              ])}
            />
            {report.traffic.some((t) => t.name === OTHER_META) && (
              <p className="mt-3 text-sm text-muted-foreground">
                “Meta Ads de outra conta” são anúncios que levam à loja, mas não estão na conta de anúncios conectada. O gasto deles não entra no
                investimento.
              </p>
            )}
          </Panel>
      ),
    },
    {
      id: "dia-a-dia",
      title: "Dia a dia",
      node: (
            <Panel title="Dia a dia">
              <div className="max-h-[28rem] overflow-y-auto">
                <Table
                  head={["Dia", "Receita", "Um ano antes", "Pedidos", "Google Ads", "Meta Ads", "Receita ÷ investimento", "Sessões"]}
                  rows={[...series].reverse().map((d) => [
                    day(d.date),
                    cents(d.revenue),
                    cents(d.revenueLastYear),
                    integer(d.orders),
                    cents(d.google),
                    cents(d.meta),
                    roas(d.google === null || d.meta === null ? null : ratio(d.revenue, d.google + d.meta)),
                    integer(d.sessions),
                  ])}
                />
              </div>
            </Panel>
      ),
    },
  ];
  const { order, save, custom } = useOrder(all.map((b) => b.id));
  const blocks = order.map((id) => all.find((b) => b.id === id)!).filter((b) => b.node);
  /** Troca entre os blocos visíveis, mantendo os escondidos no lugar. */
  const move = (from: number, to: number) => {
    const ids = blocks.map((b) => b.id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id);
    const slots = order.map((other) => ids.includes(other));
    let next = 0;
    save(order.map((other, k) => (slots[k] ? ids[next++] : other)));
  };
  if (arranging) return <Arrange blocks={blocks} onMove={move} onReset={() => save(null)} onDone={onDone} custom={custom} />;
  return (
    <div className="space-y-4">
      {blocks.map((b) => (
        <Fragment key={b.id}>{b.node}</Fragment>
      ))}
    </div>
  );
};

const Dashboard = ({ onLogout }: { onLogout: () => void }) => {
  const client = useQueryClient();
  const [range, setRange] = useState<Range>("7");
  const [arranging, setArranging] = useState(false);
  const { data, error, isPlaceholderData } = useQuery({
    queryKey: ["pittol", range],
    queryFn: () => getReport(range),
    placeholderData: keepPreviousData,
    // Durante a coleta, acompanha de perto; no resto do dia os dados não mudam.
    refetchInterval: (query) => (query.state.data?.syncing ? 5_000 : 600_000),
    retry: 1,
  });
  const update = useMutation({
    mutationFn: refresh,
    onSuccess: () => client.invalidateQueries({ queryKey: ["pittol"] }),
  });
  const busy = update.isPending || Boolean(data?.syncing);
  const lastOk = Math.max(0, ...(data?.sources.map((s) => s.lastOk ?? 0) ?? []));
  const problem = update.error ?? error;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Resultados da Pittol</h1>
          {data && (
            <p className="mt-1 text-sm text-muted-foreground">
              {period(data.current)}. Os indicadores comparam com {period(data.previous)}.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" aria-pressed={arranging} onClick={() => setArranging(!arranging)}>
            <LayoutList aria-hidden className="mr-2 h-4 w-4" />
            Organizar painéis
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => update.mutate()}>
            <RefreshCw aria-hidden className={cn("mr-2 h-4 w-4", busy && "motion-safe:animate-spin")} />
            {busy ? "Atualizando…" : "Atualizar"}
          </Button>
          <Button variant="ghost" size="sm" onClick={onLogout}>
            Sair
          </Button>
        </div>
      </header>

      <div className="my-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented<Range> label="Período" options={RANGES} value={range} onChange={setRange} />
        {lastOk > 0 && (
          <p className="text-sm text-muted-foreground">
            Atualizado em{" "}
            {new Date(lastOk).toLocaleString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "America/Sao_Paulo",
            })}
          </p>
        )}
      </div>

      {problem && (
        <p role="alert" className="mb-4 text-sm text-red-400">
          {problem.message}
        </p>
      )}
      {data ? (
        <div className={cn("transition-opacity", isPlaceholderData && "opacity-50")}>
          <Problems sources={data.sources} current={data.current} syncing={data.syncing} />
          <Content report={data} arranging={arranging} onDone={() => setArranging(false)} />
        </div>
      ) : (
        !error && <p className="text-sm text-muted-foreground">Carregando…</p>
      )}
    </div>
  );
};

export default Dashboard;
