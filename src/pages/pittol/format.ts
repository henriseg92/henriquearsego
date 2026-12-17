import type { Channel } from "./api";

// Nomes, cores e formatos usados em todo o painel.

// Par conferido para daltonismo e contraste sobre o fundo dos painéis.
export const CHANNEL_COLORS: Record<Channel, string> = { google: "#3987e5", meta: "#d95926" };
export const OTHER_META = "meta-other";
export const TRAFFIC_NAMES: Record<string, string> = {
  meta: "Meta Ads",
  [OTHER_META]: "Meta Ads de outra conta",
  Direct: "Direto",
  "Organic Search": "Busca orgânica",
  "Paid Search": "Busca paga",
  "Organic Social": "Social orgânico",
  "Paid Social": "Social pago",
  "Organic Shopping": "Shopping orgânico",
  "Paid Shopping": "Shopping pago",
  "Organic Video": "Vídeo orgânico",
  "Paid Video": "Vídeo pago",
  "Paid Other": "Outros pagos",
  "Cross-network": "Performance Max e multicanal",
  Referral: "Referência",
  Email: "E-mail",
  Affiliates: "Afiliados",
  "Mobile Push Notifications": "Notificações push",
  "AI Assistant": "Assistentes de IA",
  Unassigned: "Não atribuído",
};

const format = (options: Intl.NumberFormatOptions) => {
  const f = new Intl.NumberFormat("pt-BR", options);
  return (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "–" : f.format(n));
};
export const integer = format({ maximumFractionDigits: 0 });
export const money = format({ style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const cents = format({ style: "currency", currency: "BRL" });
export const compact = format({ notation: "compact", maximumFractionDigits: 2 });
export const percent = format({ style: "percent", maximumFractionDigits: 2 });
export const times = format({ minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const roas = (n: number | null) => (n === null ? "–" : `${times(n)}x`);

export const day = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;
export const fullDay = (date: string) => `${day(date)}/${date.slice(0, 4)}`;
export const period = ({ from, to }: { from: string; to: string }) => (from === to ? day(from) : `${day(from)} a ${day(to)}`);
export const ratio = (a: number | null | undefined, b: number | null | undefined) =>
  a === null || a === undefined || !b ? null : a / b;
