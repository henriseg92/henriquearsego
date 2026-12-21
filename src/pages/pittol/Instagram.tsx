import { useState } from "react";
import { Empty, Panel, Segmented } from "@/components/painel";
import { Button } from "@/components/ui/button";
import type { Report } from "./api";
import { day, integer, period } from "./format";

type Instagram = NonNullable<Report["instagram"]>;
type Post = Instagram["posts"][number];
type Sort = "recent" | "reach" | "saved" | "shares";

const FEW = 9;
const KINDS: Record<Post["kind"], string> = { image: "Foto", carousel: "Carrossel", video: "Vídeo", reels: "Reels" };
const SORTS: { value: Sort; label: string }[] = [
  { value: "recent", label: "Mais recentes" },
  { value: "reach", label: "Maior alcance" },
  { value: "saved", label: "Mais salvos" },
  { value: "shares", label: "Mais compartilhados" },
];

const sum = (posts: Post[], key: "reach" | "saved" | "shares") => posts.reduce((total, p) => total + (p[key] ?? 0), 0);

/** O endereço da imagem vem do Instagram e vence em alguns dias; a coleta diária traz um novo. */
const PostImage = ({ src }: { src: string }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="px-3 text-center text-xs text-muted-foreground">Imagem indisponível</span>;
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-full w-full object-cover" />;
};

const PostCard = ({ post }: { post: Post }) => {
  const facts: [string, number | null][] = [
    ["Alcance", post.reach],
    ["Visualizações", post.views],
    ["Curtidas", post.likes],
    ["Comentários", post.comments],
    ["Salvamentos", post.saved],
    ["Compartilhamentos", post.shares],
  ];
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border/70">
      <div className="flex aspect-square items-center justify-center bg-secondary/40">
        <PostImage key={post.image} src={post.image} />
      </div>
      <div className="flex flex-1 flex-col p-3 text-sm">
        <p className="font-semibold">
          {KINDS[post.kind]} · {day(post.date)}
        </p>
        <dl className="mt-1.5 space-y-0.5">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="tabular-nums">{integer(value)}</dd>
            </div>
          ))}
        </dl>
        {post.caption && <p className="mt-2 line-clamp-3 whitespace-pre-line break-words text-muted-foreground">{post.caption}</p>}
        {post.link && (
          <a
            href={post.link}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-auto pt-2 text-accent underline-offset-4 hover:underline focus-visible:underline"
          >
            Ver no Instagram<span className="sr-only"> o post de {day(post.date)}</span>
          </a>
        )}
      </div>
    </li>
  );
};

const InstagramPanel = ({ instagram, current }: { instagram: Instagram; current: Report["current"] }) => {
  const [sort, setSort] = useState<Sort>("recent");
  const [showAll, setShowAll] = useState(false);
  const { posts, checked } = instagram;
  const withStats = posts.filter((p) => p.reach !== null);
  const sorted = sort === "recent" ? posts : [...posts].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1));
  return (
    <Panel
      title="Posts do Instagram (orgânico)"
      hint={`Posts do feed e reels publicados em ${period(current)}, com os números de ${day(checked)}: um post continua somando alcance depois do dia em que saiu. Stories ficam fora, porque somem em 24 horas. Alcance é o número de contas que viram o post.`}
    >
      {posts.length ? (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {integer(posts.length)} {posts.length === 1 ? "post" : "posts"}
            {withStats.length > 0 ? (
              <>
                : alcance médio de {integer(sum(withStats, "reach") / withStats.length)} contas por post, {integer(sum(posts, "saved"))} salvamentos e{" "}
                {integer(sum(posts, "shares"))} compartilhamentos.
              </>
            ) : (
              ". O Meta não entregou alcance, salvamentos nem compartilhamentos desses posts."
            )}
          </p>
          <div className="mb-4 flex">
            <Segmented<Sort>
              label="Ordem dos posts"
              options={SORTS}
              value={sort}
              onChange={(value) => {
                setSort(value);
                setShowAll(false);
              }}
            />
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(showAll ? sorted : sorted.slice(0, FEW)).map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </ul>
          {posts.length > FEW && (
            <Button variant="ghost" size="sm" className="mt-3" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Mostrar menos" : `Mostrar os ${posts.length} posts`}
            </Button>
          )}
        </>
      ) : (
        <Empty>Nenhum post no feed ou reels neste período.</Empty>
      )}
    </Panel>
  );
};

export default InstagramPanel;
