import { useState } from "react";

export type Block = { id: string; title: string };

// Sem login individual (a senha é a mesma para todos), a ordem fica guardada em cada navegador.
const KEY = "pittol:ordem";

const saved = (): string[] => {
  try {
    const list = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

/** Ordem escolhida pela pessoa. Bloco novo, que ela ainda não viu, entra logo depois do que vem antes dele na ordem padrão. */
export function useOrder(defaults: string[]) {
  const [order, setOrder] = useState(saved);
  const full = order.filter((id) => defaults.includes(id));
  defaults.forEach((id, i) => {
    if (full.includes(id)) return;
    const before = defaults.slice(0, i).reverse().find((other) => full.includes(other));
    full.splice(before ? full.indexOf(before) + 1 : 0, 0, id);
  });
  const save = (next: string[] | null) => {
    try {
      if (next) window.localStorage.setItem(KEY, JSON.stringify(next));
      else window.localStorage.removeItem(KEY);
    } catch {
      // Navegação privada pode bloquear: a ordem vale só até fechar a página.
    }
    setOrder(next ?? []);
  };
  return { order: full, save, custom: order.length > 0 };
}
