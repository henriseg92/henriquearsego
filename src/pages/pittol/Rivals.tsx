import { useState } from "react";
import { Empty, Panel } from "@/components/painel";
import { Button } from "@/components/ui/button";
import type { Report, RivalAd } from "./api";
import { day, fullDay, integer } from "./format";

type Rivals = NonNullable<Report["rivals"]>;

const FEW_BRANDS = 3;
const DAY = 86_400_000;
const TAGS = [
  ["offer", "Oferta"],
  ["category", "Categoria"],
  ["format", "Formato"],
  ["hook", "Gancho"],
  ["destination", "Destino"],
] as const;

/** Dias no ar até sair ou até o dia da busca, contando os dois. */
const daysRunning = (ad: RivalAd, checked: string) => Math.round((Date.parse(ad.ended ?? checked) - Date.parse(ad.started)) / DAY) + 1;
const plural = (n: number, one: string, many: string) => `${integer(n)} ${n === 1 ? one : many}`;

/** Quantos anúncios há em cada opção, da mais usada para a menos usada. */
const tally = (ads: RivalAd[], tag: (typeof TAGS)[number][0]) => {
  const counts = new Map<string, number>();
  for (const ad of ads) if (ad[tag]) counts.set(ad[tag], (counts.get(ad[tag]) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

const RivalCard = ({ ad, checked }: { ad: RivalAd; checked: string }) => {
  const tags = TAGS.filter(([tag]) => ad[tag]);
  return (
    <li className="flex min-w-0 flex-col rounded-lg border border-border/70 p-3 text-sm">
      {ad.title && <p className="break-words font-semibold">{ad.title}</p>}
      <p className="mt-0.5 text-xs text-muted-foreground">
        {plural(daysRunning(ad, checked), "dia no ar", "dias no ar")}, desde {fullDay(ad.started)}
        {ad.ended && ` · saiu do ar em ${day(ad.ended)}`}
      </p>
      {ad.body && <p className="mt-2 line-clamp-3 break-words text-muted-foreground">{ad.body}</p>}
      {tags.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {tags.map(([tag, label]) => (
            <div key={tag} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{ad[tag]}</dd>
            </div>
          ))}
        </dl>
      )}
      {ad.idea && (
        <p className="mt-3 border-t border-border/70 pt-2">
          <span className="font-medium">Para a Pittol: </span>
          {ad.idea}
        </p>
      )}
      <a
        href={ad.link}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-auto pt-2 text-accent underline-offset-4 hover:underline focus-visible:underline"
      >
        Ver anúncio<span className="sr-only"> de {ad.page} desde {fullDay(ad.started)}</span>
      </a>
    </li>
  );
};

const RivalsPanel = ({ rivals }: { rivals: Rivals }) => {
  const [showAll, setShowAll] = useState(false);
  const { ads, checked } = rivals;
  const brands = [...new Set(ads.map((a) => a.page))];
  const summary = TAGS.map(([tag, label]) => ({ label, counts: tally(ads, tag) })).filter((s) => s.counts.length);
  return (
    <Panel
      title="Anúncios dos concorrentes no Meta"
      hint={`Os principais anúncios de cada marca na Biblioteca de Anúncios do Meta em ${day(checked)}, começando pelos de mais impressões. A lista é atualizada quando alguém pede ao Claude. O Meta não mostra gasto nem vendas de outras empresas.`}
    >
      {ads.length ? (
        <>
          <p className="text-sm font-medium">
            {plural(ads.length, "anúncio", "anúncios")} de {plural(brands.length, "marca", "marcas")}
          </p>
          {summary.length > 0 && (
            <dl className="mt-1 text-sm">
              {summary.map(({ label, counts }) => (
                <div key={label}>
                  <dt className="inline text-muted-foreground">{label}: </dt>
                  <dd className="inline">{counts.map(([name, n]) => `${name} ${n}`).join(", ")}</dd>
                </div>
              ))}
            </dl>
          )}
          {(showAll ? brands : brands.slice(0, FEW_BRANDS)).map((brand) => (
            <section key={brand} className="mt-5">
              <h3 className="mb-2 text-sm font-semibold">{brand}</h3>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {ads.filter((a) => a.page === brand).map((ad) => (
                  <RivalCard key={ad.id} ad={ad} checked={checked} />
                ))}
              </ul>
            </section>
          ))}
          {brands.length > FEW_BRANDS && (
            <Button variant="ghost" size="sm" className="mt-3" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Mostrar menos" : `Mostrar as ${brands.length} marcas`}
            </Button>
          )}
        </>
      ) : (
        <Empty>Nenhum anúncio dos concorrentes nessa busca.</Empty>
      )}
    </Panel>
  );
};

export default RivalsPanel;
