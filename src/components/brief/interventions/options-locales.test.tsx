import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../../messages/en.json";
import es from "../../../../messages/es.json";
import mn from "../../../../messages/mn.json";
import type { EvidenceNames } from "@/lib/brief/interventions/evidence";
import { optionFixture } from "@/lib/brief/interventions/test-fixture";
import { parseInterventionsFile, type InterventionsFile } from "@/lib/brief/interventions/types";
import { defaultSelection } from "@/lib/brief/selection";
import type { BriefSource } from "@/lib/brief/source";
import { BriefApp } from "../brief-app";

// The recommendations on a page in Spanish or Mongolian: a translated list
// (python/scripts/translate_interventions.py) whose evidence blocks keep
// their English figures, named on the page as the brief names them there.
vi.mock("@/lib/analytics/client", () => ({ track: vi.fn() }));
vi.mock("./send-decision", () => ({ sendDecision: vi.fn(async () => undefined) }));
HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

const IDS = ["A1", "A2", "B1", "B2"];
const SOURCE: BriefSource = {
  countryId: "testland",
  countryName: "Testland",
  commitments: IDS.map((id) => ({ id, doc: id[0], label: `Label ${id}`, text: `Text of ${id}` })),
  documents: ["A", "B"].map((id) => ({
    id,
    code: id,
    name: `Document ${id}`,
    full: `Document ${id}`,
    color: "#0468b1",
    count: 2,
    defaultOn: true,
  })),
  // A1~B1 aligned, A2~B2 a potential misalignment.
  comparisons: [0, 2, 0, 0, 1, 3, 4, 1],
  lenses: [],
  themes: null,
  model: null,
  options: true,
};

const FILE = parseInterventionsFile({
  schema: 1,
  status: "ok",
  builtAt: "2026-11-20T12:00:00Z",
  options: [
    optionFixture({
      id: "pair00000001",
      title: "Revisar A2 y B2 / A2 ба B2-ыг хянах",
      evidence: [{ type: "pair", ids: ["A2__B2"] }, { type: "nationalTarget", ids: ["NT01"] }],
      quote: { row: "NT01", text: "Capacity is thin.", translation: "Чадавх сул байна." },
    }),
    optionFixture({
      id: "spend0000001",
      contentHash: "c0ffee000011",
      kind: "funding_pathway",
      area: "finance",
      title: "Mapear cómo se financian las metas de uso sostenible",
      evidence: [{ type: "areaSpending", ids: ["spend:g9"] }],
      basis: {
        type: "spending", lens: "globe", area: "g9", areaName: "Sustainable use",
        targets: 2, placed: 4, targetShare: 0.5, spendShare: 0.02, years: [2020, 2021],
      },
    }),
    optionFixture({
      id: "cover0000001",
      contentHash: "c0ffee000012",
      horizon: "next_revision",
      title: "Considerar el acceso a la justicia en las próximas revisiones",
      evidence: [{ type: "lensCoverage", ids: ["coverage:hr"] }],
      basis: {
        type: "coverage", lens: "hr", engaged: 1, total: 4,
        themes: [
          { id: "hr_a", name: "Access to justice", targets: 0 },
          { id: "hr_b", name: "Gender equality", targets: 1 },
          { id: "hr_c", name: "Environmental Human Rights Defenders", targets: 0 },
        ],
      },
    }),
  ],
})!;

const NAMES: EvidenceNames = {
  pairs: { A2__B2: { a: "A2", b: "B2", level: "flagged" } },
  items: {},
  rows: { NT01: { number: "1", target: "A1", text: "National target one." } },
  docPairs: {},
  areas: {},
  // hr_c has no name in the brief's lens: its English name stands.
  categories: { g9: "Uso sostenible", hr_a: "Acceso a la justicia", hr_b: "Igualdad de género" },
};

const MESSAGES = { en, es, mn };

function renderBrief(locale: "en" | "es" | "mn", file: InterventionsFile = FILE) {
  return render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      <BriefApp
        source={SOURCE}
        initialSelection={defaultSelection(SOURCE)}
        preparedOn="2026-11-20T10:00:00.000Z"
        interventions={{ file, names: NAMES }}
      />
    </NextIntlClientProvider>,
  );
}

const step = () => document.querySelector('[data-step="options"]') as HTMLElement;
function openOption(title: RegExp) {
  const row = within(step())
    .getAllByTestId("hub-option-row")
    .find((li) => title.test(li.textContent ?? ""))!;
  fireEvent.click(within(row).getByRole("button"));
  return screen.getByRole("dialog");
}

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => cleanup());

describe("the recommendations on a page in another language", () => {
  it("are listed on the Spanish and the Mongolian page", () => {
    renderBrief("es");
    expect(within(step()).getAllByTestId("hub-option-row")).toHaveLength(3);
    cleanup();
    renderBrief("mn");
    expect(within(step()).getAllByTestId("hub-option-row")).toHaveLength(3);
  });

  it("name a spending block's thematic area as the brief does in that language", () => {
    renderBrief("es");
    const block = within(openOption(/uso sostenible/)).getByTestId("option-basis");
    expect(within(block).getByText("Uso sostenible")).toBeInTheDocument();
    expect(block.textContent).not.toMatch(/Sustainable use/);
  });

  it("name the human rights themes as the brief does, the English name where it has none", () => {
    renderBrief("es");
    const block = within(openOption(/acceso a la justicia/)).getByTestId("option-basis");
    expect([...block.querySelectorAll(".sp-area-name")].map((n) => n.textContent)).toEqual([
      "Acceso a la justicia",
      "Igualdad de género",
      "Environmental Human Rights Defenders",
    ]);
  });

  it("quote a report written in English as it stands, its Mongolian translation beneath", () => {
    renderBrief("mn");
    const quote = within(openOption(/A2 ба B2/)).getByTestId("option-clash").querySelector("figure") as HTMLElement;
    expect(quote.querySelector("blockquote")).toHaveTextContent("Capacity is thin.");
    expect(quote.querySelector(".iv-quote-translation")).toHaveTextContent("Орчуулга: Чадавх сул байна.");
    expect(quote.querySelector(".iv-quote-original")).toBeNull();
  });

  it("show no translation beneath a quote on the English page", () => {
    renderBrief("en");
    const quote = within(openOption(/A2 ба B2/)).getByTestId("option-clash").querySelector("figure") as HTMLElement;
    expect(quote.querySelector("blockquote")).toHaveTextContent("Capacity is thin.");
    expect(quote.querySelector(".iv-quote-translation")).toBeNull();
  });
});
