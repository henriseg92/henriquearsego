import { describe, expect, it } from "vitest";
import { describeClick, trafficSource } from "@/lib/analytics";

describe("trafficSource", () => {
  it("prioriza UTM, depois o id de clique do anúncio, depois a referência", () => {
    expect(trafficSource("?utm_source=google&utm_medium=cpc&utm_campaign=local&gclid=1", "", "x.com")).toEqual({
      source: "google / cpc",
      campaign: "local",
    });
    expect(trafficSource("?gclid=abc", "https://www.google.com/", "x.com").source).toBe("google / cpc");
    expect(trafficSource("", "https://www.google.com.br/", "x.com").source).toBe("google");
    expect(trafficSource("", "https://l.instagram.com/?u=1", "x.com").source).toBe("instagram.com");
  });

  it("trata o próprio site e a falta de referência como acesso direto", () => {
    expect(trafficSource("", "https://www.x.com/", "x.com").source).toBe("direto");
    expect(trafficSource("", "", "x.com").source).toBe("direto");
  });
});

describe("describeClick", () => {
  const click = (html: string, selector: string) => {
    document.body.innerHTML = html;
    return describeClick(document.querySelector(selector)!);
  };

  it("identifica o WhatsApp pelo link, mesmo clicando no ícone de dentro", () => {
    expect(
      click('<div data-section="hero"><a href="https://wa.me/55"><span>Chamar</span> <i></i></a></div>', "i"),
    ).toEqual({ kind: "whatsapp", label: "Chamar", section: "hero" });
  });

  it("registra clique em texto que não é link e ignora área vazia", () => {
    expect(click("<footer><span>Termos de Uso</span></footer>", "span")).toEqual({
      kind: "other",
      label: "Termos de Uso",
      section: "rodape",
    });
    expect(click('<div id="x"></div>', "#x")).toBeNull();
  });
});
