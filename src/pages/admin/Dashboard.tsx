import { useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isIgnoringMyVisits, SECTIONS, setIgnoreMyVisits } from "@/lib/analytics";
import { posts } from "@/lib/blog";
import { cn } from "@/lib/utils";
import { getStats, type ClickKind, type Days, type Device, type Stats } from "./api";

const PERIODS: { value: Days; label: string }[] = [
  { value: 1, label: "Hoje" },
  { value: 7, label: "7 dias" },
  { value: 30, label: "30 dias" },
  { value: 90, label: "90 dias" },
];
const DEVICES: { value: Device; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "mobile", label: "Celular" },
  { value: "tablet", label: "Tablet" },
  { value: "desktop", label: "Computador" },
];
const DEVICE_NAMES = Object.fromEntries(DEVICES.map((d) => [d.value, d.label]));
const KIND_NAMES: Record<ClickKind, string> = {
  whatsapp: "WhatsApp",
  phone: "Telefone",
  link: "Link",
  button: "Botão",
  other: "Não é link",
};
const PLACES: Record<string, string> = {
  ...SECTIONS,
  "": "Conteúdo",
  cabecalho: "Cabeçalho",
  rodape: "Rodapé",
  "botao-flutuante": "Botão flutuante",
};

const PAGE_NAMES: Record<string, string> = {
  "/": "Página inicial",
  "/blog": "Blog",
  "/politica-de-privacidade": "Política de Privacidade",
  ...Object.fromEntries(posts.map((p) => [`/blog/${p.slug}`, p.title])),
};
const pageName = (path: string) => PAGE_NAMES[path] ?? path;

const TIME_ZONE = "America/Sao_Paulo";
const number = (n: number) => n.toLocaleString("pt-BR");
const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");
const duration = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${String(s % 60).padStart(2, "0")}s`;
};
const dayLabel = (key: string) => (key.length === 2 ? `${key}h` : `${key.slice(8)}/${key.slice(5, 7)}`);
const dateTime = (t: number) =>
  new Date(t).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });

const Panel = ({ title, hint, children, className }: { title: string; hint?: string; children: ReactNode; className?: string }) => (
  <section className={cn("min-w-0 rounded-xl border border-border/70 bg-card p-5", className)}>
    <h2 className="text-base font-semibold">{title}</h2>
    {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
    <div className="mt-4">{children}</div>
  </section>
);

const Empty = ({ children = "Nada registrado neste período." }: { children?: ReactNode }) => (
  <p className="py-6 text-sm text-muted-foreground">{children}</p>
);

function Segmented<T extends string | number>(props: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={props.label} className="flex rounded-lg border border-border/70 bg-card p-1">
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === props.value}
          onClick={() => props.onChange(o.value)}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            o.value === props.value && "bg-secondary font-medium text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Stat = (props: { label: string; value: string; detail?: string; now: number; before: number; hasBefore: boolean }) => {
  const change = props.before ? Math.round(((props.now - props.before) / props.before) * 100) : null;
  const Arrow = change !== null && change < 0 ? ArrowDown : ArrowUp;
  return (
    <div className="min-w-0 rounded-xl border border-border/70 bg-card p-5">
      <p className="text-sm text-muted-foreground">{props.label}</p>
      <p className="mt-1 text-2xl font-semibold sm:text-3xl">{props.value}</p>
      {props.detail && <p className="mt-1 text-sm text-muted-foreground">{props.detail}</p>}
      <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
        {!props.hasBefore || change === null ? (
          "Sem período anterior para comparar"
        ) : change === 0 ? (
          "Igual ao período anterior"
        ) : (
          <>
            <Arrow aria-hidden className={cn("h-3.5 w-3.5", change > 0 ? "text-emerald-400" : "text-red-400")} />
            {Math.abs(change)}% {change > 0 ? "acima" : "abaixo"} do período anterior
          </>
        )}
      </p>
    </div>
  );
};

/** Barra horizontal com nome e valor sempre visíveis. */
const BarRow = ({ name, value, ratio, detail }: { name: string; value: string; ratio: number; detail?: string }) => (
  <li className="text-sm">
    <div className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 truncate">{name}</span>
      <span className="shrink-0 tabular-nums">
        {detail && <span className="mr-3 text-muted-foreground">{detail}</span>}
        <span className="font-medium">{value}</span>
      </span>
    </div>
    <div className="mt-1.5 h-2 rounded-r bg-accent/15">
      <div className="h-full rounded-r bg-accent" style={{ width: `${Math.min(1, ratio) * 100}%` }} />
    </div>
  </li>
);

const Visits = ({ series }: { series: Stats["series"] }) => (
  <>
    <div className="h-56" role="img" aria-label="Gráfico de visitas ao longo do período; os valores estão na tabela abaixo.">
      <ResponsiveContainer>
        <BarChart data={series} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis
            dataKey="key"
            tickFormatter={dayLabel}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
            tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            width={36}
            tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
          />
          <Tooltip
            cursor={{ fill: "hsl(var(--foreground) / 0.05)" }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm shadow-lg">
                  <p className="font-semibold">{number(payload[0].payload.visits)} visitas</p>
                  <p className="text-muted-foreground">{dayLabel(payload[0].payload.key)}</p>
                </div>
              ) : null
            }
          />
          <Bar dataKey="visits" fill="hsl(var(--accent))" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Ver em tabela</summary>
      <div className="mt-2 max-h-56 overflow-y-auto">
        <Table head={["Quando", "Visitas"]} rows={series.map((p) => [dayLabel(p.key), number(p.visits)])} />
      </div>
    </details>
  </>
);

/** Primeira coluna é texto; as demais, números alinhados à direita. */
const Table = ({ head, rows, textColumns = 1 }: { head: string[]; rows: ReactNode[][]; textColumns?: number }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border text-muted-foreground">
          {head.map((h, i) => (
            <th key={h} scope="col" className={cn("whitespace-nowrap py-2 pr-4 font-normal last:pr-0", i < textColumns ? "text-left" : "text-right")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, r) => (
          <tr key={r} className="border-b border-border/50 last:border-0">
            {row.map((cell, i) => (
              <td key={i} className={cn("py-2.5 pr-4 last:pr-0", i < textColumns ? "text-left" : "whitespace-nowrap text-right tabular-nums")}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const ClickTable = ({ clicks, showKind }: { clicks: Stats["clicks"]; showKind?: boolean }) => (
  <Table
    head={["Onde clicaram", "Parte da página", ...(showKind ? ["Tipo"] : []), "Cliques", "Visitas"]}
    textColumns={showKind ? 3 : 2}
    rows={clicks.map((c) => [
      <span className="line-clamp-2 min-w-[9rem] break-words">{c.label}</span>,
      <span className="text-muted-foreground">{PLACES[c.section] ?? "–"}</span>,
      ...(showKind ? [<span className="text-muted-foreground">{KIND_NAMES[c.kind]}</span>] : []),
      number(c.clicks),
      number(c.visits),
    ])}
  />
);

const Report = ({ stats, page }: { stats: Stats; page: string }) => {
  const { totals, previous } = stats;
  const hasBefore = previous.visits > 0;
  const actions = stats.clicks.filter((c) => c.kind !== "other");
  const dead = stats.clicks.filter((c) => c.kind === "other");
  const sections = new Map(stats.sections.map((s) => [s.name, s]));
  const homeVisits = stats.pages.find((p) => p.path === "/")?.visits ?? 0;
  const showSections = page === "all" || page === "/";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Visitas" value={number(totals.visits)} now={totals.visits} before={previous.visits} hasBefore={hasBefore} />
        <Stat
          label="Clicaram para falar com você"
          value={number(totals.contacts)}
          detail={totals.visits ? `${share(totals.contacts, totals.visits)} das visitas` : undefined}
          now={totals.contacts}
          before={previous.contacts}
          hasBefore={hasBefore}
        />
        <Stat label="Scroll médio" value={`${Math.round(totals.scroll)}%`} now={totals.scroll} before={previous.scroll} hasBefore={hasBefore} />
        <Stat label="Tempo ativo médio" value={duration(totals.activeMs)} now={totals.activeMs} before={previous.activeMs} hasBefore={hasBefore} />
      </div>

      <Panel title={stats.series[0]?.key.length === 2 ? "Visitas por hora" : "Visitas por dia"}>
        <Visits series={stats.series} />
      </Panel>

      <Panel title="Páginas mais vistas">
        {stats.pages.length ? (
          <Table
            head={["Página", "Visitas", "Scroll médio", "Tempo médio", "Contatos"]}
            rows={stats.pages.map((p) => [
              <span className="line-clamp-2 min-w-[10rem] break-words">{pageName(p.path)}</span>,
              number(p.visits),
              `${Math.round(p.scroll)}%`,
              duration(p.ms),
              number(p.contacts),
            ])}
          />
        ) : (
          <Empty />
        )}
      </Panel>

      <div className={cn("grid gap-4", showSections && "lg:grid-cols-2")}>
        <Panel
          title="Até onde rolam a página"
          hint={page === "all" ? "Somando todas as páginas. Escolha uma no filtro para ver só ela." : "Parte das visitas que chegou a cada ponto."}
        >
          <ul className="space-y-4">
            {stats.scroll.map((s) => (
              <BarRow
                key={s.percent}
                name={s.percent === 100 ? "Até o fim" : `${s.percent}% da página`}
                detail={number(s.pages)}
                value={share(s.pages, totals.pages)}
                ratio={totals.pages ? s.pages / totals.pages : 0}
              />
            ))}
          </ul>
        </Panel>
        {showSections && <Panel title="Partes da página inicial mais vistas" hint="Visitas que pararam em cada parte e o tempo médio nela, na ordem da página.">
          <ul className="space-y-3">
            {Object.entries(SECTIONS).map(([id, name]) => {
              const s = sections.get(id);
              return (
                <BarRow
                  key={id}
                  name={name}
                  detail={s ? duration(s.ms) : undefined}
                  value={share(s?.visits ?? 0, homeVisits)}
                  ratio={homeVisits ? (s?.visits ?? 0) / homeVisits : 0}
                />
              );
            })}
          </ul>
        </Panel>}
      </div>

      <Panel title="Cliques em botões e links">
        {actions.length ? <ClickTable clicks={actions} showKind /> : <Empty />}
      </Panel>

      {dead.length > 0 && (
        <Panel title="Cliques em coisas que não são link" hint="Se algo aparece muito aqui, as pessoas esperam que aquilo abra alguma coisa.">
          <ClickTable clicks={dead} />
        </Panel>
      )}

      <div className={cn("grid gap-4", stats.campaigns.length > 0 && "lg:grid-cols-2")}>
        <Panel title="De onde vieram">
          {stats.sources.length ? <GroupTable name="Origem" rows={stats.sources} /> : <Empty />}
        </Panel>
        {stats.campaigns.length > 0 && (
          <Panel title="Campanhas">
            <GroupTable name="Campanha" rows={stats.campaigns} />
          </Panel>
        )}
      </div>

      <Panel title="Últimas visitas">
        {stats.recent.length ? (
          <Table
            head={["Quando", "Entrou por", "Origem", "Aparelho", "Páginas", "Scroll", "Tempo", "Cliques", "Contato"]}
            textColumns={4}
            rows={stats.recent.map((v) => [
              <span className="whitespace-nowrap tabular-nums">{dateTime(v.startedAt)}</span>,
              <span className="line-clamp-1 min-w-[9rem] break-all">{pageName(v.landing)}</span>,
              v.source,
              DEVICE_NAMES[v.device],
              number(v.pages),
              `${v.scroll}%`,
              duration(v.activeMs),
              number(v.clicks),
              v.contact ? <Check role="img" aria-label="Sim" className="ml-auto h-4 w-4 text-emerald-400" /> : "–",
            ])}
          />
        ) : (
          <Empty />
        )}
      </Panel>
    </div>
  );
};

const GroupTable = ({ name, rows }: { name: string; rows: Stats["sources"] }) => (
  <Table
    head={[name, "Visitas", "Contatos", "Taxa"]}
    rows={rows.map((r) => [
      <span className="break-words">{r.name}</span>,
      number(r.visits),
      number(r.contacts),
      share(r.contacts, r.visits),
    ])}
  />
);

const Dashboard = ({ onLogout }: { onLogout: () => void }) => {
  const [days, setDays] = useState<Days>(7);
  const [device, setDevice] = useState<Device>("all");
  const [page, setPage] = useState("all");
  const [ignoring, setIgnoring] = useState(isIgnoringMyVisits);
  const { data, error, isPlaceholderData } = useQuery({
    queryKey: ["admin-stats", days, device, page],
    queryFn: () => getStats(days, device, page),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    retry: 1,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Acessos do site</h1>
          {data?.since && (
            <p className="mt-1 text-sm text-muted-foreground">
              Dados desde {new Date(data.since).toLocaleDateString("pt-BR", { timeZone: TIME_ZONE })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch
              id="ignore"
              checked={ignoring}
              onCheckedChange={(checked) => {
                setIgnoreMyVisits(checked);
                setIgnoring(checked);
              }}
            />
            <Label htmlFor="ignore" className="text-sm font-normal text-muted-foreground">
              Não contar este navegador
            </Label>
          </div>
          <Button variant="ghost" size="sm" onClick={onLogout}>
            Sair
          </Button>
        </div>
      </header>

      <div className="my-6 flex flex-wrap gap-3">
        <Segmented<Days> label="Período" options={PERIODS} value={days} onChange={setDays} />
        <Segmented<Device> label="Aparelho" options={DEVICES} value={device} onChange={setDevice} />
        <select
          aria-label="Página"
          value={page}
          onChange={(e) => setPage(e.target.value)}
          className="h-[2.625rem] max-w-full rounded-lg border border-border/70 bg-card px-3 text-sm [color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-xs"
        >
          <option value="all">Todas as páginas</option>
          {/* A página escolhida continua na lista mesmo sem visitas no período. */}
          {[...new Set([...(data?.pages.map((p) => p.path) ?? []), ...(page === "all" ? [] : [page])])].map((path) => (
            <option key={path} value={path}>
              {pageName(path)}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" className="mb-4 text-sm text-red-400">
          Não foi possível atualizar os dados: {error.message}
        </p>
      )}
      {data ? (
        <div className={cn("transition-opacity", isPlaceholderData && "opacity-50")}>
          {data.since ? (
            <Report stats={data} page={page} />
          ) : (
            <Empty>Nenhuma visita ainda. Assim que alguém abrir o site, os dados aparecem aqui.</Empty>
          )}
        </div>
      ) : (
        !error && <p className="text-sm text-muted-foreground">Carregando…</p>
      )}
    </div>
  );
};

export default Dashboard;
