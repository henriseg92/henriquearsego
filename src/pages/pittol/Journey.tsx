import { useMemo, useState } from "react";
import { Empty, Panel, Segmented, Table } from "@/components/painel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Origin, Report } from "./api";
import { cents, CHANNEL_COLORS, integer, OTHER_META, TRAFFIC_NAMES } from "./format";

type Paths = NonNullable<Report["paths"]>;
type Side = "first" | "last";
type Level = "channel" | "campaign";
type Place = { key: string; label: string; name: string; color: string };
type Node = Place & { purchases: number; newUsers: number; top: number; height: number; bar: number };
type Link = { first: string; last: string; purchases: number };

const LEVELS: { value: Level; label: string }[] = [
  { value: "channel", label: "Canais" },
  { value: "campaign", label: "Campanhas" },
];
// Quantos aparecem separados; o resto vira "Outras".
const FEW_PLACES: Record<Level, number> = { channel: 7, campaign: 10 };
const MANY_PLACES = 25;
// O Google tem bem mais compras: sem isto, as campanhas do Meta só apareceriam somadas.
const MIN_META = 4;
// No celular, o nome da campanha ocupa até três linhas.
const NODE_MIN: Record<Level, number> = { channel: 56, campaign: 86 };
const NODE_GAP = 6;
const FLOW_HEIGHT = 260;
const FEW_CAMPAIGNS = 8;
const GOOGLE_ADS = new Set(["Paid Search", "Cross-network", "Paid Shopping", "Paid Video", "Display"]);
const META_ADS = new Set(["meta", OTHER_META]);
const NEUTRAL = "#8b93a7";
// Nomes curtos: no celular, cada lado do mapa tem pouco mais de 100 px.
const SHORT_NAMES: Record<string, string> = { [OTHER_META]: "Meta, outra conta", "Cross-network": "Performance Max" };

const color = (channel: string) => (GOOGLE_ADS.has(channel) ? CHANNEL_COLORS.google : META_ADS.has(channel) ? CHANNEL_COLORS.meta : NEUTRAL);
const plural = (n: number, one: string, many: string) => `${integer(n)} ${n === 1 ? one : many}`;
const bought = (n: number) => plural(n, "compra", "compras");

function placeOf({ channel, name }: Origin, level: Level): Place {
  const channelName = SHORT_NAMES[channel] ?? TRAFFIC_NAMES[channel] ?? channel;
  if (level === "campaign" && name) {
    // O prefixo é igual em quase todas e ocupa o lugar do que as diferencia.
    return { key: `${channel}|${name}`, label: name.replace(/^\[HA\]\s*/, ""), name, color: color(channel) };
  }
  const unnamed = level === "campaign" && (GOOGLE_ADS.has(channel) || channel === "meta");
  const label = unnamed ? `${channelName} sem nome` : channelName;
  return { key: channel, label, name: label, color: color(channel) };
}

/** Para onde vai quem não aparece separado. Nas campanhas, cada plataforma tem o seu resto. */
function restOf({ channel }: Origin, level: Level): Place {
  const rest = (key: string, label: string) => ({ key: `rest-${key}`, label, name: label, color: color(channel) });
  if (level === "campaign" && GOOGLE_ADS.has(channel)) return rest("google", "Outras do Google Ads");
  if (level === "campaign" && META_ADS.has(channel)) return rest("meta", "Outras do Meta Ads");
  return { ...rest("others", "Outros canais"), color: NEUTRAL };
}

function layout({ origins, flows }: Paths, level: Level, limit: number) {
  const places = origins.map((o) => placeOf(o, level));
  const weight = new Map<string, number>();
  let total = 0;
  let changed = 0;
  for (const [first, last, purchases] of flows) {
    total += purchases;
    if (places[first].key !== places[last].key) changed += purchases;
    for (const i of [first, last]) weight.set(places[i].key, (weight.get(places[i].key) ?? 0) + purchases);
  }
  const ranked = [...weight].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  // A outra conta do Meta traz gente mesmo quase sem vender, e isso precisa aparecer.
  const metaCampaigns = new Set(origins.flatMap((o, i) => (o.channel === "meta" && o.name ? [places[i].key] : [])));
  const topMeta = level === "campaign" ? ranked.filter((key) => metaCampaigns.has(key)).slice(0, MIN_META) : [];
  const kept = new Set([...ranked.slice(0, limit), ...topMeta, OTHER_META]);
  const shown = origins.map((o, i) => (kept.has(places[i].key) ? places[i] : restOf(o, level)));
  const byKey = new Map(shown.map((p) => [p.key, p]));
  const order = [...kept, "rest-google", "rest-meta", "rest-others"].filter((key) => byKey.has(key));

  const links = new Map<string, Link>();
  for (const [from, to, purchases] of flows) {
    const [first, last] = [shown[from].key, shown[to].key];
    const key = JSON.stringify([first, last]);
    const link = links.get(key) ?? { first, last, purchases: 0 };
    link.purchases += purchases;
    links.set(key, link);
  }
  const arrivals = new Map<string, number>();
  origins.forEach((o, i) => arrivals.set(shown[i].key, (arrivals.get(shown[i].key) ?? 0) + o.newUsers));

  const scale = total ? FLOW_HEIGHT / total : 0;
  const stack = (side: Side) => {
    let top = 0;
    return order.flatMap((key): Node[] => {
      const purchases = [...links.values()].reduce((sum, l) => sum + (l[side] === key ? l.purchases : 0), 0);
      const newUsers = side === "first" ? (arrivals.get(key) ?? 0) : 0;
      if (!purchases && !newUsers) return [];
      const bar = purchases * scale;
      const node = { ...byKey.get(key)!, purchases, newUsers, top, bar, height: Math.max(NODE_MIN[level], bar) };
      top += node.height + NODE_GAP;
      return [node];
    });
  };
  const first = stack("first");
  const last = stack("last");

  // As faixas saem e chegam empilhadas na mesma ordem dos nomes, para cruzarem o mínimo possível.
  const start = new Map(first.map((n) => [n.key, n.top + (n.height - n.bar) / 2]));
  const end = new Map(last.map((n) => [n.key, n.top + (n.height - n.bar) / 2]));
  const ribbons = [...links.values()]
    .sort((a, b) => order.indexOf(a.first) - order.indexOf(b.first) || order.indexOf(a.last) - order.indexOf(b.last))
    .map((l) => {
      const size = l.purchases * scale;
      const y1 = start.get(l.first)!;
      const y2 = end.get(l.last)!;
      start.set(l.first, y1 + size);
      end.set(l.last, y2 + size);
      const path = `M0,${y1} C50,${y1} 50,${y2} 100,${y2} L100,${y2 + size} C50,${y2 + size} 50,${y1 + size} 0,${y1 + size} Z`;
      return { ...l, path, color: byKey.get(l.first)!.color };
    });
  const height = Math.max(...[first, last].map((nodes) => nodes.reduce((h, n) => Math.max(h, n.top + n.height), 0)));
  return { first, last, ribbons, height, total, changed, byKey, places: ranked.length };
}

type Active = { side: Side; key: string } | null;

function describe(active: NonNullable<Active>, ribbons: Link[], byKey: Map<string, Place>) {
  const other = active.side === "first" ? "last" : "first";
  const own = ribbons.filter((r) => r[active.side] === active.key).sort((a, b) => b.purchases - a.purchases);
  const total = own.reduce((sum, r) => sum + r.purchases, 0);
  const name = byKey.get(active.key)!.name;
  if (!total) return `${name}: trouxe gente nova, mas nenhuma compra no período veio de clientes que chegaram por aqui.`;
  const list = own.slice(0, 4).map((r) => `${r[other] === active.key ? "aqui mesmo" : byKey.get(r[other])!.name} (${integer(r.purchases)})`).join("; ");
  const rest = own.slice(4).reduce((sum, r) => sum + r.purchases, 0);
  const tail = rest ? `; outros (${integer(rest)})` : "";
  return active.side === "first"
    ? `${name} trouxe clientes que fizeram ${bought(total)}. Elas fecharam por: ${list}${tail}.`
    : `${name} fechou ${bought(total)}. Esses clientes chegaram por: ${list}${tail}.`;
}

const JourneyMap = ({ paths }: { paths: Paths }) => {
  const [level, setLevel] = useState<Level>("campaign");
  const [showMany, setShowMany] = useState(false);
  const [active, setActive] = useState<Active>(null);
  const few = FEW_PLACES[level];
  const { first, last, ribbons, height, total, changed, byKey, places } = useMemo(
    () => layout(paths, level, level === "campaign" && showMany ? MANY_PLACES : FEW_PLACES[level]),
    [paths, level, showMany],
  );
  // Ao trocar o período, o item destacado pode ter saído do mapa.
  const focus = active && byKey.has(active.key) ? active : null;
  const lit = (r: Link) => !focus || r[focus.side] === focus.key;

  const column = (side: Side, nodes: Node[]) => (
    <ul className="relative min-w-0" style={{ height }}>
      {nodes.map((n) => {
        const on = !focus || (focus.side === side ? focus.key === n.key : ribbons.some((r) => lit(r) && r[side] === n.key));
        const choose = () => setActive({ side, key: n.key });
        return (
          <li key={n.key} className="absolute inset-x-0" style={{ top: n.top, height: n.height }}>
            <button
              type="button"
              title={n.name}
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
              <span className={cn("max-w-full break-words font-medium", level === "campaign" ? "line-clamp-3 sm:line-clamp-2" : "truncate")}>{n.label}</span>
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
                style={{ background: n.color, height: Math.max(2, n.bar), top: (n.height - n.bar) / 2 }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <div className="mb-4 flex">
        <Segmented<Level>
          label="Nível do mapa"
          options={LEVELS}
          value={level}
          onChange={(value) => {
            setLevel(value);
            setActive(null);
          }}
        />
      </div>
      <p className="text-sm">
        <span className="text-2xl font-semibold">{integer((100 * changed) / total)}%</span>{" "}
        <span className="text-muted-foreground">das {bought(total)} fecharam em {level === "campaign" ? "uma campanha ou canal diferente de quem" : "um canal diferente do que"} trouxe o cliente.</span>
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
            <path key={`${r.first}|${r.last}`} d={r.path} fill={r.color} className="transition-opacity" opacity={lit(r) ? (focus ? 0.65 : 0.4) : 0.06} />
          ))}
        </svg>
        {column("last", last)}
      </div>
      <p aria-live="polite" className="sticky bottom-0 mt-2 min-h-[4.75rem] bg-card py-2 text-sm text-muted-foreground sm:min-h-[3.5rem]">
        {focus ? describe(focus, ribbons, byKey) : "Passe o mouse ou toque em um nome para ver o caminho dele."}
      </p>
      {level === "campaign" && places > few && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowMany(!showMany)}>
          {showMany ? "Mostrar menos campanhas" : "Mostrar mais campanhas"}
        </Button>
      )}
    </>
  );
};

const SORTS = [
  { value: "newUsers", label: "Quem traz" },
  { value: "closed", label: "Quem fecha" },
] as const;

const PathCampaigns = ({ origins }: { origins: Origin[] }) => {
  const [sort, setSort] = useState<"newUsers" | "closed">("newUsers");
  const [showAll, setShowAll] = useState(false);
  // Sem nome não é uma campanha. As de outra conta do Meta ficam juntas em uma linha.
  const rows = origins.filter((c) => (c.name || c.channel === OTHER_META) && c[sort] > 0).sort((a, b) => b[sort] - a[sort]);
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
      hint="À esquerda, de onde o cliente veio na primeira visita. À direita, de onde veio na visita em que comprou. As visitas do meio não aparecem. Compras medidas pelo Analytics, não pela VTEX."
    >
      {paths.flows.length ? <JourneyMap paths={paths} /> : <Empty>Nenhuma compra medida pelo Analytics neste período.</Empty>}
    </Panel>
    <PathCampaigns origins={paths.origins} />
  </>
);

export default Journey;
