import { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { Panel } from "@/components/painel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import type { Block } from "./order";

/** Lista curta dos blocos, para mover com as setas ou arrastando. */
export function Arrange({ blocks, onMove, onReset, onDone, custom }: {
  blocks: Block[];
  onMove: (from: number, to: number) => void;
  onReset: () => void;
  onDone: () => void;
  custom: boolean;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length || from === to) return;
    onMove(from, to);
    setMessage(`${blocks[from].title} agora é o ${to + 1}º de ${blocks.length}.`);
  };
  return (
    <Panel title="Organizar painéis" hint="Use as setas ou arraste para mudar a ordem. Ela fica salva neste navegador e não muda a de outras pessoas.">
      <ol className="space-y-2">
        {blocks.map((b, i) => (
          <li
            key={b.id}
            draggable
            onDragStart={(e) => {
              setDragging(i);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging !== null) move(dragging, i);
              setDragging(null);
            }}
            onDragEnd={() => setDragging(null)}
            className={cn("flex items-center gap-3 rounded-lg border border-border/70 bg-secondary/30 px-3 py-2", dragging === i && "opacity-40")}
          >
            <GripVertical aria-hidden className="hidden h-4 w-4 shrink-0 cursor-grab text-muted-foreground sm:block" />
            <span className="w-5 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1 break-words text-sm">{b.title}</span>
            <Button variant="ghost" size="icon" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Subir ${b.title}`}>
              <ArrowUp aria-hidden className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)} aria-label={`Descer ${b.title}`}>
              <ArrowDown aria-hidden className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ol>
      <p aria-live="polite" className="sr-only">
        {message}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" onClick={onDone}>
          Concluir
        </Button>
        {custom && (
          <Button variant="ghost" size="sm" onClick={onReset}>
            Voltar à ordem padrão
          </Button>
        )}
      </div>
    </Panel>
  );
}
