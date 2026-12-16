/**
 * Mede acessos, cliques e scroll para o painel /admin.
 * Não usa cookies nem grava IP: a visita é um id aleatório que some ao fechar a aba.
 */

/** Seções da página inicial, na ordem em que aparecem. A chave é o que vai para o banco. */
export const SECTIONS = {
  hero: "Topo",
  especialista: "Quem é o Henrique",
  diferenciais: "Diferenciais",
  segmentos: "Segmentos",
  metodologia: "Metodologia",
  canais: "Fluxo de mídias",
  depoimentos: "Depoimentos",
  cases: "Cases",
  contato: "Chamada final",
} as const;

export type SectionId = keyof typeof SECTIONS;

const IGNORE_KEY = "ha_ignore_visits";
const VISIT_KEY = "ha_visit";
const VISIT_TIMEOUT = 30 * 60_000;
const IDLE_AFTER = 30_000;
const FLUSH_EVERY = 10_000;

// O armazenamento pode estar bloqueado pelo navegador; nesse caso segue sem ele.
const read = (store: () => Storage, key: string) => {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
};
const write = (store: () => Storage, key: string, value: string) => {
  try {
    store().setItem(key, value);
  } catch {
    /* sem armazenamento */
  }
};
const local = () => window.localStorage;
const session = () => window.sessionStorage;

export const isIgnoringMyVisits = () => read(local, IGNORE_KEY) === "1";
export const setIgnoreMyVisits = (ignore: boolean) => write(local, IGNORE_KEY, ignore ? "1" : "0");
export const hasIgnoreChoice = () => read(local, IGNORE_KEY) !== null;

function visitId() {
  const [id, last] = (read(session, VISIT_KEY) ?? "").split("|");
  if (id && Date.now() - Number(last) < VISIT_TIMEOUT) return id;
  // randomUUID só existe em HTTPS/localhost.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function trafficSource(search: string, referrer: string, host: string) {
  const params = new URLSearchParams(search);
  const campaign = params.get("utm_campaign") ?? "";
  const utm = [params.get("utm_source"), params.get("utm_medium")].filter(Boolean).join(" / ");
  if (utm) return { source: utm, campaign };
  if (params.has("gclid") || params.has("gbraid") || params.has("wbraid")) return { source: "google / cpc", campaign };
  if (params.has("fbclid")) return { source: "facebook / instagram", campaign };

  let from = "";
  try {
    from = new URL(referrer).hostname.replace(/^(www|m|l|lm)\./, "");
  } catch {
    /* sem referência */
  }
  if (!from || from === host.replace(/^www\./, "")) return { source: "direto", campaign };
  return { source: /^google\./.test(from) ? "google" : from, campaign };
}

export function describeClick(target: Element) {
  const action = target.closest("a, button, [role=button]");
  const element = action ?? target;
  const label = (
    element.getAttribute("aria-label") ||
    // Em cartões inteiros clicáveis, o título identifica melhor que o texto todo.
    element.querySelector("h1, h2, h3")?.textContent ||
    (element as HTMLElement).innerText ||
    element.textContent ||
    element.getAttribute("alt") ||
    element.querySelector("img")?.getAttribute("alt") ||
    ""
  )
    .replace(/\s+/g, " ")
    .trim();
  // Clique em área vazia ou num bloco grande de texto não diz nada.
  if (!label || (!action && label.length > 120)) return null;

  const href = action?.getAttribute("href") ?? "";
  const kind = !action
    ? "other"
    : /wa\.me|whatsapp\.com/.test(href)
      ? "whatsapp"
      : href.startsWith("tel:")
        ? "phone"
        : action.tagName === "A"
          ? "link"
          : "button";
  const section =
    target.closest<HTMLElement>("[data-section]")?.dataset.section ??
    // Os artigos têm <header> próprio dentro do <main>; só conta o cabeçalho do site.
    (target.closest("main") ? "" : target.closest("header") ? "cabecalho" : target.closest("footer") ? "rodape" : "");
  return { kind, label: label.slice(0, 80), section };
}

/** Mede uma página até a função devolvida ser chamada (troca de página). */
export function startAnalytics(pathname: string) {
  if (isIgnoringMyVisits()) return () => {};

  const id = visitId();
  const width = window.innerWidth;
  const visit = {
    id,
    path: pathname.replace(/\/+$/, "") || "/",
    device: width < 768 ? "mobile" : width < 1024 ? "tablet" : "desktop",
    ...trafficSource(window.location.search, document.referrer, window.location.hostname),
  };

  let pageview = true;
  let scroll = 0;
  let sentScroll = -1;
  // Ao trocar de página, a rolagem suave até o topo passa pelo meio da página nova.
  // Só vale depois de chegar ao topo ou de a pessoa agir.
  let scrollCounts = window.scrollY <= 50;
  let ms = 0;
  let sections: Record<string, number> = {};
  let clicks: NonNullable<ReturnType<typeof describeClick>>[] = [];
  let lastActive = Date.now();
  let lastTick = Date.now();

  const flush = () => {
    if (!pageview && !clicks.length && !ms && scroll === sentScroll) return;
    const body = JSON.stringify({ ...visit, pageview, scroll, ms, sections, clicks });
    write(session, VISIT_KEY, `${id}|${Date.now()}`);
    if (!navigator.sendBeacon?.("/api/collect", body)) {
      fetch("/api/collect", { method: "POST", body, keepalive: true }).catch(() => {});
    }
    pageview = false;
    sentScroll = scroll;
    ms = 0;
    sections = {};
    clicks = [];
  };

  const measureScroll = () => {
    scrollCounts ||= window.scrollY <= 50;
    if (!scrollCounts) return;
    const total = document.documentElement.scrollHeight - window.innerHeight;
    if (total > 0) scroll = Math.max(scroll, Math.min(100, Math.round((window.scrollY / total) * 100)));
  };

  // A seção "vista" é a que está no meio da tela; conta tempo só com a aba visível e em uso.
  const tick = () => {
    const now = Date.now();
    const elapsed = Math.min(now - lastTick, 2000);
    lastTick = now;
    if (document.visibilityState !== "visible" || now - lastActive > IDLE_AFTER) return;
    ms += elapsed;
    measureScroll();
    const middle = window.innerHeight / 2;
    for (const element of document.querySelectorAll<HTMLElement>("main [data-section]")) {
      const { top, bottom } = element.getBoundingClientRect();
      if (top <= middle && bottom > middle) {
        const name = element.dataset.section!;
        sections[name] = (sections[name] ?? 0) + elapsed;
        break;
      }
    }
  };

  const onActivity = () => {
    lastActive = Date.now();
  };
  const onGesture = () => {
    onActivity();
    scrollCounts = true;
  };
  const onScroll = () => {
    onActivity();
    measureScroll();
  };
  const onClick = (event: MouseEvent) => {
    onActivity();
    measureScroll();
    const click = event.target instanceof Element ? describeClick(event.target) : null;
    if (!click) return;
    clicks.push(click);
    // Links podem tirar a pessoa da página: envia já.
    if (click.kind !== "other") flush();
  };
  const onHide = () => {
    if (document.visibilityState === "hidden") flush();
  };

  const options = { passive: true, capture: true } as const;
  window.addEventListener("scroll", onScroll, options);
  window.addEventListener("pointermove", onActivity, options);
  window.addEventListener("keydown", onGesture, options);
  window.addEventListener("wheel", onGesture, options);
  window.addEventListener("touchmove", onGesture, options);
  window.addEventListener("pointerdown", onGesture, options);
  document.addEventListener("click", onClick, options);
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", flush);
  const ticker = window.setInterval(tick, 1000);
  const flusher = window.setInterval(flush, FLUSH_EVERY);
  flush();

  return () => {
    flush();
    window.removeEventListener("scroll", onScroll, options);
    window.removeEventListener("pointermove", onActivity, options);
    window.removeEventListener("keydown", onGesture, options);
    window.removeEventListener("wheel", onGesture, options);
    window.removeEventListener("touchmove", onGesture, options);
    window.removeEventListener("pointerdown", onGesture, options);
    document.removeEventListener("click", onClick, options);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", flush);
    window.clearInterval(ticker);
    window.clearInterval(flusher);
  };
}
