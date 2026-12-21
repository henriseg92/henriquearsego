import { useEffect, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CalendarClock,
  Copy,
  Database,
  Gauge,
  GitMerge,
  Image as ImageIcon,
  LineChart,
  Scale,
  ShieldCheck,
  TimerOff,
  Wallet,
} from "lucide-react";
import Header from "@/components/0Header";
import Footer from "@/components/Footer";
import WhatsAppButton from "@/components/WhatsAppButton";
import { Button } from "@/components/ui/button";
import { useSeo } from "@/hooks/use-seo";

export const ECOMMERCE_TITLE = "Tráfego pago para e-commerce com receita real | Henrique Arsego";
export const ECOMMERCE_DESCRIPTION =
  "Gestão de Google Ads e Meta Ads para lojas virtuais com painel diário que cruza a receita aprovada da loja com o investimento — sem contar a mesma venda duas vezes.";

// Mesmo link da home.
const whatsappLink =
  "https://wa.me/5551996719696?text=Olá! Gostaria de falar sobre marketing digital para minha empresa.";

const CtaButton = () => (
  <Button variant="cta" size="xl" asChild className="group min-h-[64px] w-full sm:w-auto sm:min-w-[320px]">
    <a
      href={whatsappLink}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-center gap-3"
    >
      <span>Implementar na minha loja</span>
      <ArrowRight className="transition-transform group-hover:translate-x-1" />
    </a>
  </Button>
);

const Tag = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-accent/25 bg-accent/5 text-accent text-xs font-mono uppercase tracking-widest mb-5">
    {children}
  </span>
);

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-50px" },
};

const problems = [
  {
    icon: Copy,
    title: "A mesma venda contada duas vezes",
    text: "Google e Meta atribuem a si a mesma compra. Somando os gerenciadores, a receita parece maior do que a que entrou na loja.",
  },
  {
    icon: TimerOff,
    title: "Relatório que chega no fim do mês",
    text: "Quando o PDF chega, a verba já foi gasta. Criativo ruim rodou semanas antes de alguém perceber.",
  },
  {
    icon: Scale,
    title: "Verba que muda no achismo",
    text: "Sobe aqui, corta ali, sem critério escrito. Fica impossível saber se a decisão foi boa ou se foi sorte.",
  },
];

const pillars = [
  {
    icon: Database,
    title: "A receita da loja é a fonte da verdade",
    text: "O resultado parte dos pedidos aprovados na plataforma da loja, não do que cada gerenciador diz que vendeu. Receita ÷ investimento e investimento por pedido calculados com venda real.",
  },
  {
    icon: LineChart,
    title: "Painel próprio, atualizado todo dia",
    text: "Plataforma da loja, Google Ads, Meta Ads e GA4 num lugar só, com os dados até ontem e a receita comparada com as mesmas datas do ano anterior. Você abre quando quiser e vê o mesmo número que eu.",
  },
  {
    icon: Gauge,
    title: "Rotina com regras que você consegue auditar",
    text: "Criativo ativo que gastou mais de R$ 5 em 7 dias sem vender entra na lista de corte. Os de maior ROAS, com 3 compras ou mais, entram na de escala. A verba é revista a cada 4 dias por uma fórmula escrita.",
  },
  {
    icon: GitMerge,
    title: "Quem traz o cliente e quem fecha a venda",
    text: "Um mapa cruza a campanha da primeira visita com a da visita em que o cliente comprou. Assim não se corta a campanha que traz gente nova só porque outra ficou com o crédito da venda.",
  },
];

const routine = [
  {
    when: "Todo dia",
    icon: CalendarClock,
    items: [
      "Painel atualizado com os dados até ontem",
      "Pedidos por situação e forma de pagamento",
      "Investimento por dia em cada plataforma",
    ],
  },
  {
    when: "A cada 4 dias",
    icon: Wallet,
    items: [
      "Remanejo de verba entre campanhas pelo ROAS de cada uma",
      "Planilha com a sugestão, o orçamento atual e o porquê",
      "Mudança aplicada só com critério escrito",
    ],
  },
  {
    when: "Toda semana",
    icon: ImageIcon,
    items: [
      "Corte dos criativos que gastam sem vender",
      "Escala dos que mais retornam",
      "Novas variações de arte para testar",
    ],
  },
];

const deliverables = [
  "Rastreamento revisado: UTMs, GA4 e conversões das plataformas conferidos antes de mexer em verba",
  "Painel diário com a receita da loja, investimento, ROAS real, sessões e taxa de conversão",
  "Gestão de Google Ads (Performance Max, Shopping e Pesquisa) e Meta Ads",
  "Listas de criativos para cortar e para escalar, com data e valor da última venda",
  "Mapa de jornada: campanhas que trazem o cliente e campanhas que fecham a venda",
  "Remanejo de verba a cada 4 dias com planilha de justificativa",
];

/** Painel ilustrativo — números fictícios, só para mostrar o formato. */
const PanelMock = () => {
  const kpis = [
    { label: "Receita aprovada", value: "R$ 48.320", delta: "+18% vs. ano anterior", good: true },
    { label: "Investimento em anúncios", value: "R$ 6.410", delta: "+4%", good: null },
    { label: "Receita ÷ investimento", value: "7,5", delta: "+13%", good: true },
    { label: "Investimento por pedido", value: "R$ 21,80", delta: "−9%", good: true },
  ];
  const thisYear = [30, 34, 31, 40, 38, 45, 52, 48, 55, 60, 57, 64];
  const lastYear = [28, 29, 30, 31, 33, 32, 36, 38, 37, 41, 43, 44];
  const toPath = (values: number[]) =>
    values.map((v, i) => `${i === 0 ? "M" : "L"}${(i / (values.length - 1)) * 300},${80 - v}`).join(" ");
  const ads = [
    { name: "Vídeo · coleção verão", spend: "R$ 38,40", last: "última venda 09/12" },
    { name: "Carrossel · kit presente", spend: "R$ 22,10", last: "sem venda em 90 dias" },
  ];

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-2.5">
      <div className="rounded-xl ring-1 ring-white/5 bg-black/40 p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span className="font-display text-sm sm:text-base font-semibold text-foreground">Resultados da loja</span>
          <span className="font-mono text-[10px] sm:text-xs text-muted-foreground">últimos 30 dias</span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          {kpis.map((k) => (
            <div key={k.label} className="rounded-lg border border-white/8 bg-white/[0.02] p-3">
              <div className="text-[10px] sm:text-xs text-muted-foreground leading-tight">{k.label}</div>
              <div className="font-mono text-base sm:text-xl font-semibold text-foreground mt-1">{k.value}</div>
              <div className={`text-[10px] sm:text-xs mt-0.5 ${k.good ? "text-emerald-400" : "text-muted-foreground"}`}>
                {k.delta}
              </div>
            </div>
          ))}
        </div>
        <div className="grid lg:grid-cols-5 gap-3">
          <div className="lg:col-span-3 rounded-lg border border-white/8 bg-white/[0.02] p-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] sm:text-xs text-muted-foreground mb-2">
              <span>Receita por dia</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-accent" /> este ano
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-muted-foreground/50" /> ano anterior
              </span>
            </div>
            <svg viewBox="0 0 300 80" className="w-full h-24" preserveAspectRatio="none" aria-hidden>
              <path d={toPath(lastYear)} fill="none" stroke="hsl(var(--muted-foreground) / 0.5)" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
              <path d={toPath(thisYear)} fill="none" stroke="hsl(var(--accent))" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
          <div className="lg:col-span-2 rounded-lg border border-white/8 bg-white/[0.02] p-3">
            <div className="text-[10px] sm:text-xs text-muted-foreground mb-2">Criativos que gastam sem vender</div>
            <ul className="space-y-2">
              {ads.map((a) => (
                <li key={a.name} className="flex items-start justify-between gap-2 text-xs">
                  <span className="min-w-0">
                    <span className="block text-foreground truncate">{a.name}</span>
                    <span className="block text-muted-foreground text-[10px]">{a.last}</span>
                  </span>
                  <span className="font-mono text-red-400 shrink-0">{a.spend}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

const cases = ["/cases/ecommerce-01.png", "/cases/ecommerce-02.png", "/cases/ecommerce-03.png"];

const Ecommerce = () => {
  useSeo({ title: ECOMMERCE_TITLE, description: ECOMMERCE_DESCRIPTION, path: "/ecommerce" });
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-background section-gradient grain">
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[700px] rounded-full bg-accent/20 blur-[140px]" />
          </div>
          <div className="absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_80%_60%_at_50%_0%,black,transparent)]" />
          <div className="container relative z-10 px-4 pt-16 pb-20 sm:pt-40 sm:pb-28">
            <div className="max-w-4xl mx-auto text-center flex flex-col items-center">
              <motion.span
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="font-mono text-xs sm:text-sm text-accent tracking-[0.2em] uppercase mb-8 inline-flex items-center gap-2 border border-accent/25 bg-accent/5 rounded-full px-4 py-1.5"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                Tráfego pago para e-commerce
              </motion.span>
              <motion.h1
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.1 }}
                className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold text-foreground leading-[1.05] tracking-tight mb-8"
              >
                Veja todo dia quanto cada real em anúncio virou{" "}
                <span
                  className="text-gradient-aurora italic inline-block"
                  style={{ paddingRight: "0.15em", marginRight: "-0.15em" }}
                >
                  venda aprovada na sua loja
                </span>
                .
              </motion.h1>
              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.2 }}
                className="text-base sm:text-lg md:text-xl text-muted-foreground max-w-2xl mb-10 leading-relaxed"
              >
                Gestão de Google Ads e Meta Ads que responde pela receita da loja, não pelo ROAS do gerenciador.
                Com painel diário, regras claras de corte e escala e um especialista sênior cuidando da sua conta.
              </motion.p>
              <motion.div
                id="hero-cta"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.3 }}
                className="flex justify-center w-full mb-12"
              >
                <CtaButton />
              </motion.div>
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.4 }}
                className="w-full max-w-2xl grid grid-cols-3 divide-x divide-white/10 border border-white/10 rounded-2xl bg-white/[0.02] backdrop-blur-sm"
              >
                {[
                  { value: "Diário", label: "painel atualizado com os dados até ontem" },
                  { value: "4", label: "fontes: loja, Google Ads, Meta Ads e GA4" },
                  { value: "0", label: "dados de cliente gravados no painel" },
                ].map((s) => (
                  <div key={s.label} className="px-3 py-5 sm:py-6 text-center">
                    <div className="font-mono text-2xl sm:text-3xl font-semibold text-foreground">{s.value}</div>
                    <div className="text-[11px] sm:text-xs text-muted-foreground mt-1 leading-tight">{s.label}</div>
                  </div>
                ))}
              </motion.div>
            </div>
          </div>
        </section>

        {/* Problema */}
        <section className="py-24 lg:py-32 bg-surface-subtle">
          <div className="container">
            <motion.div {...fadeUp} transition={{ duration: 0.5 }} className="text-center mb-16">
              <Tag>O problema</Tag>
              <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-semibold text-foreground mb-4 tracking-tight">
                ROAS bonito no gerenciador, <span className="text-gradient-aurora">caixa que não acompanha</span>
              </h2>
              <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
                Com a mídia cada vez mais cara, o que importa é quanto entrou na loja. E é justamente o número que
                menos aparece no relatório.
              </p>
            </motion.div>
            <div className="grid md:grid-cols-3 gap-5">
              {problems.map((p, i) => (
                <motion.div
                  key={p.title}
                  {...fadeUp}
                  transition={{ duration: 0.5, delay: i * 0.08 }}
                  className="rounded-2xl border border-white/8 bg-white/[0.02] p-6"
                >
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-accent/10 border border-accent/20 mb-5">
                    <p.icon className="w-5 h-5 text-accent" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-foreground mb-2">{p.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{p.text}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Pilares + painel */}
        <section className="py-24 lg:py-32 bg-background">
          <div className="container">
            <motion.div {...fadeUp} transition={{ duration: 0.5 }} className="text-center mb-16">
              <Tag>Como funciona</Tag>
              <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-semibold text-foreground mb-4 tracking-tight">
                Decisão com <span className="text-gradient-aurora">venda real</span>, todo dia
              </h2>
              <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
                O mesmo método que uso hoje numa loja em VTEX que investe em Google e Meta todos os dias.
              </p>
            </motion.div>
            <motion.div {...fadeUp} transition={{ duration: 0.6 }} className="max-w-5xl mx-auto mb-4">
              <PanelMock />
            </motion.div>
            <p className="text-center text-xs text-muted-foreground mb-16">
              Ilustração do painel com números fictícios.
            </p>
            <div className="grid md:grid-cols-2 gap-5 max-w-5xl mx-auto">
              {pillars.map((p, i) => (
                <motion.div
                  key={p.title}
                  {...fadeUp}
                  transition={{ duration: 0.5, delay: i * 0.08 }}
                  className="rounded-2xl border border-white/8 bg-white/[0.02] p-6 md:p-8 hover:border-accent/25 transition-colors duration-300"
                >
                  <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-accent/10 border border-accent/20 mb-5">
                    <p.icon className="w-5 h-5 text-accent" />
                  </div>
                  <h3 className="font-display text-xl font-semibold text-foreground mb-3">{p.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{p.text}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Rotina */}
        <section className="py-24 lg:py-32 bg-surface-subtle">
          <div className="container">
            <motion.div {...fadeUp} transition={{ duration: 0.5 }} className="text-center mb-16">
              <Tag>A rotina</Tag>
              <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-semibold text-foreground mb-4 tracking-tight">
                Ritmo de quem <span className="text-gradient-aurora">opera a loja</span>, não de quem manda relatório
              </h2>
            </motion.div>
            <div className="grid md:grid-cols-3 gap-5 max-w-5xl mx-auto">
              {routine.map((r, i) => (
                <motion.div
                  key={r.when}
                  {...fadeUp}
                  transition={{ duration: 0.5, delay: i * 0.08 }}
                  className="rounded-2xl border border-white/8 bg-white/[0.02] p-6"
                >
                  <div className="flex items-center gap-3 mb-5">
                    <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-accent/10 border border-accent/20">
                      <r.icon className="w-5 h-5 text-accent" />
                    </div>
                    <span className="font-mono text-sm uppercase tracking-widest text-accent">{r.when}</span>
                  </div>
                  <ul className="space-y-3">
                    {r.items.map((item) => (
                      <li key={item} className="flex gap-2 text-sm text-foreground/85 leading-relaxed">
                        <span className="mt-2 w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* O que você recebe */}
        <section className="py-24 lg:py-32 bg-background">
          <div className="container">
            <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 max-w-6xl mx-auto items-start">
              <motion.div {...fadeUp} transition={{ duration: 0.5 }}>
                <Tag>O que você recebe</Tag>
                <h2 className="font-display text-3xl md:text-4xl font-semibold text-foreground mb-6 tracking-tight">
                  Tudo implementado <span className="text-gradient-aurora">na sua loja</span>
                </h2>
                <p className="text-lg text-muted-foreground leading-relaxed mb-6">
                  Hoje o painel se conecta direto com a VTEX. Usa outra plataforma? Me chama no WhatsApp que a gente
                  avalia como conectar a sua.
                </p>
                <div className="flex items-start gap-3 rounded-2xl border border-white/8 bg-white/[0.02] p-5">
                  <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Da loja ficam só as somas por dia, situação e forma de pagamento. Nenhum dado de cliente é gravado,
                    e o painel não aparece no Google.
                  </p>
                </div>
              </motion.div>
              <motion.ul {...fadeUp} transition={{ duration: 0.5, delay: 0.1 }} className="space-y-3">
                {deliverables.map((d, i) => (
                  <li
                    key={d}
                    className="flex gap-4 rounded-2xl border border-white/8 bg-white/[0.02] p-5 text-sm text-foreground/85 leading-relaxed"
                  >
                    <span className="font-mono text-accent shrink-0">{String(i + 1).padStart(2, "0")}</span>
                    {d}
                  </li>
                ))}
              </motion.ul>
            </div>
          </div>
        </section>

        {/* Cases */}
        <section className="py-24 lg:py-32 bg-surface-subtle">
          <div className="container">
            <motion.div {...fadeUp} transition={{ duration: 0.5 }} className="text-center mb-16">
              <Tag>Cases de e-commerce</Tag>
              <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-semibold text-foreground mb-4 tracking-tight">
                Print da tela, <span className="text-gradient-aurora">não da promessa</span>
              </h2>
            </motion.div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {cases.map((src, i) => (
                <motion.div
                  key={src}
                  {...fadeUp}
                  transition={{ duration: 0.5, delay: i * 0.08 }}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-2.5"
                >
                  <div className="rounded-xl overflow-hidden ring-1 ring-white/5 bg-black/40 aspect-[16/10] flex items-center justify-center">
                    <img src={src} alt="Case de e-commerce" className="w-full h-full object-contain" loading="lazy" />
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA final */}
        <section className="relative py-24 lg:py-32 section-gradient grain overflow-hidden">
          <div className="absolute inset-0 overflow-hidden">
            <div className="absolute top-10 left-1/4 w-96 h-96 bg-accent/10 rounded-full blur-[100px]" />
          </div>
          <div className="container relative z-10">
            <motion.div {...fadeUp} transition={{ duration: 0.6 }} className="max-w-2xl mx-auto text-center">
              <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-semibold text-foreground mb-4 tracking-tight">
                Quer ver a <span className="text-gradient-aurora">receita real</span> da sua loja?
              </h2>
              <p className="text-lg text-muted-foreground max-w-xl mx-auto mb-10">
                Me chama no WhatsApp: olho suas contas, mostro o que dá pra implementar e como fica a rotina na sua
                loja.
              </p>
              <CtaButton />
              <p className="text-xs text-muted-foreground text-center mt-4">
                Sem compromisso • Resposta em até 1 dia útil
              </p>
            </motion.div>
          </div>
        </section>
      </main>
      <Footer />
      <WhatsAppButton />
    </div>
  );
};

export default Ecommerce;
