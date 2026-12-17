import { useState } from "react";
import { Empty, Panel, Segmented, Table } from "@/components/painel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Report } from "./api";
import { cents, CHANNEL_COLORS, integer, OTHER_META, TRAFFIC_NAMES } from "./format";

type Paths = NonNullable<Report["paths"]>;
type Side = "first" | "last";
type Node = { channel: string; purchases: number; newUsers: number; top: number; height: number; bar: number };

const OTHERS = "others";
const MAX_CHANNELS = 7;
const NODE_MIN = 56;
const NODE_GAP = 6;
const FLOW_HEIGHT = 260;
const FEW_CAMPAIGNS = 8;
const GOOGLE_ADS = new Set(["Paid Search", "Cross-network", "Paid Shopping", "Paid Video", "Display"]);
const NEUTRAL = "#8b93a7";
// Nomes curtos: no celular, cada lado do mapa tem pouco mais de 100 px.
const SHORT_NAMES: Record<string, string> = { [OTHER_META]: "Meta, outra conta", "Cross-network": "Performance Max", [OTHERS]: "Outros" };

const color = (channel: string) =>
  GOOGLE_ADS.has(channel) ? CHANNEL_COLORS.google : channel === "meta" || channel === OTHER_META ? CHANNEL_COLORS.meta : NEUTRAL;
const nameOf = (channel: string) => SHORT_NAMES[channel] ?? TRAFFIC_NAMES[channel] ?? channel;
const plural = (n: number, one: string, many: string) => `${integer(n)} ${n === 1 ? one : many}`;
const bought = (n: number) => plural(n, "compra", "compras");

/** Mantém os canais que mais participam das compras e junta o resto em "Outros". */
function layout({ flows, arrivals }: Paths) {
  const weight = new Map<string, number>();
  for (const f of flows) {
    weight.set(f.first, (weight.get(f.first) ?? 0) + f.purchases);
    weight.set(f.last, (weight.get(f.last) ?? 0) + f.purchases);
  }
  const ranked = [...weight].sort((a, b) => b[1] - a[1]).map(([channel]) => channel);
  const kept = ranked.slice(0, MAX_CHANNELS);
  // A outra conta do Meta traz gente mesmo sem vender, e isso precisa aparecer.
  if (!kept.includes(OTHER_META) && arrivals.some((a) => a.channel === OTHER_META)) kept.push(OTHER_META);
  const group = (channel: string) => (kept.includes(channel) ? channel : OTHERS);

  const links = new Map<string, { first: string; last: string; purchases: number }>();
  for (const f of flows) {
    const [first, last] = [group(f.first), group(f.last)];
    const link = links.get(`${first}|${last}`) ?? { first, last, purchases: 0 };
    link.purchases += f.purchases;
    links.set(`${first}|${last}`, link);
  }
  const order = [...kept, OTHERS];
  const total = flows.reduce((sum, f) => sum + f.purchases, 0);
  const scale = total ? FLOW_HEIGHT / total : 0;
  const stack = (side: Side) => {
    let top = 0;
    return order.flatMap((channel): Node[] => {
      const purchases = [...links.values()].reduce((sum, l) => sum + (l[side] === channel ? l.purchases : 0), 0);
      const newUsers = side === "first" ? arrivals.reduce((sum, a) => sum + (group(a.channel) === channel ? a.newUsers : 0), 0) : 0;
      if (!purchases && !newUsers) return [];
      const bar = purchases * scale;
      const node = { channel, purchases, newUsers, top, bar, height: Math.max(NODE_MIN, bar) };
      top += node.height + NODE_GAP;
      return [node];
    });
  };
  const first = stack("first");
  const last = stack("last");

  // As faixas saem e chegam empilhadas na mesma ordem dos canais, para cruzarem o mínimo possível.
  const start = new Map(first.map((n) => [n.channel, n.top + (n.height - n.bar) / 2]));
  const end = new Map(last.map((n) => [n.channel, n.top + (n.height - n.bar) / 2]));
  const ribbons = [...links.values()]
    .sort((a, b) => order.indexOf(a.first) - order.indexOf(b.first) || order.indexOf(a.last) - order.indexOf(b.last))
    .map((l) => {
      const size = l.purchases * scale;
      const y1 = start.get(l.first)!;
      const y2 = end.get(l.last)!;
      start.set(l.first, y1 + size);
      end.set(l.last, y2 + size);
      return { ...l, path: `M0,${y1} C50,${y1} 50,${y2} 100,${y2} L100,${y2 + size} C50,${y2 + size} 50,${y1 + size} 0,${y1 + size} Z` };
    });
  const height = Math.max(...[first, last].map((nodes) => nodes.reduce((h, n) => Math.max(h, n.top + n.height), 0)));
  const same = flows.reduce((sum, f) => sum + (f.first === f.last ? f.purchases : 0), 0);
  return { first, last, ribbons, height, total, changed: total - same };
}

type Active = { side: Side; channel: string } | null;

function describe(active: NonNullable<Active>, ribbons: { first: string; last: string; purchases: number }[]) {
  const other = active.side === "first" ? "last" : "first";
  const own = ribbons.filter((r) => r[active.side] === active.channel).sort((a, b) => b.purchases - a.purchases);
  const total = own.reduce((sum, r) => sum + r.purchases, 0);
  const name = nameOf(active.channel);
  if (!total) return `${name}: trouxe gente nova, mas nenhuma compra no período veio de clientes que chegaram por aqui.`;
  const list = own.slice(0, 4).map((r) => `${nameOf(r[other])} (${integer(r.purchases)})`).join(", ");
  const rest = own.slice(4).reduce((sum, r) => sum + r.purchases, 0);
  const tail = rest ? ` e outros canais (${integer(rest)})` : "";
  return active.side === "first"
    ? `${name} trouxe clientes que fizeram ${bought(total)}. Elas fecharam por: ${list}${tail}.`
    : `${name} fechou ${bought(total)}. Esses clientes chegaram por: ${list}${tail}.`;
}

const JourneyMap = ({ paths }: { paths: Paths }) => {
  const [active, setActive] = useState<Active>(null);
  const { first, last, ribbons, height, total, changed } = layout(paths);
  const lit = (r: { first: string; last: string }) => !active || r[active.side] === active.channel;

  const column = (side: Side, nodes: Node[]) => (
    <ul className="relative min-w-0" style={{ height }}>
      {nodes.map((n) => {
        const on = !active || (active.side === side ? active.channel === n.channel : ribbons.some((r) => lit(r) && r[side] === n.channel));
        const choose = () => setActive({ side, channel: n.channel });
        return (
          <li key={n.channel} className="absolute inset-x-0" style={{ top: n.top, height: n.height }}>
            <button
              type="button"
              onMouseEnter={choose}
              onMouseLeave={() => setActive(null)}
              onFocus={choose}
              onBlur={() => setActive(null)}
              onClick={choose}
              className={cn(
                "flex h-full w-full flex-col justify-center rounded-md bg-secondary/40 px-1.5 text-left text-xs leading-4 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-sm sm:leading-5",
                !on && "opacity-40",
              )}
            >
              <span className="max-w-full truncate font-medium">{nameOf(n.channel)}</span>
              <span className="text-muted-foreground sm:text-xs">
                {side === "first" && (
                  <>
                    <span className="whitespace-nowrap">{plural(n.newUsers, "novo", "novos")}</span>
                    <span aria-hidden className="hidden sm:inline"> · </span>
                    <span className="sr-only">, </span>
                    <br className="sm:hidden" />
                  </>
                )}
                <span className="whitespace-nowrap">{bought(n.purchases)}</span>
              </span>
            </button>
            {n.bar > 0 && (
              <span
                aria-hidden
                className={cn("absolute w-1", side === "first" ? "right-0" : "left-0")}
                style={{ background: color(n.channel), height: Math.max(2, n.bar), top: (n.height - n.bar) / 2 }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <p className="text-sm">
        <span className="text-2xl font-semibold">{integer((100 * changed) / total)}%</span>{" "}
        <span className="text-muted-foreground">das {bought(total)} fecharam em um canal diferente do que trouxe o cliente.</span>
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {[["Google Ads", CHANNEL_COLORS.google], ["Meta Ads", CHANNEL_COLORS.meta], ["Outros canais", NEUTRAL]].map(([label, background]) => (
          <li key={label} className="flex items-center gap-2">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background }} />
            {label}
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-[minmax(0,11fr)_minmax(0,4fr)_minmax(0,11fr)] sm:grid-cols-[minmax(0,4fr)_minmax(0,6fr)_minmax(0,4fr)]">
        <h3 className="pb-2 text-sm text-muted-foreground">Quem trouxe</h3>
        <span />
        <h3 className="pb-2 text-sm text-muted-foreground">Quem fechou</h3>
        {column("first", first)}
        <svg aria-hidden viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
          {ribbons.map((r) => (
            <path key={`${r.first}|${r.last}`} d={r.path} fill={color(r.first)} className="transition-opacity" opacity={lit(r) ? (active ? 0.65 : 0.4) : 0.06} />
          ))}
        </svg>
        {column("last", last)}
      </div>
      <p aria-live="polite" className="mt-4 min-h-[3.75rem] text-sm text-muted-foreground sm:min-h-[2.5rem]">
        {active ? describe(active, ribbons) : "Passe o mouse ou toque em um canal para ver o caminho dele."}
      </p>
    </>
  );
};

const SORTS = [
  { value: "newUsers", label: "Quem traz" },
  { value: "closed", label: "Quem fecha" },
] as const;

const PathCampaigns = ({ campaigns }: { campaigns: Paths["campaigns"] }) => {
  const [sort, setSort] = useState<"newUsers" | "closed">("newUsers");
  const [showAll, setShowAll] = useState(false);
  const rows = campaigns.filter((c) => c[sort] > 0).sort((a, b) => b[sort] - a[sort]);
  return (
    <Panel
      title="Campanhas: quem traz e quem fecha"
      hint="“Trouxe” conta as compras de clientes que chegaram ao site pela campanha, mesmo fechando por outra. “Fechou” conta as compras feitas na própria visita dela."
    >
      <div className="mb-3 flex">
        <Segmented<"newUsers" | "closed"> label="Ordenar por" options={[...SORTS]} value={sort} onChange={setSort} />
      </div>
      {rows.length ? (
        <Table
          head={["Campanha", "Usuários novos", "Compras que trouxe", "Compras que fechou", "Receita que fechou"]}
          rows={(showAll ? rows : rows.slice(0, FEW_CAMPAIGNS)).map((c) => [
            <span className="flex min-w-[9rem] items-center gap-2">
              <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color(c.channel) }} />
              <span className="break-words">
                {c.name || TRAFFIC_NAMES[c.channel]}
                {c.name && <span className="block text-xs text-muted-foreground">{TRAFFIC_NAMES[c.channel] ?? c.channel}</span>}
              </span>
            </span>,
            integer(c.newUsers),
            integer(c.brought),
            integer(c.closed),
            cents(c.closedRevenue),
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

const Journey = ({ paths }: { paths: Paths }) => (
  <>
    <Panel
      title="Quem traz e quem fecha a venda"
      hint="À esquerda, o canal da primeira visita do cliente. À direita, o da visita em que ele comprou. As visitas do meio não aparecem. Compras medidas pelo Analytics, não pela VTEX."
    >
      {paths.flows.length ? <JourneyMap paths={paths} /> : <Empty>Nenhuma compra medida pelo Analytics neste período.</Empty>}
    </Panel>
    <PathCampaigns campaigns={paths.campaigns} />
  </>
);

export default Journey;
