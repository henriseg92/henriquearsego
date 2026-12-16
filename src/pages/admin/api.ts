export type Days = 1 | 7 | 30 | 90;
export type Device = "all" | "mobile" | "tablet" | "desktop";
export type ClickKind = "whatsapp" | "phone" | "link" | "button" | "other";

type Totals = { visits: number; pages: number; contacts: number; scroll: number; activeMs: number };
type Group = { name: string; visits: number; contacts: number };

export type Stats = {
  since: number | null;
  totals: Totals;
  previous: Totals;
  series: { key: string; visits: number }[];
  scroll: { percent: number; pages: number }[];
  pages: { path: string; visits: number; contacts: number; scroll: number; ms: number }[];
  sections: { name: string; visits: number; ms: number }[];
  clicks: { kind: ClickKind; label: string; section: string; clicks: number; visits: number }[];
  sources: Group[];
  campaigns: Group[];
  recent: {
    startedAt: number;
    landing: string;
    pages: number;
    source: string;
    device: Exclude<Device, "all">;
    scroll: number;
    activeMs: number;
    clicks: number;
    contact: 0 | 1;
  }[];
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/admin/${path}`, init);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new ApiError(response.status, body?.error ?? "O servidor não respondeu como esperado.");
  return body;
}

export const getStats = (days: Days, device: Device, page: string) =>
  request<Stats>(`stats?${new URLSearchParams({ days: String(days), device, page })}`);
export const login = (password: string) => request("login", { method: "POST", body: JSON.stringify({ password }) });
export const logout = () => request("logout", { method: "POST" });
