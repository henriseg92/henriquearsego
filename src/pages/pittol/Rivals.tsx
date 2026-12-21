import { useState } from "react";
import { Empty, Panel } from "@/components/painel";
import { Button } from "@/components/ui/button";
import type { Report, Source } from "./api";
import { day, integer } from "./format";

type Rivals = NonNullable<Report["rivals"]>;
type Ad = Rivals["ads"][number];

const FEW = 9;
const LONG_RUNNING = 14;
const NEW = 7;
const DAY = 86_400_000;

/** Dias no ar contando o dia da coleta, que é o de hoje. */
const daysRunning = (ad: Ad, checked: string) => Math.round((Date.parse(checked) - Date.parse(ad.started)) / DAY) + 2;
const plural = (n: number, one: string, many: string) => `${integer(n)} ${n === 1 ? one : many}`;

const RivalCard = ({ ad, days }: { ad: Ad; days: number }) => (
  <li className="flex min-w-0 flex-col rounded-lg border border-border/70 p-3 text-sm">
    <p className="font-semibold">{plural(days, "dia no ar", "dias no ar")}</p>
    <p className="text-xs text-muted-foreground">
      Desde {day(ad.started)} · {ad.page}
    </p>
    {ad.title && <p className="mt-2 line-clamp-2 break-words font-medium">{ad.title}</p>}
    {ad.body && <p className="mt-1 line-clamp-4 whitespace-pre-line break-words text-muted-foreground">{ad.body}</p>}
    {!ad.title && !ad.body && <p className="mt-2 text-muted-foreground">Sem texto: o anúncio é só imagem ou vídeo.</p>}
    <a
      href={ad.link}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-auto pt-2 text-accent underline-offset-4 hover:underline focus-visible:underline"
    >
      Ver anúncio<span className="sr-only"> de {ad.page} desde {day(ad.started)}</span>
    </a>
  </li>
);

const RivalsPanel = ({ rivals, source }: { rivals: Rivals | null; source: Source }) => {
  const [showAll, setShowAll] = useState(false);
  const ads = rivals?.ads ?? [];
  const pages = [...new Set(ads.map((a) => a.page))];
  const days = (ad: Ad) => daysRunning(ad, rivals!.checked);
  const long = ads.filter((a) => days(a) > LONG_RUNNING).length;
  const fresh = ads.filter((a) => days(a) <= NEW).length;
  return (
    <Panel
      title="Anúncios dos concorrentes no Meta"
      hint="Ativos na Biblioteca de Anúncios do Meta, do que está há mais tempo no ar para o mais novo. O Meta não mostra gasto nem vendas de outras empresas; anúncio que roda há semanas costuma estar dando resultado."
    >
      {source.error && (
        <p role="status" className="mb-3 text-sm text-amber-400">
          {ads.length ? `Lista de ${day(rivals!.checked)}. A atualização falhou: ` : "O Meta não entregou os anúncios: "}
          {source.error}
        </p>
      )}
      {ads.length ? (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {pages.join(", ")}: {plural(ads.length, "anúncio ativo", "anúncios ativos")}, {integer(long)} há mais de {LONG_RUNNING} dias e{" "}
            {integer(fresh)} {fresh === 1 ? "novo" : "novos"} nos últimos {NEW} dias.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(showAll ? ads : ads.slice(0, FEW)).map((ad) => (
              <RivalCard key={ad.id} ad={ad} days={days(ad)} />
            ))}
          </ul>
          {ads.length > FEW && (
            <Button variant="ghost" size="sm" className="mt-3" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Mostrar menos" : `Mostrar os ${ads.length} anúncios`}
            </Button>
          )}
        </>
      ) : (
        !source.error && <Empty>{rivals ? "Nenhum anúncio ativo dos concorrentes." : "Buscando os anúncios dos concorrentes."}</Empty>
      )}
    </Panel>
  );
};

export default RivalsPanel;
