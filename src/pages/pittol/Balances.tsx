import { AlertTriangle } from "lucide-react";
import { Panel } from "@/components/painel";
import type { Balance } from "./api";
import { CHANNEL_COLORS, cents, integer, money } from "./format";

const NAMES: Record<Balance["channel"], string> = { google: "Google Ads", meta: "Meta Ads" };
const LOW_DAYS = 3;
const DAY = 86_400_000;

const brasilia = (time: number, options: Intl.DateTimeFormatOptions) => new Date(time).toLocaleString("pt-BR", { ...options, timeZone: "America/Sao_Paulo" });
const date = (time: number) => brasilia(time, { day: "2-digit", month: "2-digit" });
const moment = (time: number) => brasilia(time, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Meia-noite de Brasília (3h em UTC) em que começa o mês seguinte ao da leitura. */
function monthEnd(checked: number) {
  const local = new Date(checked - 3 * 3_600_000);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1, 3);
}

/** Quanto falta para o saldo cobrir o gasto médio até o fim do mês, em reais inteiros. Nulo sem saldo ou sem gasto para estimar. */
function missingBudget({ amount, checked, daily }: Balance) {
  if (amount === null || checked === null || !daily) return null;
  return Math.max(0, Math.ceil((daily * (monthEnd(checked) - checked)) / DAY - amount));
}

/** Arredonda para baixo: melhor avisar cedo do que deixar a conta parar. */
function duration(days: number) {
  if (days < 1) return "menos de 1 dia";
  const whole = Math.floor(days);
  return `cerca de ${integer(whole)} ${whole === 1 ? "dia" : "dias"}`;
}

const Account = ({ balance }: { balance: Balance }) => {
  const { channel, kind, amount, checked, error, daily } = balance;
  const known = amount !== null && checked !== null;
  const days = known && daily ? Math.max(0, amount) / daily : null;
  const missing = missingBudget(balance);
  const low = known && (amount <= 0 || (days !== null && days < LOW_DAYS));
  return (
    <li className="min-w-0 rounded-lg border border-border/70 p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: CHANNEL_COLORS[channel] }} />
        {NAMES[channel]}
      </h3>
      {known && (
        <>
          <p className="mt-2 text-2xl font-semibold">{cents(amount)}</p>
          {kind === "limit" && <p className="text-xs text-muted-foreground">Falta para o limite de gastos da conta, que não é pré-paga.</p>}
          <p className="mt-2 flex items-center gap-1.5 text-sm">
            {low && <AlertTriangle aria-hidden className="h-4 w-4 shrink-0 text-amber-400" />}
            {amount <= 0 ? (
              "Saldo esgotado"
            ) : days !== null ? (
              <span>
                Dura <strong>{duration(days)}</strong>, até perto de {date(checked + (days < 1 ? days : Math.floor(days)) * DAY)}
              </span>
            ) : daily === 0 ? (
              "Sem gasto nos últimos 7 dias"
            ) : (
              "Faltam dados de gasto para estimar a duração"
            )}
          </p>
          {missing !== null && (
            <p className="mt-1 text-sm">
              {missing > 0 ? (
                <>
                  Para durar até {date(monthEnd(checked) - 1)}, {kind === "limit" ? "aumente o limite em" : "adicione"} <strong>{money(missing)}</strong>
                </>
              ) : (
                `Já cobre o gasto até ${date(monthEnd(checked) - 1)}`
              )}
            </p>
          )}
          {daily !== null && daily > 0 && <p className="mt-1 text-xs text-muted-foreground">Gasto médio de {cents(daily)} por dia</p>}
          <p className="mt-1 text-xs text-muted-foreground">Saldo de {moment(checked)}</p>
        </>
      )}
      {kind === "none" && <p className="mt-2 text-sm text-muted-foreground">Conta cobrada depois do gasto, sem saldo nem limite definido.</p>}
      {error ? (
        <p className="mt-2 break-words text-sm text-muted-foreground">
          {known ? "Não foi possível atualizar o saldo." : "Não foi possível ler o saldo."} {error}
        </p>
      ) : (
        kind === null && <p className="mt-2 text-sm text-muted-foreground">Buscando o saldo.</p>
      )}
    </li>
  );
};

const BalancesPanel = ({ balances }: { balances: Balance[] }) => {
  // O total só soma dinheiro a depositar: limite de gastos se aumenta sem pagar nada na hora.
  const deposits = balances.filter((b) => b.kind === "balance").map((b) => missingBudget(b) ?? 0).filter((n) => n > 0);
  return (
    <Panel
      title="Saldo das contas de anúncios"
      hint="Conferido de hora em hora. A duração é aproximada: usa o gasto médio dos últimos 7 dias, sem depender do período escolhido. A verba até o fim do mês segue o mesmo gasto e não inclui impostos ou taxas da recarga."
    >
      <ul className="grid gap-3 sm:grid-cols-2">
        {balances.map((b) => (
          <Account key={b.channel} balance={b} />
        ))}
      </ul>
      {deposits.length > 1 && (
        <p className="mt-4 text-sm">
          Nas duas contas, faltam <strong>{money(deposits.reduce((a, b) => a + b, 0))}</strong> para chegar ao fim do mês.
        </p>
      )}
    </Panel>
  );
};

export default BalancesPanel;
