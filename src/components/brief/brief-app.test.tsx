import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { BriefApp } from "./brief-app";

vi.mock("@/lib/analytics/client", () => ({ track: vi.fn() }));
HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
// jsdom implements neither scrollIntoView nor ResizeObserver (the walkthrough uses both).
Element.prototype.scrollIntoView = vi.fn();
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;
import { defaultSelection } from "@/lib/brief/selection";
import { TOUR_STEPS } from "@/components/dashboard/coherence-briefing/tour/steps";
import type { BriefSource } from "@/lib/brief/source";
import { briefFixture } from "@/lib/brief/test-fixture";
import { parseBerAreas } from "@/lib/brief/ber-areas";
import { spendingSetup } from "@/lib/brief/spending";
import { levelsPayload } from "@/lib/brief/spending-fixture";
import { contractsSetup } from "@/lib/brief/contracts/setup";
import { contractsFixture } from "@/lib/brief/contracts/test-fixture";
import type { GeoFile } from "@/lib/brief/contracts/geo";

const IDS = ["A1", "A2", "A3", "B1", "B2", "C1", "C2"];
const I = Object.fromEntries(IDS.map((id, i) => [id, i]));
// [a, b, level (high 0, medium 1, low 2, none 3, flagged 4), mechanism]
const ROWS: [string, string, number, number][] = [
  ["A1", "B1", 0, 0],
  ["A1", "B2", 1, 0],
  ["A2", "B1", 2, 0],
  ["A2", "B2", 4, 1],
  ["A3", "B1", 3, 0],
  ["B2", "A3", 1, 0],
  ["A1", "C1", 0, 0],
  ["A1", "C2", 0, 0],
  ["A2", "C1", 1, 0],
  ["A2", "C2", 2, 0],
  ["A3", "C1", 4, 2],
  ["A3", "C2", 4, 3],
  ["B1", "C1", 2, 0],
  ["B1", "C2", 2, 0],
  ["B2", "C1", 1, 0],
  ["C2", "B2", 4, 2],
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
  comparisons: ROWS.flatMap(([a, b, level, mech]) => [I[a], I[b], level, mech]),
  lenses: [
    {
      id: "globe",
      taxonomyType: "globe",
      categories: [{ id: "g1", name: "Protected areas" }],
      primary: { A1: "g1" },
    },
  ],
  themes: null,
  model: null,
};

function renderApp(source: BriefSource = SOURCE) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <BriefApp
        source={source}
        initialSelection={defaultSelection(source)}
        preparedOn="2026-09-23T10:00:00.000Z"
      />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => window.history.replaceState(null, "", "/testland/brief"));
afterEach(cleanup);

describe("BriefApp", () => {
  it("prints the standard brief on three pages", () => {
    renderApp();
    expect(screen.getByText("Prints on 3 pages")).toBeTruthy();
    expect(screen.getAllByTestId("brief-sheet")).toHaveLength(3);
  });

  it("states the scope on the title block and updates it when a document is left out", () => {
    renderApp();
    const figures = () =>
      within(screen.getByTestId("brief-title"))
        .getAllByTestId("brief-figure")
        .map((f) => f.textContent);
    expect(figures()).toEqual(["3 policy documents", "7 targets", "16 target pairs compared"]);
    fireEvent.click(screen.getByRole("checkbox", { name: /Document C/ }));
    expect(figures()).toEqual(["2 policy documents", "5 targets", "6 target pairs compared"]);
    expect(window.location.search).toBe("?docs=A%2CB");
  });

  it("carries UNDP's logo quietly: on the landing with the tool's name, and on every printed page", () => {
    renderApp();
    const brand = screen.getByRole("link", { name: "UNDP PACE · Policy Alignment and Coherence Explorer" });
    expect(brand.getAttribute("href")).toBe("/");
    expect(within(brand).getByRole("img", { name: "UNDP" }).getAttribute("src")).toBe("/undp-logo.png");
    for (const sheet of screen.getAllByTestId("brief-sheet")) {
      expect(sheet.querySelector("header img[alt='UNDP']")).toBeTruthy();
    }
  });

  // Midday UTC is the same calendar day for readers from UTC-11 to UTC+11,
  // so these hold in the time zone the tests run in.
  it("dates the brief in UNDP style", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-23T12:00:00.000Z"));
    try {
      renderApp();
      expect(screen.getAllByText(/Prepared on 23 September 2026 with PACE \(Policy Alignment and Coherence Explorer\)/).length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("dates a brief built on an earlier day by the day it is read", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-28T12:00:00.000Z"));
    try {
      renderApp();
      expect(screen.getAllByText(/Prepared on 28 October 2026/).length).toBe(3);
      expect(screen.queryByText(/23 September 2026/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps method text and document lists off the title block", () => {
    renderApp();
    const title = screen.getByTestId("brief-title");
    expect(within(title).queryByText(/AI model|Documents in this brief|Thematic areas/)).toBeNull();
  });

  it("keeps at least two documents", () => {
    renderApp();
    fireEvent.click(screen.getByRole("checkbox", { name: /Document C/ }));
    const a = screen.getByRole("checkbox", { name: /Document A/ });
    expect((a as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("At least two documents are needed for a comparison.")).toBeTruthy();
  });

  it("reorders the sheets when a section moves", () => {
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Move Areas of alignment down" }));
    const first = screen.getAllByTestId("brief-sheet")[0];
    const ids = [...first.querySelectorAll("[data-section]")].map((n) => n.getAttribute("data-section"));
    expect(ids).toEqual(["overall", "aligned"]);
  });

  it("drops a page when sections are left out", () => {
    renderApp();
    const sections = screen.getByRole("group", { name: "In the brief" });
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Strongest alignments/ }));
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Areas of alignment/ }));
    expect(screen.getByText("Prints on 2 pages")).toBeTruthy();
    expect(window.location.search).toContain("sections=");
  });

  it("adds a page with the documents side by side, which the standard brief leaves out", () => {
    renderApp();
    const sections = screen.getByRole("group", { name: "In the brief" });
    const documents = within(sections).getByRole("checkbox", { name: /Alignment by document/ }) as HTMLInputElement;
    expect(documents.checked).toBe(false);
    fireEvent.click(documents);
    expect(screen.getByText("Prints on 4 pages")).toBeTruthy();
    expect(window.location.search).toContain("documents");
  });
});

describe("BriefApp from a shared link", () => {
  // The page is built once for every reader: the server renders the
  // standard brief, and the link's choices apply once the page has loaded.
  function renderLinked(search: string) {
    window.history.replaceState(null, "", `/testland/brief${search}`);
    return render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BriefApp
          source={SOURCE}
          initialSelection={defaultSelection(SOURCE)}
          preparedOn="2026-09-23T10:00:00.000Z"
          explore={{ layers: null, groups: ["docs"] }}
        />
      </NextIntlClientProvider>,
    );
  }
  const figures = () =>
    within(screen.getByTestId("brief-title"))
      .getAllByTestId("brief-figure")
      .map((f) => f.textContent);

  it("opens with the documents and sections the link names", () => {
    renderLinked("?docs=A%2CB&sections=overall%2Caligned");
    expect(figures()).toEqual(["2 policy documents", "5 targets", "6 target pairs compared"]);
    expect(screen.getByText("Prints on 1 page")).toBeTruthy();
    expect(window.location.search).toBe("?docs=A%2CB&sections=overall%2Caligned");
  });

  it("puts the link's target in the ring's centre and keeps it in the link", () => {
    renderLinked("?focus=A1");
    const ring = document.getElementById("brief-explore") as HTMLElement;
    expect(within(ring).getByText(/of the 4 targets it was compared with/)).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get("focus")).toBe("A1");
  });

  it("opens the comparison the link names beside its centre", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    try {
      renderLinked("?focus=A1&pair=A1~B1");
      expect(await screen.findByTestId("explore-pair")).toBeTruthy();
      const params = new URLSearchParams(window.location.search);
      expect(params.get("focus")).toBe("A1");
      expect(params.get("pair")).toBe("A1~B1");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens the two documents the link compares, and keeps them in the link", () => {
    renderLinked("?compare=C~A");
    expect(screen.getByRole("dialog", { name: /Document C.*Document A/ })).toBeTruthy();
    expect((screen.getByTestId("compare-a") as HTMLSelectElement).value).toBe("C");
    expect((screen.getByTestId("compare-b") as HTMLSelectElement).value).toBe("A");
    expect(new URLSearchParams(window.location.search).get("compare")).toBe("C~A");
  });

  it("ignores a comparison with a document the brief leaves out", () => {
    renderLinked("?docs=A%2CB&compare=A~C");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ignores what the brief does not hold, and leaves a plain link as it came", () => {
    renderLinked("?docs=Z&focus=nowhere");
    expect(figures()).toEqual(["3 policy documents", "7 targets", "16 target pairs compared"]);
    cleanup();
    renderLinked("");
    expect(window.location.search).toBe("");
  });
});

describe("BriefApp: two documents compared", () => {
  const compareParam = () => new URLSearchParams(window.location.search).get("compare");

  it("writes two chosen documents into the link, and takes them out when one is let go", () => {
    renderApp();
    fireEvent.change(screen.getByTestId("compare-a"), { target: { value: "B" } });
    expect(compareParam()).toBeNull();
    fireEvent.change(screen.getByTestId("compare-b"), { target: { value: "C" } });
    expect(compareParam()).toBe("B~C");
    fireEvent.click(screen.getByRole("button", { name: "Open the comparison" }));
    expect(screen.getByRole("dialog", { name: /Document B.*Document C/ })).toBeTruthy();
    fireEvent.change(screen.getByTestId("compare-b"), { target: { value: "" } });
    expect(compareParam()).toBeNull();
  });

  it("keeps the comparison through other choices, and lets go of a document that leaves the brief", () => {
    renderApp();
    fireEvent.change(screen.getByTestId("compare-a"), { target: { value: "A" } });
    fireEvent.change(screen.getByTestId("compare-b"), { target: { value: "C" } });
    const sections = screen.getByRole("group", { name: "In the brief" });
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Strongest alignments/ }));
    expect(compareParam()).toBe("A~C");
    fireEvent.click(screen.getByRole("checkbox", { name: /Document C/ }));
    expect(compareParam()).toBeNull();
    // Two documents are one pair, which the map's headline names.
    expect(screen.queryByTestId("hub-compare")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Document C/ }));
    expect((screen.getByTestId("compare-a") as HTMLSelectElement).value).toBe("A");
    expect((screen.getByTestId("compare-b") as HTMLSelectElement).value).toBe("");
  });
});

describe("BriefApp screen and print", () => {
  const sheets = () => document.querySelector(".brief-sheets") as HTMLElement;

  it("shows the brief as one flowing page and keeps the A4 pages for printing", () => {
    renderApp();
    expect(screen.getByTestId("brief-flow")).toBeTruthy();
    expect(sheets().getAttribute("aria-hidden")).toBe("true");
  });

  it("opens the A4 pages as a print preview from the print button", () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Print or save as PDF" }));
    expect((screen.getByTestId("brief-flow") as HTMLElement).hidden).toBe(true);
    expect(sheets().getAttribute("aria-hidden")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back to the brief" }));
    expect((screen.getByTestId("brief-flow") as HTMLElement).hidden).toBe(false);
    print.mockRestore();
  });

  it("opens the preview at its first page and returns to the same place", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    scroll.mockClear();
    renderApp();
    Object.defineProperty(window, "scrollY", { value: 1800, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: "Print or save as PDF" }));
    expect(scroll.mock.contexts.map((el) => (el as Element).id)).toContain("brief-main");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Print" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to the brief" }));
    expect(scrollTo).toHaveBeenLastCalledWith(0, 1800);
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    vi.unstubAllGlobals();
  });

  it("opens on the coherence overview and takes the reader from the aligned group on to the map", () => {
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    scroll.mockClear();
    renderApp(briefFixture({ themes: true }));
    expect(screen.getByTestId("brief-hub")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "67% aligned" }));
    const targets = scroll.mock.contexts.map((el) => (el as HTMLElement).dataset.step);
    // The next step, as scrolling reaches it: the map, not a step further on.
    expect(targets).toEqual(["map"]);
  });

  it("moves focus to the step it leads to", () => {
    renderApp(briefFixture({ themes: true }));
    fireEvent.click(screen.getByRole("button", { name: "67% aligned" }));
    const heading = document.querySelector('[data-step="map"] h2');
    expect(document.activeElement).toBe(heading);
  });

  it("hands a target from the overview to the ring, and goes there", () => {
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BriefApp
          source={SOURCE}
          initialSelection={defaultSelection(SOURCE)}
          preparedOn="2026-09-23T10:00:00.000Z"
          explore={{ layers: null, groups: ["docs"] }}
        />
      </NextIntlClientProvider>,
    );
    const ring = document.getElementById("brief-explore") as HTMLElement;
    expect(within(ring).queryByText(/Potential misalignment with \d+\./)).toBeNull();
    const row = within(document.querySelector('[data-step="apart"]') as HTMLElement).getAllByTestId("hub-apart-row")[0];
    fireEvent.click(within(row).getByRole("button", { pressed: false }));
    scroll.mockClear();
    fireEvent.click(within(row).getByRole("button", { name: "Explore this target" }));
    // The ring puts it in the centre and says how it reads against the rest.
    expect(within(ring).getByText(/Potential misalignment with 2\./)).toBeTruthy();
    expect(scroll.mock.contexts).toContain(ring);
    // Keyboard and screen-reader users arrive where the page went.
    expect(document.activeElement).toBe(document.getElementById("brief-explore-title"));
  });

  it("walks the page from top to bottom: each stop of the walkthrough below the one before", () => {
    renderApp(briefFixture({ themes: true }));
    // Every stop on the page, the documents side by side included.
    fireEvent.click(
      within(screen.getByRole("group", { name: "In the brief" })).getByRole("checkbox", { name: /Alignment by document/ }),
    );
    // The builder is the menu beside the page, visited last.
    const stops = TOUR_STEPS.brief
      .filter((step) => step.target !== "brief-builder")
      .map((step) => document.querySelector(`[data-tour="${step.target}"]`));
    expect(stops.every(Boolean)).toBe(true);
    for (let k = 1; k < stops.length; k++) {
      expect(stops[k - 1]!.compareDocumentPosition(stops[k]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("the walkthrough's menu stop names only what the menu offers", () => {
    expect(en.briefing.tour.brief.steps.builder.body).not.toMatch(/thematic areas/i);
  });

  it("the walkthrough reads the map by its edges: rows named at the left, columns under it", () => {
    const body = en.briefing.tour.brief.steps.map.body;
    expect(body).toMatch(/each row is a document named at the left/);
    expect(body).toMatch(/each column a document named under the map/);
    expect(body).not.toMatch(/diagonal/);
  });

  it("takes a section off the screen as well as the print, and brings it back", () => {
    renderApp(briefFixture({ themes: true }));
    const sections = screen.getByRole("group", { name: "In the brief" });
    const aligned = () => document.querySelector<HTMLElement>('[data-step="reinforce"]');
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Areas of alignment/ }));
    expect(sheets().querySelector('[data-section="together"]')).toBeNull();
    // What works well keeps its strongest alignments without its themes.
    expect(within(aligned()!).queryAllByTestId("brief-theme-row")).toHaveLength(0);
    expect(within(aligned()!).getAllByTestId("hub-strong-row").length).toBeGreaterThan(0);
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Strongest alignments/ }));
    expect(aligned()).toBeNull();
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Areas of alignment/ }));
    expect(within(aligned()!).getAllByTestId("brief-theme-row").length).toBeGreaterThan(0);
    expect(within(aligned()!).queryAllByTestId("hub-strong-row")).toHaveLength(0);
  });

  it("leaves out the overall picture and the map with the overall coherence", () => {
    renderApp(briefFixture({ themes: true }));
    const sections = screen.getByRole("group", { name: "In the brief" });
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Overall coherence/ }));
    expect(screen.queryByRole("button", { name: "67% aligned" })).toBeNull();
    expect(document.querySelector('[data-step="overview"]')).toBeNull();
    expect(document.querySelector('[data-step="map"]')).toBeNull();
    expect(document.querySelector('[data-step="reinforce"]')).not.toBeNull();
  });

  it("keeps the targets to review first without the potential misalignment themes and types", () => {
    renderApp(briefFixture({ themes: true }));
    const sections = screen.getByRole("group", { name: "In the brief" });
    const closer = () => document.querySelector<HTMLElement>('[data-step="apart"]');
    expect(closer()!.querySelector(".brief-hub-kinds")).not.toBeNull();
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Potential misalignment/ }));
    expect(within(closer()!).queryAllByTestId("brief-theme-row")).toHaveLength(0);
    expect(closer()!.querySelector(".brief-hub-kinds")).toBeNull();
    expect(within(closer()!).getAllByTestId("hub-apart-row").length).toBeGreaterThan(0);
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Targets to review first/ }));
    expect(closer()).toBeNull();
  });

  it("shows the documents only on request, and leaves out the whole overview once none of its sections is kept", () => {
    renderApp(briefFixture({ themes: true }));
    const sections = screen.getByRole("group", { name: "In the brief" });
    expect(document.querySelector('[data-step="documents"]')).toBeNull();
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Alignment by document/ }));
    expect(document.querySelector('[data-step="documents"]')).not.toBeNull();
    fireEvent.click(within(sections).getByRole("checkbox", { name: /Alignment by document/ }));
    expect(document.querySelector('[data-step="documents"]')).toBeNull();
    for (const name of [
      /Overall coherence/,
      /Areas of alignment/,
      /Strongest alignments/,
      /Potential misalignment/,
      /Targets to review first/,
    ]) {
      fireEvent.click(within(sections).getByRole("checkbox", { name }));
    }
    expect(screen.queryByTestId("brief-hub")).toBeNull();
  });

  it("goes from the landing straight into the overview, without repeating its figures", () => {
    renderApp();
    const flow = screen.getByTestId("brief-flow");
    expect(within(flow).queryByTestId("brief-intro")).toBeNull();
    expect(flow.firstElementChild?.getAttribute("data-testid")).toBe("brief-hub");
  });

  it("shows the overview's sections once, in the overview", () => {
    renderApp(briefFixture({ themes: true }));
    const flow = screen.getByTestId("brief-flow");
    for (const id of ["overall", "together", "aligned", "apart", "commitments", "documents"]) {
      expect(flow.querySelector(`[data-section="${id}"]`)).toBeNull();
    }
  });

  it("shows the policy areas below the overview in the standard brief, and leaves them out with the section", () => {
    renderApp();
    const flow = screen.getByTestId("brief-flow");
    expect(flow.querySelector('[data-section="areas"]')).not.toBeNull();
    const sections = screen.getByRole("group", { name: "In the brief" });
    fireEvent.click(within(sections).getByRole("checkbox", { name: /By thematic area/ }));
    expect(flow.querySelector('[data-section="areas"]')).toBeNull();
  });

  it("shows the policy areas as the component after the overview", () => {
    renderApp(briefFixture({ themes: true }));
    const hub = screen.getByTestId("brief-hub");
    const areas = screen.getByTestId("brief-areas");
    expect(hub.compareDocumentPosition(areas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(areas).getByRole("heading", { level: 2 }).textContent).toBe("Targets and alignment by thematic area");
  });

  it("chooses the policy areas in the component only, and prints them by the same lens", () => {
    const base = briefFixture();
    const source = {
      ...base,
      lenses: [
        ...base.lenses,
        { id: "ipcc" as const, taxonomyType: "sector", categories: [{ id: "s1", name: "Agriculture" }], primary: { A1: "s1" } },
      ],
    };
    renderApp(source);
    // The menu offers the documents and the sections, no lens.
    const menu = screen.getByRole("complementary", { name: "Customize the brief" });
    expect(within(menu).queryAllByRole("radio")).toHaveLength(0);
    expect(within(menu).queryByText("Thematic areas")).toBeNull();
    const areas = screen.getByTestId("brief-areas");
    fireEvent.click(within(areas).getByRole("button", { name: "Climate mitigation" }));
    expect(within(areas).getByRole("button", { name: "Climate mitigation" }).getAttribute("aria-pressed")).toBe("true");
    expect(window.location.search).toContain("lens=ipcc");
    expect(sheets().querySelector('[data-section="areas"]')?.textContent).toContain("Thematic areas: Climate mitigation");
  });

  it("reads the reviewed spending's areas in the brief's lens, and a lens chosen there is the brief's", () => {
    const base = briefFixture();
    const source = {
      ...base,
      spending: true,
      lenses: [
        ...base.lenses,
        { id: "ipcc" as const, taxonomyType: "sector", categories: [{ id: "s1", name: "Energy" }], primary: { A1: "s1" } },
      ],
    };
    const placed = (lens: string, area: string) => parseBerAreas({ lines: [{ code: "71405", area, status: "second-agrees" }] }, null, lens);
    const spending = spendingSetup(levelsPayload(), source, { areas: { globe: placed("globe", "g1"), ipcc: placed("sector", "s1") } })!;
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BriefApp source={source} initialSelection={defaultSelection(source)} preparedOn="2026-09-23T10:00:00.000Z" spending={spending} />
      </NextIntlClientProvider>,
    );
    const section = screen.getByTestId("brief-spending");
    fireEvent.click(within(section).getByRole("button", { name: "Climate mitigation" }));
    expect(window.location.search).toContain("lens=ipcc");
    expect(within(section).getByRole("button", { name: "Climate mitigation" }).getAttribute("aria-pressed")).toBe("true");
    // The thematic areas follow the same lens.
    const areas = screen.getByTestId("brief-areas");
    expect(within(areas).getByRole("button", { name: "Climate mitigation" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("opens a pair of policy areas' target pairs in a panel", () => {
    renderApp(briefFixture({ themes: true }));
    const areas = screen.getByTestId("brief-areas");
    fireEvent.click(
      within(within(areas).getByRole("group", { name: "Targets or target pairs" })).getByRole("button", {
        name: "Potential misalignment",
      }),
    );
    const second = within(areas).getAllByTestId("brief-area-pair")[1];
    fireEvent.click(within(second).getByRole("button", { expanded: false }));
    fireEvent.click(within(areas).getByRole("button", { name: "See the 3 target pairs" }));
    expect(screen.getByRole("dialog", { name: "Target pairs between thematic areas" })).toBeTruthy();
  });
});

describe("BriefApp customize panel", () => {
  const desk = () => document.querySelector(".brief-desk");

  it("starts hidden for a full-width page and opens from its arrow", () => {
    renderApp();
    expect(desk()?.getAttribute("data-builder")).toBe("hidden");
    const show = screen.getByRole("button", { name: "Show customization options" });
    expect(show.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(show);
    expect(desk()?.getAttribute("data-builder")).toBe("open");
    const hide = screen.getByRole("button", { name: "Hide customization options" });
    expect(hide.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(hide);
    expect(desk()?.getAttribute("data-builder")).toBe("hidden");
  });

  it("opens when the reader asks to customize the brief from the top of the page", () => {
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Customize the brief" }));
    expect(desk()?.getAttribute("data-builder")).toBe("open");
    expect(document.activeElement?.id).toBe("brief-builder-title");
  });
});

describe("BriefApp walkthrough", () => {
  it("links the methodology page instead of explaining the method on the page", () => {
    renderApp();
    const link = screen.getByRole("link", { name: "How the analysis works" });
    expect(link.getAttribute("href")).toBe("/methodology");
  });

  it("links a country shared on its own to its own walkthrough, and still walks the reader through", () => {
    renderApp({ ...SOURCE, countryId: "countryx", countryName: "Country X" });
    const link = screen.getByRole("link", { name: "How the analysis works" });
    expect(link.getAttribute("href")).toBe("/countryx/how-it-works");
    expect(screen.getByRole("button", { name: "How to read this brief" })).toBeTruthy();
  });

  it("walks the reader through the brief on request", () => {
    renderApp();
    fireEvent.click(screen.getByRole("button", { name: "How to read this brief" }));
    expect(screen.getByRole("dialog", { name: "Overall coherence" })).toBeTruthy();
  });

  it("walks through the overview on screen, never the print pages", () => {
    renderApp(briefFixture({ themes: true }));
    fireEvent.click(screen.getByRole("button", { name: "How to read this brief" }));
    const titles: string[] = [];
    for (let i = 0; i < 12; i++) {
      const dialog = document.querySelector("[role=dialog][aria-label]") as HTMLElement | null;
      if (!dialog) break;
      titles.push(dialog.getAttribute("aria-label") ?? "");
      const next = within(dialog).queryByRole("button", { name: "Next" });
      if (!next) break;
      fireEvent.click(next);
    }
    expect(titles).toEqual([
      "Overall coherence",
      "Map of the documents",
      "Strongest alignments",
      "Recurring themes",
      "Targets to review first",
      "By thematic area",
      "Customize the brief",
    ]);
  });
});

describe("BriefApp accessibility and provenance", () => {
  it("does not narrate the moving text", () => {
    renderApp();
    expect(screen.queryByText(/moving lines/)).toBeNull();
  });

  it("lets the reader pause and resume the moving text", () => {
    renderApp();
    // The name says what the button does next; a pressed state on top would
    // announce "Play the moving text, pressed".
    expect(screen.getByRole("button", { name: "Pause the moving text" }).getAttribute("aria-pressed")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pause the moving text" }));
    expect(document.querySelector(".brief-drift")?.getAttribute("data-paused")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Play the moving text" }));
    expect(document.querySelector(".brief-drift")?.getAttribute("data-paused")).toBe("false");
  });

  it("says when commitment texts are shown in translation", () => {
    const translated = {
      ...SOURCE,
      commitments: SOURCE.commitments.map((c, i) => (i === 0 ? { ...c, translated: "translation" as const } : c)),
    };
    renderApp(translated);
    const hero = document.querySelector(".brief-hero") as HTMLElement;
    expect(within(hero).getByText("Target texts on this page are translations of the original documents.")).toBeTruthy();
  });

  it("keeps an open drill-down off the printed page", () => {
    renderApp();
    fireEvent.click(
      within(screen.getByRole("group", { name: "In the brief" })).getByRole("checkbox", { name: /Alignment by document/ }),
    );
    const flow = screen.getByTestId("brief-flow");
    // The documents step opens with its first document open.
    fireEvent.click(within(within(flow).getAllByTestId("brief-pair-row")[0]).getByRole("button"));
    expect(screen.getByRole("dialog").closest("[data-screen-only]")).not.toBeNull();
  });
});

describe("BriefApp public contracts", () => {
  const ring = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ];
  const GEO: GeoFile = {
    source: "test",
    features: [
      { code: "MN-043", name: "Khovd", point: [91, 47], rings: [ring(90, 46, 92, 48)] },
      { code: "MN-1", name: "Ulaanbaatar", point: [106.5, 47.5], rings: [ring(106, 47, 107, 48)] },
    ],
    band: ["MN-1"],
  };
  const WITH: BriefSource = {
    ...SOURCE,
    contracts: true,
    lenses: [
      ...SOURCE.lenses,
      { id: "ipcc", taxonomyType: "sector", categories: [{ id: "sector_waste", name: "Waste" }], primary: { A1: "sector_waste" } },
    ],
  };
  const CONTRACTS = { setup: contractsSetup({ file: contractsFixture(), source: WITH }), geo: GEO };

  /** `local`: the page in the country's own language, in tugrik with a switch to US$. */
  function renderWith(opts: { explore?: boolean; local?: boolean } = {}) {
    return render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BriefApp
          source={WITH}
          initialSelection={defaultSelection(WITH)}
          preparedOn="2026-09-23T10:00:00.000Z"
          contracts={CONTRACTS}
          {...(opts.local ? { localCurrency: true } : {})}
          explore={opts.explore ? { layers: null, groups: ["docs"] } : undefined}
        />
      </NextIntlClientProvider>,
    );
  }
  const section = () => document.getElementById("brief-flow-contracts");

  it("offers them in the menu, on screen only, where the country has a contract record", () => {
    renderWith();
    const menu = screen.getByRole("group", { name: "In the brief" });
    expect(within(menu).getByRole("checkbox", { name: /Public contracts/ }).closest("label")?.textContent).toContain("on screen only");
    expect(screen.getByText("Prints on 3 pages")).toBeTruthy();
  });

  it("names the national report's section Implementation in the menu", () => {
    renderApp({ ...SOURCE, nr7: true });
    const menu = screen.getByRole("group", { name: "In the brief" });
    expect(within(menu).getByRole("checkbox", { name: /^Implementation/ })).toBeTruthy();
    expect(within(menu).queryByRole("checkbox", { name: /National biodiversity targets/ })).toBeNull();
  });

  it("never offers them where the country has no contract record", () => {
    renderApp();
    expect(within(screen.getByRole("group", { name: "In the brief" })).queryByRole("checkbox", { name: /Public contracts/ })).toBeNull();
    expect(section()).toBeNull();
  });

  it("shows them after the policy areas, up to the map, and leaves them out with the section", () => {
    renderWith();
    const areas = document.getElementById("brief-flow-areas")!;
    expect(areas.compareDocumentPosition(section()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(section()!).getByRole("heading", { level: 2, name: "Public contracts" })).toBeTruthy();
    expect([...section()!.querySelectorAll<HTMLElement>("[data-step]")].map((el) => el.dataset.step)).toEqual([
      "record",
      "purpose",
      "places",
    ]);
    fireEvent.click(within(screen.getByRole("group", { name: "In the brief" })).getByRole("checkbox", { name: /Public contracts/ }));
    expect(section()).toBeNull();
    expect(window.location.search).toContain("sections=");
  });

  it("states the contracts in US$ alone on a page not in the country's language", () => {
    renderWith();
    expect(within(section()!).getByRole("heading", { name: /^US\$71\.4 million in 40 public contracts/ })).toBeTruthy();
    expect(within(section()!).queryByRole("group", { name: "Amounts in" })).toBeNull();
    expect(section()!.textContent).not.toContain("₮");
  });

  it("opens the country's own-language page in US$ when the link asks for it", () => {
    window.history.replaceState(null, "", "/mn/testland/brief?cur=usd");
    renderWith({ local: true });
    expect(within(section()!).getByRole("heading", { name: /^US\$71\.4 million in 40 public contracts/ })).toBeTruthy();
    expect(within(section()!).getByRole("button", { name: "US$" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the currency in the link while the brief changes, on the country's own-language page", () => {
    renderWith({ local: true });
    fireEvent.click(within(section()!).getByRole("button", { name: "US$" }));
    expect(within(section()!).getByRole("heading", { name: /^US\$71\.4 million in 40 public contracts/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /Document C/ }));
    const params = new URLSearchParams(window.location.search);
    expect(params.get("cur")).toBe("usd");
    expect(params.get("docs")).toBe("A,B");
  });

  it("keeps the contracts' policy areas and the policy-area component's choice as one", () => {
    renderWith();
    const purpose = section()!.querySelector<HTMLElement>('[data-step="purpose"]')!;
    const contractLenses = () => within(within(purpose).getByRole("group", { name: "Thematic areas" }));
    fireEvent.click(contractLenses().getByRole("button", { name: "Climate mitigation" }));
    expect(window.location.search).toContain("lens=ipcc");
    const areas = screen.getByTestId("brief-areas");
    expect(within(areas).getByRole("button", { name: "Climate mitigation" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(areas).getByRole("button", { name: "Biodiversity" }));
    expect(contractLenses().getByRole("button", { name: "Biodiversity" })).toHaveAttribute("aria-pressed", "true");
  });

  it("hands a target from the contracts to the ring, and goes there", async () => {
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    renderWith({ explore: true });
    const places = section()!.querySelector<HTMLElement>('[data-step="places"]')!;
    fireEvent.click(within(places).getByRole("button", { name: /^Khovd/ }));
    fireEvent.click(within(places).getByRole("button", { name: /Text of B1/ }));
    scroll.mockClear();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Explore this target/ }));
    const ringSection = document.getElementById("brief-explore") as HTMLElement;
    await waitFor(() => expect(scroll.mock.contexts).toContain(ringSection));
    expect(document.activeElement).toBe(document.getElementById("brief-explore-title"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
