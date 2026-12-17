import { requester } from "@/lib/painel-api";

export type Range = "1" | "7" | "30" | "month" | "90";
export type SourceId = "vtex" | "google" | "meta" | "creatives" | "ga4" | "paths";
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
  /** Canal da primeira visita do cliente e da visita em que ele comprou. Nulo quando faltam dias. */
  paths: {
    flows: { first: string; last: string; purchases: number; revenue: number }[];
    arrivals: { channel: string; newUsers: number }[];
    /** Sem nome: todas as campanhas do Meta de outra conta, juntas. */
    campaigns: { channel: string; name: string; newUsers: number; brought: number; closed: number; closedRevenue: number }[];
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
