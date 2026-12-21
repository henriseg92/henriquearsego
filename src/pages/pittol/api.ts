import { requester } from "@/lib/painel-api";

export type Range = "1" | "7" | "14" | "30" | "month" | "90";
export type SourceId = "vtex" | "google" | "meta" | "creatives" | "ga4" | "paths" | "instagram";
export type Channel = "google" | "meta";

type Period = { from: string; to: string };
export type Ads = { cost: number; impressions: number; clicks: number; conversions: number; value: number };
/** Nulo quando a fonte não tem todos os dias do período. */
export type Totals = {
  vtex: {
    orders: number;
    revenue: number;
    items: number;
    pending: number;
    pendingRevenue: number;
    canceled: number;
    canceledRevenue: number;
  } | null;
  google: Ads | null;
  meta: Ads | null;
  ga4: { sessions: number; purchases: number; revenue: number } | null;
};

export type Day = {
  date: string;
  revenue: number | null;
  revenueLastYear: number | null;
  orders: number | null;
  google: number | null;
  meta: number | null;
  sessions: number | null;
};
export type Campaign = { channel: Channel; id: string; name: string; cost: number; clicks: number; conversions: number; value: number };
/** Anúncio ativo do Meta. Investimento, compras e receita são dos últimos 7 dias. */
export type Creative = {
  id: string;
  name: string;
  campaign: string;
  image: string;
  link: string;
  /** Primeiro dia com gasto ou venda nos 90 dias guardados. */
  since: string;
  /** Nula quando não vendeu nos 90 dias guardados. */
  lastSale: string | null;
  lastSaleValue: number;
  cost: number;
  conversions: number;
  value: number;
};
/** Campanha, ou o canal inteiro quando o Analytics não informa a campanha (nome vazio). */
export type Origin = { channel: string; name: string; newUsers: number; brought: number; closed: number; closedRevenue: number };
export type Source = {
  id: SourceId;
  configured: boolean;
  since: string | null;
  through: string | null;
  lastOk: number | null;
  error: string | null;
};

export type Report = {
  current: Period;
  previous: Period;
  totals: Totals;
  before: Totals;
  /** Receita nas mesmas datas do ano anterior; nula enquanto faltar algum dia. */
  lastYear: Period & { revenue: number | null };
  series: Day[];
  campaigns: Campaign[];
  creatives: (Period & { noSales: Creative[]; topRoas: Creative[] }) | null;
  /** De onde o cliente veio na primeira visita e na visita em que comprou. Nulo quando faltam dias. */
  paths: {
    origins: Origin[];
    /** [posição em origins de quem trouxe, de quem fechou, compras]. */
    flows: [number, number, number][];
  } | null;
  /** Anúncios ativos dos concorrentes na última busca do Claude; nulo enquanto não houver nenhuma. */
  rivals: { checked: string; ads: { id: string; page: string; title: string; body: string; started: string; link: string }[] } | null;
  /** Posts do feed e reels publicados no período, com os números da última coleta. Estatísticas nulas quando o Meta não as tem. */
  instagram: {
    checked: string;
    posts: {
      id: string;
      date: string;
      kind: "image" | "carousel" | "video" | "reels";
      caption: string;
      image: string;
      link: string;
      likes: number;
      comments: number;
      reach: number | null;
      views: number | null;
      saved: number | null;
      shares: number | null;
    }[];
  } | null;
  traffic: { name: string; sessions: number; purchases: number; revenue: number }[];
  payments: { name: string; orders: number; revenue: number }[];
  syncing: boolean;
  sources: Source[];
};

const request = requester("/api/pittol");

export const getReport = (range: Range) => request<Report>(`report?range=${range}`);
export const refresh = () => request("refresh", { method: "POST" });
export const login = (password: string) => request("login", { method: "POST", body: JSON.stringify({ password }) });
export const logout = () => request("logout", { method: "POST" });
