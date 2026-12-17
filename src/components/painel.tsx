import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Peças usadas pelos painéis (/admin e /dashboard/pittol).

export const Panel = ({ title, hint, children, className }: { title: string; hint?: string; children: ReactNode; className?: string }) => (
  <section className={cn("min-w-0 rounded-xl border border-border/70 bg-card p-5", className)}>
    <h2 className="text-base font-semibold">{title}</h2>
    {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
    <div className="mt-4">{children}</div>
  </section>
);

export const Empty = ({ children = "Nada registrado neste período." }: { children?: ReactNode }) => (
  <p className="py-6 text-sm text-muted-foreground">{children}</p>
);

export function Segmented<T extends string | number>(props: {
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

/** Barra horizontal com nome e valor sempre visíveis. */
export const BarRow = ({ name, value, ratio, detail }: { name: string; value: string; ratio: number; detail?: string }) => (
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

/** Primeira coluna é texto; as demais, números alinhados à direita. */
export const Table = ({ head, rows, textColumns = 1 }: { head: string[]; rows: ReactNode[][]; textColumns?: number }) => (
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
