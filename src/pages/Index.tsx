import type { ReactNode } from "react";
import Header from "@/components/0Header";
import HeroSection from "@/components/1HeroSection";
import SpecialistSection from "@/components/5HenriqueArsego";
import BentoGrid from "@/components/2DiferenciaisTecnicos";
import Verticals from "@/components/Verticals";
import ProcessTimeline from "@/components/4Metodologia";
import EcosystemFunnel from "@/components/FluxoMidias";
import TestimonialsSection from "@/components/TestimonialsSection";
import Cases from "@/components/Cases";
import ContactFormSection from "@/components/ContactFormSection";
import Footer from "@/components/Footer";
import WhatsAppButton from "@/components/WhatsAppButton";
import type { SectionId } from "@/lib/analytics";

/** Marca a seção para o painel de acessos (/admin). */
const Section = ({ id, children }: { id: SectionId; children: ReactNode }) => <div data-section={id}>{children}</div>;

const Index = () => {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main>
        <Section id="hero">
          <HeroSection />
        </Section>
        <Section id="especialista">
          <SpecialistSection />
        </Section>
        <Section id="diferenciais">
          <BentoGrid />
        </Section>
        <Section id="segmentos">
          <Verticals />
        </Section>
        <Section id="metodologia">
          <ProcessTimeline />
        </Section>
        <Section id="canais">
          <EcosystemFunnel />
        </Section>
        <Section id="depoimentos">
          <TestimonialsSection />
        </Section>
        <Section id="cases">
          <Cases />
        </Section>
        <Section id="contato">
          <ContactFormSection />
        </Section>
      </main>
      <Footer />
      <WhatsAppButton />
    </div>
  );
};

export default Index;
