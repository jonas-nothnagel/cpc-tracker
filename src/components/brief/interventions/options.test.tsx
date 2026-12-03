import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../../messages/en.json";
import type { EvidenceNames } from "@/lib/brief/interventions/evidence";
import { storageKey } from "@/lib/brief/interventions/state";
import { optionFixture } from "@/lib/brief/interventions/test-fixture";
import { parseInterventionsFile } from "@/lib/brief/interventions/types";
import { defaultSelection } from "@/lib/brief/selection";
import type { BriefSource } from "@/lib/brief/source";
import { BriefApp } from "../brief-app";
import { sendDecision } from "./send-decision";

vi.mock("@/lib/analytics/client", () => ({ track: vi.fn() }));
// What reaches the feedback ledger is built and checked in
// lib/brief/interventions/feedback.test.ts; here, what the brief asks to send.
vi.mock("./send-decision", () => ({ sendDecision: vi.fn(async () => undefined) }));
HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

// Three documents; potential misalignments (level 4): A2~B2, A3~C1, A3~C2, C2~B2.
const IDS = ["A1", "A2", "A3", "B1", "B2", "C1", "C2"];
const I = Object.fromEntries(IDS.map((id, i) => [id, i]));
const ROWS: [string, string, number][] = [
  ["A1", "B1", 0],
  ["A2", "B2", 4],
  ["A3", "B1", 3],
  ["A1", "C1", 0],
  ["A3", "C1", 4],
  ["A3", "C2", 4],
  ["B1", "C1", 2],
  ["C2", "B2", 4],
];
const SOURCE: BriefSource = {
  countryId: "testland",
  countryName: "Testland",
  commitments: IDS.map((id) => ({ id, doc: id[0], label: `Label ${id}`, text: `Text of ${id}` })),
  documents: ["A", "B", "C"].map((id) => ({
    id,
    code: id,
    name: `Document ${id}`,
    full: `Document ${id} (full name)`,
    color: "#0468b1",
    count: IDS.filter((c) => c[0] === id).length,
    defaultOn: true,
  })),
  comparisons: ROWS.flatMap(([a, b, level]) => [I[a], I[b], level, level === 4 ? 1 : 0]),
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
      id: "opt000000001",
      kind: "coordination",
      title: "Explore joint siting criteria for A3 and C1",
      intervention: "Consider a joint siting review between A3 and C1 before works are sited.",
      reasoning: "A3__C1 is read as a potential misalignment over land. NT01 states that planning is fragmented.",
      checkFirst: "Whether the land under A3 overlaps areas under C1.",
      evidence: [{ type: "pair", ids: ["A3__C1"] }, { type: "nationalTarget", ids: ["NT01"] }],
      quote: { row: "NT01", text: "La planificación está fragmentada.", textEn: "Planning is fragmented." },
    }),
    optionFixture({
      id: "opt000000002",
      contentHash: "c0ffee000002",
      kind: "funding_pathway",
      area: "finance",
      title: "Review the forest line against B2",
      intervention: "Consider reviewing BER_1 against B2.",
      evidence: [{ type: "pair", ids: ["BER_1__B2"] }],
    }),
    optionFixture({
      id: "opt000000003",
      contentHash: "c0ffee000003",
      kind: "policy_adjustment",
      horizon: "next_revision",
      title: "Explore how A2 and B2 meet at the next revision",
      evidence: [{ type: "pair", ids: ["A2__B2"] }],
      quote: { row: "NT01", text: "Capacity is thin." },
    }),
  ],
})!;
const NAMES: EvidenceNames = {
  pairs: {
    A3__C1: { a: "A3", b: "C1", level: "flagged" },
    A2__B2: { a: "A2", b: "B2", level: "flagged" },
    BER_1__B2: { a: "B2", b: "BER_1", level: "high" },
  },
  items: { BER_1: { label: "101 Forests", kind: "budget" } },
  rows: { NT01: { number: "1", target: "A1", text: "National target one." } },
  docPairs: {},
  areas: {},
  contracts: { A3__C1: ["k1", "k2", "k3"] },
};
const KEY = storageKey("testland", "default");
const saved = { fetch: globalThis.fetch, print: window.print };

beforeEach(() => {
  vi.mocked(sendDecision).mockClear();
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  window.print = vi.fn();
  globalThis.fetch = vi.fn(async () => ({ ok: false, json: async () => ({}) })) as never;
});

afterEach(() => {
  cleanup();
  // A test that opens the brief from a link leaves its query behind.
  window.history.replaceState(null, "", "/");
  globalThis.fetch = saved.fetch;
  window.print = saved.print;
  delete document.documentElement.dataset.printOptions;
});

function renderBrief(source: BriefSource = SOURCE) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <BriefApp
        source={source}
        initialSelection={defaultSelection(source)}
        preparedOn="2026-11-20T10:00:00.000Z"
        interventions={{ file: FILE, names: NAMES }}
      />
    </NextIntlClientProvider>,
  );
}

const optionsStep = () => document.querySelector('[data-step="options"]') as HTMLElement;
const row = (title: RegExp) =>
  within(optionsStep())
    .getAllByTestId("hub-option-row")
    .find((li) => title.test(li.textContent ?? ""))!;
const openOption = (title: RegExp) => fireEvent.click(within(row(title)).getByRole("button"));
const dialog = () => screen.getByRole("dialog");

describe("policy intervention options in the brief", () => {
  it("closes the brief: after its last section, outside the overview", () => {
    renderBrief();
    const hub = screen.getByTestId("brief-hub");
    expect(hub.contains(optionsStep())).toBe(false);
    const sections = [...screen.getByTestId("brief-flow").querySelectorAll(".brief-flow-section")];
    expect(sections.at(-1)?.id).toBe("brief-flow-options");
    expect(sections.at(-1)?.contains(optionsStep())).toBe(true);
    expect(within(optionsStep()).getByRole("heading", { level: 2, name: "Recommendations" })).toBeInTheDocument();
  });

  it("follows the reader's order of sections", () => {
    // A link made before the recommendations closed the brief, with them in the middle.
    window.history.replaceState(null, "", "/testland/brief?sections=overall,options,areas");
    renderBrief({
      ...SOURCE,
      lenses: [{ id: "globe", taxonomyType: "globe", categories: [{ id: "g1", name: "Protected areas" }], primary: { A1: "g1" } }],
    });
    const options = document.getElementById("brief-flow-options")!;
    const areas = document.getElementById("brief-flow-areas")!;
    expect(options.contains(optionsStep())).toBe(true);
    expect(options.compareDocumentPosition(areas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens on how much of the brief's potential misalignment the options' targets carry", () => {
    renderBrief();
    // Targets acted on: A3, C1, A1 (its report row), B2, A2. They take part in all four.
    expect(within(optionsStep()).getByTestId("hub-options-headline")).toHaveTextContent(
      "3 recommendations for the 5 targets that take part in 100% of the 4 potential misalignments.",
    );
    expect(within(optionsStep()).getByText("Recommendations drafted by AI for expert review, 20 November 2026")).toBeInTheDocument();
  });

  it("tables the options by kind, a column per document they rest on, a dot where each rests", () => {
    renderBrief();
    const step = optionsStep();
    expect([...step.querySelectorAll("thead .iv-col")].map((th) => th.textContent)).toEqual(["A", "B", "C", "Budget lines"]);
    // Full names on hover: the columns carry codes.
    expect(step.querySelector("thead .iv-col")).toHaveAttribute("title", "Document A");
    const groups = [...step.querySelectorAll("tbody")].map((g) => ({
      title: g.querySelector(".iv-group")?.textContent,
      rows: g.querySelectorAll('[data-testid="hub-option-row"]').length,
    }));
    expect(groups).toEqual([
      { title: "Rules and criteria", rows: 1 },
      { title: "Joint planning", rows: 1 },
      { title: "Funding", rows: 1 },
    ]);
    const dots = (title: RegExp) => [...row(title).querySelectorAll(".iv-dot")].map((d) => d.textContent);
    expect(dots(/joint siting/)).toEqual(["Document A", "Document C"]);
    expect(dots(/forest line/)).toEqual(["Document B", "Budget lines"]);
    expect(row(/joint siting/).querySelector(".iv-count")).toHaveTextContent(/^2$/);
    // The documents in words, for screens too narrow for the columns.
    expect(row(/joint siting/).querySelector(".iv-docline")).toHaveTextContent("A ↔ C");
    // No meaning lines, no tags on the rows.
    expect(step).not.toHaveTextContent(/Changes to the rules|Can start now|At a document's next revision/);
  });

  it("fades the options that do not rest on the document pointed at", () => {
    renderBrief();
    fireEvent.pointerEnter(optionsStep().querySelector("thead .iv-col")!);
    expect(row(/joint siting/)).not.toHaveAttribute("data-faded");
    expect(row(/forest line/)).toHaveAttribute("data-faded", "true");
    fireEvent.pointerLeave(optionsStep().querySelector("thead .iv-col")!);
    expect(row(/forest line/)).not.toHaveAttribute("data-faded");
  });

  it("lists an option while every document it rests on is shown, the headline with it", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BriefApp
          source={SOURCE}
          initialSelection={{ ...defaultSelection(SOURCE), docs: ["A", "B"] }}
          preparedOn="2026-11-20T10:00:00.000Z"
          interventions={{ file: FILE, names: NAMES }}
        />
      </NextIntlClientProvider>,
    );
    expect(within(optionsStep()).queryAllByTestId("hub-option-row")).toHaveLength(2);
    expect(within(optionsStep()).queryByText(/joint siting/)).toBeNull();
    expect([...optionsStep().querySelectorAll("thead .iv-col")].map((th) => th.textContent)).toEqual(["A", "B", "Budget lines"]);
    expect(within(optionsStep()).getByTestId("hub-options-headline")).toHaveTextContent(
      "2 recommendations for the 2 targets that take part in 100% of the 1 potential misalignment.",
    );
  });

  it("opens an option in the brief's panel: where it acts, the AI's text, the evidence by name", () => {
    renderBrief();
    openOption(/joint siting/);
    const panel = dialog();
    expect(panel).toHaveAccessibleName("Recommendation: Explore joint siting criteria for A3 and C1");
    // The kind alone; the horizon only where the option waits for a revision.
    expect(panel.querySelector(".brief-panel-context")).toHaveTextContent(/^Joint planning$/);
    for (const label of ["What to do", "Why", "Check first"]) {
      expect(within(panel).getByRole("heading", { level: 3, name: label })).toBeInTheDocument();
    }
    expect(within(panel).getByText("2 potential misalignments · 3 public contracts · national target 1")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "A3 and C1" })).toBeInTheDocument();
    // No AI label leads the text; one note closes it.
    expect(within(panel).queryByText(/AI-drafted option/)).toBeNull();
    expect(
      within(panel).getByText(
        "Suggested by AI, with medium confidence, from the evidence above. A second AI reading found it supported by that evidence. For expert review.",
      ),
    ).toBeInTheDocument();
    // The reader decides after reading: the shortlist comes last.
    const decide = panel.querySelector(".iv-decide")!;
    const sources = panel.querySelector(".iv-evidence")!;
    expect(sources.compareDocumentPosition(decide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens with the targets the option sets apart, the contracts behind both and the report's own words", () => {
    renderBrief();
    openOption(/joint siting/);
    const clash = within(dialog()).getByTestId("option-clash");
    const sides = [...clash.querySelectorAll(".iv-clash-side")].map((side) =>
      [...side.querySelectorAll(".iv-clash-doc")].map((doc) => [
        doc.querySelector(".iv-clash-doc-name")?.textContent,
        [...doc.querySelectorAll(".iv-clash-text")].map((t) => t.textContent),
      ]),
    );
    expect(sides).toEqual([[["Document A", ["Text of A3"]]], [["Document C", ["Text of C1"]]]]);
    expect(within(clash).getByText("1 potential misalignment between them")).toBeInTheDocument();
    expect(within(clash).getByText("3 public contracts support targets on both sides")).toBeInTheDocument();
    const quote = clash.querySelector("figure") as HTMLElement;
    // A report written in another language: its English translation leads,
    // the report's own words follow.
    expect(quote.querySelector("blockquote")).toHaveTextContent("Planning is fragmented.");
    expect(quote.querySelector(".iv-quote-original")).toHaveTextContent(
      "The report's own wording: La planificación está fragmentada.",
    );
    expect(within(quote).getByRole("button", { name: "7th National Report, national target 1" })).toBeInTheDocument();
    // Each target opens in full.
    fireEvent.click(within(clash).getByRole("button", { name: /Text of A3/ }));
    expect(dialog()).not.toHaveAccessibleName(/Recommendation:/);
  });

  it("quotes a report written in English as it stands, with nothing beneath", () => {
    renderBrief();
    openOption(/next revision/);
    const quote = within(dialog()).getByTestId("option-clash").querySelector("figure") as HTMLElement;
    expect(quote.querySelector("blockquote")).toHaveTextContent("Capacity is thin.");
    expect(quote.querySelector(".iv-quote-original")).toBeNull();
  });

  it("selects and ranks options from their panels, and marks their priority in the step", () => {
    renderBrief();
    openOption(/forest line/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add to shortlist" }));
    expect(within(dialog()).getByText("On your shortlist, priority 1 of 1")).toBeInTheDocument();
    openOption(/joint siting/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add to shortlist" }));
    expect(within(dialog()).getByText("On your shortlist, priority 2 of 2")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Move up" }));
    expect(within(dialog()).getByText("On your shortlist, priority 1 of 2")).toBeInTheDocument();
    expect(row(/joint siting/).querySelector(".iv-priority")).toHaveTextContent("Priority 1");
    expect(row(/forest line/).querySelector(".iv-priority")).toHaveTextContent("Priority 2");
    expect(within(optionsStep()).getByText("Your shortlist: 2 recommendations")).toBeInTheDocument();
    expect(vi.mocked(sendDecision).mock.calls.map(([a]) => [a.option.id, a.decision, a.rank])).toEqual([
      ["opt000000002", "selected", 1],
      ["opt000000001", "selected", 2],
      ["opt000000001", "selected", 1],
    ]);
  });

  it("keeps the reader's analysis in this browser, never in what it sends", () => {
    const first = renderBrief();
    openOption(/joint siting/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add to shortlist" }));
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Your analysis" }), {
      target: { value: "Needs the land agency's view." },
    });
    expect(JSON.parse(localStorage.getItem(KEY)!).notes).toEqual({ opt000000001: "Needs the land agency's view." });
    expect(JSON.stringify(vi.mocked(sendDecision).mock.calls)).not.toContain("land agency");
    first.unmount();
    renderBrief();
    expect(row(/joint siting/).querySelector(".iv-priority")).toHaveTextContent("Priority 1");
  });

  it("marks an option as not a priority and brings it back", () => {
    renderBrief();
    openOption(/next revision/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Not a priority" }));
    expect(row(/next revision/).querySelector(".iv-row-state")).toHaveTextContent(/^Not a priority$/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Bring back" }));
    expect(within(dialog()).getByRole("button", { name: "Add to shortlist" })).toBeInTheDocument();
  });

  it("steps from an option into its evidence and back", () => {
    renderBrief();
    openOption(/joint siting/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "A3 and C1" }));
    expect(dialog()).not.toHaveAccessibleName(/Recommendation:/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Go back" }));
    expect(dialog()).toHaveAccessibleName("Recommendation: Explore joint siting criteria for A3 and C1");
  });

  it("prints the shortlist on its own, in its order, with the analysis", () => {
    renderBrief();
    openOption(/joint siting/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add to shortlist" }));
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Your analysis" }), { target: { value: "Raise in March." } });
    const sheet = document.querySelector(".iv-sheet") as HTMLElement;
    expect(within(sheet).getByText("Shortlisted recommendations")).toBeInTheDocument();
    expect(within(sheet).getByText("Priority 1 · Joint planning")).toBeInTheDocument();
    expect(within(sheet).getByText("Raise in March.")).toBeInTheDocument();
    fireEvent.click(within(optionsStep()).getByRole("button", { name: "Print the shortlist" }));
    expect(window.print).toHaveBeenCalled();
    expect(document.documentElement.dataset.printOptions).toBe("true");
    window.dispatchEvent(new Event("afterprint"));
    expect(document.documentElement.dataset.printOptions).toBeUndefined();
  });

  it("shows no options where the country has none", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BriefApp
          source={{ ...SOURCE, options: false }}
          initialSelection={defaultSelection({ ...SOURCE, options: false })}
          preparedOn="2026-11-20T10:00:00.000Z"
        />
      </NextIntlClientProvider>,
    );
    expect(optionsStep()).toBeNull();
    expect(document.getElementById("brief-flow-options")).toBeNull();
    expect(document.querySelector(".iv-sheet")).toBeNull();
  });
});

// Two recommendations resting on evidence blocks (prompt version 6): the
// spending table and the human rights themes, with their figures as `basis`.
const SPEND_BASIS = {
  type: "spending", lens: "globe", area: "g9", areaName: "Sustainable use", targets: 93, placed: 250,
  targetShare: 0.372, spendShare: 0.0212, years: [2020, 2021],
};
const COVER_BASIS = {
  type: "coverage", lens: "hr", engaged: 51, total: 250,
  themes: [
    { id: "hr_a", name: "Access to justice", targets: 0 },
    { id: "hr_b", name: "Gender equality", targets: 10 },
    { id: "hr_c", name: "Environmental Human Rights Defenders", targets: 0 },
  ],
};
const WITH_BLOCKS = parseInterventionsFile({
  schema: 1,
  status: "ok",
  builtAt: "2026-11-20T12:00:00Z",
  options: [
    ...FILE.options,
    optionFixture({
      id: "spend0000001", contentHash: "c0ffee000011", kind: "funding_pathway", area: "finance",
      title: "Review how sustainable use targets are financed",
      evidence: [{ type: "areaSpending", ids: ["spend:g9"] }], basis: SPEND_BASIS,
    }),
    optionFixture({
      id: "cover0000001", contentHash: "c0ffee000012", horizon: "next_revision",
      title: "Consider access to justice at the next revisions",
      evidence: [{ type: "lensCoverage", ids: ["coverage:hr"] }], basis: COVER_BASIS,
    }),
  ],
})!;

function renderBlocks() {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <BriefApp
        source={SOURCE}
        initialSelection={defaultSelection(SOURCE)}
        preparedOn="2026-11-20T10:00:00.000Z"
        interventions={{ file: WITH_BLOCKS, names: NAMES }}
      />
    </NextIntlClientProvider>,
  );
}

describe("recommendations resting on the spending table and the human rights themes", () => {
  it("are listed under their kinds with no count of potential misalignments", () => {
    renderBlocks();
    const spend = row(/sustainable use targets are financed/);
    const cover = row(/access to justice/);
    expect(spend.closest("tbody")?.querySelector(".iv-group")?.textContent).toBe("Funding");
    expect(cover.closest("tbody")?.querySelector(".iv-group")?.textContent).toBe("Rules and criteria");
    expect(spend.querySelector(".iv-count")?.textContent).toBe("");
    expect(cover.querySelector(".iv-count")?.textContent).toBe("");
  });

  it("marks the spending one under budget lines and the other under no document", () => {
    renderBlocks();
    const dots = (r: HTMLElement) => [...r.querySelectorAll(".iv-dot")].map((d) => d.textContent);
    expect(dots(row(/sustainable use targets are financed/))).toEqual(["Budget lines"]);
    expect(dots(row(/access to justice/))).toEqual([]);
  });

  it("are named in the headline after the others", () => {
    renderBlocks();
    expect(within(optionsStep()).getByTestId("hub-options-headline")).toHaveTextContent(
      "3 recommendations for the 5 targets that take part in 100% of the 4 potential misalignments, and 2 more from the reviewed spending and the human rights themes.",
    );
  });

  it("leave with a document switched off, the headline's clause with them", () => {
    window.history.replaceState(null, "", "/testland/brief?docs=A,C");
    renderBlocks();
    expect(within(optionsStep()).queryAllByTestId("hub-option-row").some((r) => /access to justice/.test(r.textContent ?? ""))).toBe(false);
    expect(within(optionsStep()).getByTestId("hub-options-headline").textContent).not.toMatch(/more from/);
  });

  it("open on the area's two shares, as the spending section draws them", () => {
    renderBlocks();
    openOption(/sustainable use targets are financed/);
    const block = within(dialog()).getByTestId("option-basis");
    expect(within(block).getByText("Sustainable use")).toBeInTheDocument();
    expect(within(block).getByText("37%")).toBeInTheDocument();
    expect(within(block).getByText("2%")).toBeInTheDocument();
    expect(within(block).getByText("Share of the reviewed biodiversity spending")).toBeInTheDocument();
    // No figures line: it acts on no target pair, so never "0 potential misalignments".
    expect(dialog().querySelector(".brief-panel-sub")).toBeNull();
    expect(dialog().textContent).not.toMatch(/\b0 potential misalignments/);
  });

  it("open on every theme with its count of targets", () => {
    renderBlocks();
    openOption(/access to justice/);
    const block = within(dialog()).getByTestId("option-basis");
    const themes = [...block.querySelectorAll(".sp-area")].map(
      (li) => `${li.querySelector(".sp-area-name")?.textContent} ${li.querySelector(".sp-pct")?.textContent}`,
    );
    expect(themes).toEqual(["Access to justice 0", "Gender equality 10", "Environmental Human Rights Defenders 0"]);
    expect(dialog().querySelector(".brief-panel-sub")).toBeNull();
  });

  it("can be shortlisted and printed like the others, without a count of potential misalignments", () => {
    renderBlocks();
    openOption(/sustainable use targets are financed/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add to shortlist" }));
    const sheet = document.querySelector(".iv-sheet") as HTMLElement;
    expect(within(sheet).getByText("Priority 1 · Funding")).toBeInTheDocument();
    expect(within(sheet).getByText("Review how sustainable use targets are financed")).toBeInTheDocument();
    expect(sheet.querySelector(".iv-sheet-figures")).toBeNull();
    expect(sheet.textContent).not.toMatch(/\b0 potential misalignments/);
  });
});

// A reader's own priorities: a title and a text, ranked on the shortlist with
// the recommendations, kept in this browser and never sent.
describe("a reader's own priorities", () => {
  const addButton = () => within(optionsStep()).getByRole("button", { name: "Add a priority" });
  const ownRows = () => within(optionsStep()).queryAllByTestId("hub-own-row");
  const write = (title: string, text: string) => {
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Title" }), { target: { value: title } });
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Description" }), { target: { value: text } });
  };
  const shortlist = (title: RegExp) => {
    openOption(title);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add to shortlist" }));
  };

  it("offers to add a priority before anything is shortlisted", () => {
    renderBrief();
    expect(addButton()).toBeInTheDocument();
    expect(within(optionsStep()).queryByRole("button", { name: "Print the shortlist" })).toBeNull();
  });

  it("opens a new priority in the panel, last on the shortlist", () => {
    renderBrief();
    fireEvent.click(addButton());
    expect(dialog()).toHaveAccessibleName("Added by the reader: Add a priority");
    write("Fund the dry-land pilots", "Start in two provinces.");
    expect(dialog()).toHaveAccessibleName("Added by the reader: Fund the dry-land pilots");
    expect(within(dialog()).getByText("On your shortlist, priority 1 of 1")).toBeInTheDocument();
    const [own] = ownRows();
    expect(own.closest("tbody")?.querySelector(".iv-group")?.textContent).toBe("Added by the reader");
    // The table's last group, after every kind of recommendation.
    expect(own.closest("tbody")).toBe([...optionsStep().querySelectorAll("tbody")].at(-1));
    expect(own).toHaveTextContent("Fund the dry-land pilots");
    expect(own.querySelector(".iv-priority")).toHaveTextContent("Priority 1");
    expect(own.querySelector(".iv-dot")).toBeNull();
    expect(own.querySelector(".iv-count")?.textContent).toBe("");
    expect(own.querySelector(".iv-n")?.textContent).toBe("");
    expect(within(optionsStep()).getByText("Your shortlist: 1 priority")).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.own).toEqual([{ id: expect.stringMatching(/^own:/), title: "Fund the dry-land pilots", text: "Start in two provinces." }]);
    expect(stored.selected).toEqual([stored.own[0].id]);
  });

  it("ranks and moves with the recommendations", () => {
    renderBrief();
    shortlist(/joint siting/);
    fireEvent.click(addButton());
    write("Fund the dry-land pilots", "");
    expect(within(dialog()).getByText("On your shortlist, priority 2 of 2")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Move up" }));
    expect(within(dialog()).getByText("On your shortlist, priority 1 of 2")).toBeInTheDocument();
    expect(ownRows()[0].querySelector(".iv-priority")).toHaveTextContent("Priority 1");
    expect(row(/joint siting/).querySelector(".iv-priority")).toHaveTextContent("Priority 2");
    expect(within(optionsStep()).getByText("Your shortlist: 2 priorities")).toBeInTheDocument();
  });

  it("opens again from its row", () => {
    renderBrief();
    fireEvent.click(addButton());
    write("Fund the dry-land pilots", "Start in two provinces.");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    fireEvent.click(within(ownRows()[0]).getByRole("button"));
    expect(within(dialog()).getByRole("textbox", { name: "Description" })).toHaveValue("Start in two provinces.");
  });

  it("drops an own priority left empty", () => {
    renderBrief();
    fireEvent.click(addButton());
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    expect(ownRows()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(KEY)!).selected).toEqual([]);
  });

  it("deletes one and leaves the others' order", () => {
    renderBrief();
    shortlist(/joint siting/);
    shortlist(/forest line/);
    fireEvent.click(addButton());
    write("Fund the dry-land pilots", "");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Move up" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(ownRows()).toEqual([]);
    expect(row(/joint siting/).querySelector(".iv-priority")).toHaveTextContent("Priority 1");
    expect(row(/forest line/).querySelector(".iv-priority")).toHaveTextContent("Priority 2");
  });

  it("sends nothing about it", () => {
    renderBrief();
    fireEvent.click(addButton());
    write("Fund the dry-land pilots", "Start in two provinces.");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    shortlist(/joint siting/);
    vi.mocked(sendDecision).mockClear();
    fireEvent.click(within(ownRows()[0]).getByRole("button"));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Move down" }));
    write("Fund the pilots", "Changed.");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));
    expect(sendDecision).not.toHaveBeenCalled();
    const calls = vi.mocked(globalThis.fetch).mock.calls.map(([url]) => String(url));
    expect(calls.some((url) => url.includes("/api/feedback"))).toBe(false);
  });

  it("does not change the headline", () => {
    renderBrief();
    const before = within(optionsStep()).getByTestId("hub-options-headline").textContent;
    fireEvent.click(addButton());
    write("Fund the dry-land pilots", "");
    expect(within(optionsStep()).getByTestId("hub-options-headline").textContent).toBe(before);
  });

  it("shows own priorities when no recommendation is shown", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        v: 1, selected: ["own:1"], setAside: [], notes: {}, seen: {}, orphans: [],
        own: [{ id: "own:1", title: "Fund the dry-land pilots", text: "" }],
      }),
    );
    // No recommendation rests only on C and a fourth document, D.
    const withD: BriefSource = {
      ...SOURCE,
      commitments: [...SOURCE.commitments, { id: "D1", doc: "D", label: "Label D1", text: "Text of D1" }],
      documents: [...SOURCE.documents, { ...SOURCE.documents[0], id: "D", code: "D", name: "Document D", full: "Document D", count: 1 }],
    };
    window.history.replaceState(null, "", "/testland/brief?docs=C,D");
    renderBrief(withD);
    expect(within(optionsStep()).getByText("No recommendation rests only on the documents shown.")).toBeInTheDocument();
    expect(within(optionsStep()).queryAllByTestId("hub-option-row")).toEqual([]);
    expect(ownRows()[0]).toHaveTextContent("Fund the dry-land pilots");
  });

  it("has its strings in every language", async () => {
    const es = (await import("../../../../messages/es.json")).default;
    const mn = (await import("../../../../messages/mn.json")).default;
    const args = (s: string) => [...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort();
    const own = en.brief.interventions.own as Record<string, string>;
    for (const messages of [es, mn]) {
      const theirs = (messages.brief.interventions as unknown as { own: Record<string, string> }).own;
      expect(Object.keys(theirs).sort()).toEqual(Object.keys(own).sort());
      for (const [key, value] of Object.entries(own)) {
        expect(args(theirs[key])).toEqual(args(value));
        expect(theirs[key]).not.toContain("—");
      }
    }
  });
});

describe("a reader's own priorities on the printed shortlist", () => {
  it("prints own priorities in rank order, marked as the reader's", () => {
    renderBrief();
    openOption(/joint siting/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add to shortlist" }));
    fireEvent.click(within(optionsStep()).getByRole("button", { name: "Add a priority" }));
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Title" }), { target: { value: "Fund the dry-land pilots" } });
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Description" }), {
      target: { value: "Start in two provinces." },
    });
    const sheet = document.querySelector(".iv-sheet") as HTMLElement;
    const items = [...sheet.querySelectorAll(".iv-sheet-list > li")] as HTMLElement[];
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Priority 1 · Joint planning")).toBeInTheDocument();
    expect(within(items[1]).getByText("Priority 2 · Added by the reader")).toBeInTheDocument();
    expect(within(items[1]).getByText("Fund the dry-land pilots")).toBeInTheDocument();
    expect(within(items[1]).getByText("Start in two provinces.")).toBeInTheDocument();
    expect(items[1].querySelector(".iv-sheet-figures")).toBeNull();
  });

  it("sends ranks among the recommendations only", () => {
    renderBrief();
    fireEvent.click(within(optionsStep()).getByRole("button", { name: "Add a priority" }));
    fireEvent.change(within(dialog()).getByRole("textbox", { name: "Title" }), { target: { value: "Mine" } });
    openOption(/forest line/);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add to shortlist" }));
    expect(within(dialog()).getByText("On your shortlist, priority 2 of 2")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Move up" }));
    // Passing the reader's own priority is no move among the recommendations.
    expect(within(dialog()).getByText("On your shortlist, priority 1 of 2")).toBeInTheDocument();
    expect(vi.mocked(sendDecision).mock.calls.map(([a]) => [a.option.id, a.decision, a.rank, a.listSize])).toEqual([
      ["opt000000002", "selected", 1, 1],
    ]);
  });
});

describe("the order and reading of the block-based recommendations", () => {
  it("come after the others in their group, even when they also cite a target pair", () => {
    const file = parseInterventionsFile({
      schema: 1,
      status: "ok",
      builtAt: "2026-11-20T12:00:00Z",
      options: [
        ...FILE.options,
        optionFixture({
          id: "spend0000002", contentHash: "c0ffee000021", kind: "funding_pathway", area: "finance",
          title: "Map the budgets behind sustainable use",
          // Its targets take part in all 4 potential misalignments, more than the other funding row's 2.
          evidence: [{ type: "target", ids: ["A3", "B2", "C2"] }, { type: "areaSpending", ids: ["spend:g9"] }], basis: SPEND_BASIS,
        }),
      ],
    })!;
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BriefApp source={SOURCE} initialSelection={defaultSelection(SOURCE)} preparedOn="2026-11-20T10:00:00.000Z" interventions={{ file, names: NAMES }} />
      </NextIntlClientProvider>,
    );
    const funding = row(/budgets behind sustainable use/).closest("tbody")!;
    const titles = [...funding.querySelectorAll('[data-testid="hub-option-row"]')].map((r) => r.querySelector(".iv-title-button")?.textContent);
    expect(titles.at(-1)).toBe("Map the budgets behind sustainable use");
  });

  it("give a screen reader each theme's count", () => {
    renderBlocks();
    openOption(/access to justice/);
    const first = within(dialog()).getByTestId("option-basis").querySelector(".sp-area") as HTMLElement;
    expect(within(first).getByText("0", { selector: ".brief-sr-only" })).toBeInTheDocument();
  });
});
