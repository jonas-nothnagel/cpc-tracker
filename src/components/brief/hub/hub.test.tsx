import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../../messages/en.json";
import es from "../../../../messages/es.json";
import { buildBriefData } from "@/lib/brief/data";
import { scopeOf } from "@/lib/brief/compute";
import { briefFixture } from "@/lib/brief/test-fixture";
import { hubParticles, layoutHub } from "@/lib/brief/hub";
import { NO_COMPARE, type DocCompare, type SectionId } from "@/lib/brief/selection";
import { Hub } from "./hub";

const SOURCE = briefFixture({ themes: true });
const DATA = buildBriefData(SOURCE, scopeOf(SOURCE, ["A", "B", "C"]), null);

// Steps become active as they cross the middle of the window.
const observed: { el: Element; cb: IntersectionObserverCallback }[] = [];
const saved = { io: globalThis.IntersectionObserver, ctx: HTMLCanvasElement.prototype.getContext };

beforeEach(() => {
  observed.length = 0;
  globalThis.IntersectionObserver = class {
    cb: IntersectionObserverCallback;
    constructor(cb: IntersectionObserverCallback) {
      this.cb = cb;
    }
    observe(el: Element) {
      observed.push({ el, cb: this.cb });
    }
    unobserve() {}
    disconnect() {}
  } as never;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  globalThis.IntersectionObserver = saved.io;
  HTMLCanvasElement.prototype.getContext = saved.ctx;
});

function renderHub(handlers = {}, data = DATA) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <Hub data={data} {...handlers} />
    </NextIntlClientProvider>,
  );
}

/** The fixture with every target pair outside A~B partially aligned, so A~B
 *  leads both sides: 24 of 36 aligned (67%), 6 of 36 potential misalignment
 *  (17%); A~C and B~C have neither. */
function sameLeadData() {
  const docOf = (i: number) => SOURCE.commitments[i].doc;
  const comparisons = [...SOURCE.comparisons];
  for (let k = 0; k < comparisons.length; k += 4) {
    const pair = [docOf(comparisons[k]), docOf(comparisons[k + 1])].sort().join("~");
    if (pair !== "A~B") {
      comparisons[k + 2] = 2;
      comparisons[k + 3] = 0;
    }
  }
  const source = { ...SOURCE, comparisons };
  return buildBriefData(source, scopeOf(source, ["A", "B", "C"]), null);
}

function enter(step: string) {
  const entry = [...observed].reverse().find((o) => (o.el as HTMLElement).dataset.step === step);
  if (!entry) throw new Error(`no observed step ${step}`);
  act(() => entry.cb([{ target: entry.el, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
}

function leave(step: string) {
  const entry = [...observed].reverse().find((o) => (o.el as HTMLElement).dataset.step === step);
  if (!entry) throw new Error(`no observed step ${step}`);
  act(() => entry.cb([{ target: entry.el, isIntersecting: false } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
}

const stage = () => document.querySelector("[data-hub-stage]")?.getAttribute("data-hub-stage");
const step = (name: string) => document.querySelector(`[data-step="${name}"]`) as HTMLElement;

const sizes = {
  w: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth"),
  h: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight"),
};

/** jsdom lays nothing out: give the field a size so its groups exist. */
function withField<T>(run: () => T): T {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 500 });
  try {
    return run();
  } finally {
    if (sizes.w) Object.defineProperty(HTMLElement.prototype, "clientWidth", sizes.w);
    if (sizes.h) Object.defineProperty(HTMLElement.prototype, "clientHeight", sizes.h);
  }
}

const field = () => document.querySelector(".brief-hub-canvas") as HTMLElement;

describe("Hub", () => {
  it("opens on the overall picture; a rating leads to the map, with its pairs brought forward there", () => {
    renderHub();
    expect(
      screen.getByRole("heading", {
        name: "Across Testland's policies, 67% of target pairs are aligned and 14% show potential misalignment.",
      }),
    ).toBeTruthy();
    expect(stage()).toBe("overview");
    fireEvent.click(screen.getByRole("button", { name: "67% aligned" }));
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    expect(scroll.mock.contexts.map((el) => (el as HTMLElement).dataset.step)).toEqual(["map"]);
    enter("map");
    expect(stage()).toBe("map:tone:reinforce");
    // Moving on ends it; coming back shows the whole map.
    enter("reinforce");
    expect(stage()).toBe("map:reinforce:top");
    enter("map");
    expect(stage()).toBe("map");
  });

  it("re-forms the dots for the step in view: the map, each side of it, then a document", () => {
    renderHub();
    enter("map");
    expect(stage()).toBe("map");
    enter("reinforce");
    expect(stage()).toBe("map:reinforce:top");
    enter("apart");
    expect(stage()).toBe("map:apart:top");
    enter("documents");
    expect(stage()).toBe("doc:A");
    expect(document.querySelectorAll("[data-step]")).toHaveLength(5);
  });

  it("titles the picture with what it shows at each step, never how to read it", () => {
    renderHub();
    const title = () => document.querySelector(".brief-hub-stage > .brief-hub-title")?.textContent;
    const docA = DATA.docs.find((d) => d.doc.id === "A")!.doc.name;
    expect(title()).toBe(`${DATA.counts.total} target pairs by rating`);
    enter("map");
    expect(title()).toBe("Target pairs by pair of documents");
    enter("reinforce");
    expect(title()).toBe("Strong alignments by pair of documents");
    enter("apart");
    expect(title()).toBe("Potential misalignments by pair of documents");
    enter("documents");
    expect(title()).toBe(`${docA} with each other document`);
  });

  it("keeps the picture's title beside the steps, not among their headings", () => {
    renderHub();
    const title = document.querySelector(".brief-hub-title") as HTMLElement;
    expect(title.closest("[data-step]")).toBeNull();
    expect(title.tagName).toBe("P");
    expect(title.nextElementSibling?.classList.contains("brief-hub-canvas")).toBe(true);
  });

  it("a step the brief no longer keeps gives the lead back to one it keeps", () => {
    const { rerender } = renderHub();
    enter("documents");
    expect(stage()).toBe("doc:A");
    rerender(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub data={DATA} sections={["overall", "together", "aligned", "apart", "commitments"]} />
      </NextIntlClientProvider>,
    );
    expect(document.querySelector('[data-step="documents"]')).toBeNull();
    expect(stage()).toBe("overview");
  });

  it("a document's name on the map leads on to the documents only while the brief keeps them", () => {
    withField(() => {
      const hub = (sections?: SectionId[]) => (
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <Hub data={DATA} sections={sections} />
        </NextIntlClientProvider>
      );
      const { rerender } = render(hub());
      enter("map");
      const a = layoutHub({ kind: "map" }, hubParticles(DATA), DATA, 800, 500).axis.find((x) => x.key === "A")!;
      // A is the first document: a column, named under the map.
      const at = { clientX: a.labelX, clientY: a.labelY + a.labelHeight / 2 };
      const scroll = vi.mocked(Element.prototype.scrollIntoView);
      scroll.mockClear();
      fireEvent.click(field(), at);
      expect(scroll.mock.contexts.map((el) => (el as HTMLElement).dataset.step)).toEqual(["documents"]);
      rerender(hub(["overall", "together", "aligned", "apart", "commitments"]));
      enter("map");
      scroll.mockClear();
      fireEvent.pointerMove(field(), at);
      expect(field().getAttribute("data-clickable")).toBeNull();
      fireEvent.click(field(), at);
      expect(scroll).not.toHaveBeenCalled();
    });
  });

  it("after a jump, the step at the middle of the window leads, even one that never left it", () => {
    renderHub();
    enter("map");
    enter("reinforce");
    // The walkthrough brings the map to the middle: the side leaves, while
    // the map's step was in view all along.
    const middle = window.innerHeight / 2;
    step("map").getBoundingClientRect = () => ({ top: middle - 200, bottom: middle + 200 }) as DOMRect;
    step("reinforce").getBoundingClientRect = () => ({ top: middle + 200, bottom: middle + 900 }) as DOMRect;
    leave("reinforce");
    expect(stage()).toBe("map");
  });

  it("names on the map the most closely aligned pair and the pair with the most potential misalignment, as links", () => {
    const onOpenDocPair = vi.fn();
    renderHub({ onOpenDocPair });
    const map = step("map");
    const together = within(map).getByRole("heading");
    expect(together.textContent).toBe("Document A and Document C are the most closely aligned: 83% of their target pairs.");
    fireEvent.click(within(together).getByRole("button", { name: "Document C" }));
    expect(onOpenDocPair).toHaveBeenLastCalledWith("A", "C");
    const apart = within(map).getByTestId("hub-map-apart");
    expect(apart.textContent).toBe(
      "Document B and Document C have the highest share of potential misalignment: 25% of their target pairs.",
    );
    fireEvent.click(within(apart).getByRole("button", { name: "Document B" }));
    expect(onOpenDocPair).toHaveBeenLastCalledWith("B", "C");
  });

  it("names a pair of documents once when it leads both sides, with both shares", () => {
    const onOpenDocPair = vi.fn();
    renderHub({ onOpenDocPair }, sameLeadData());
    const map = step("map");
    expect(within(map).getByRole("heading").textContent).toBe(
      "Document A and Document B have both the highest share of aligned target pairs (67%) and the highest share of potential misalignment (17%).",
    );
    expect(within(map).queryByTestId("hub-map-apart")).toBeNull();
    fireEvent.click(within(map).getByRole("button", { name: "Document B" }));
    expect(onOpenDocPair).toHaveBeenLastCalledWith("A", "B");
  });

  it("gives the only pair of documents its shares, without ranking it", () => {
    renderHub({}, buildBriefData(SOURCE, scopeOf(SOURCE, ["A", "B"]), null));
    const map = step("map");
    expect(within(map).getByRole("heading").textContent).toBe(
      "Between Document A and Document B, 67% of target pairs are aligned and 17% show potential misalignment.",
    );
    expect(within(map).queryByTestId("hub-map-apart")).toBeNull();
  });

  it("what works well together: one section, its targets first, then its themes, each brought forward on the map", () => {
    renderHub();
    const aligned = step("reinforce");
    expect(within(aligned).getByRole("heading", { level: 2 }).textContent).toBe("What works well together");
    const firstRow = within(aligned).getAllByTestId("hub-strong-row")[0];
    const theme = within(aligned).getAllByTestId("brief-theme-row")[0];
    expect(firstRow.compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    enter("reinforce");
    fireEvent.pointerEnter(theme);
    expect(stage()).toBe("map:reinforce:theme:0");
    fireEvent.pointerLeave(theme);
    expect(stage()).toBe("map:reinforce:top");
    // From the keyboard too.
    fireEvent.focus(within(theme).getByRole("button"));
    expect(stage()).toBe("map:reinforce:theme:0");
    fireEvent.blur(within(theme).getByRole("button"));
    expect(stage()).toBe("map:reinforce:top");
  });

  it("a theme reached by keyboard from the map shows its own side, and keeps it as its step takes the lead", () => {
    renderHub();
    enter("map");
    const theme = within(step("reinforce")).getAllByTestId("brief-theme-row")[0];
    fireEvent.focus(within(theme).getByRole("button"));
    expect(stage()).toBe("map:reinforce:theme:0");
    enter("reinforce");
    expect(stage()).toBe("map:reinforce:theme:0");
    // A focused row gives way once the reader scrolls on to another step.
    enter("documents");
    expect(stage()).toBe("doc:A");
  });

  it("a theme pointed at while the documents lead shows its side, and only in its own list", () => {
    renderHub();
    enter("documents");
    expect(stage()).toBe("doc:A");
    const theme = within(step("reinforce")).getAllByTestId("brief-theme-row")[0];
    fireEvent.pointerEnter(theme);
    expect(stage()).toBe("map:reinforce:theme:0");
    expect(theme.getAttribute("data-hovered")).toBe("true");
    for (const row of within(step("apart")).queryAllByTestId("brief-theme-row")) {
      expect(row.getAttribute("data-hovered")).toBeNull();
    }
    fireEvent.pointerLeave(theme);
    expect(stage()).toBe("doc:A");
  });

  it("the strongest alignments: pointing brings a target forward, a click keeps it, a second click lets go", () => {
    const onExplore = vi.fn();
    renderHub({ onExplore });
    const rows = within(step("reinforce")).getAllByTestId("hub-strong-row");
    expect(rows).toHaveLength(6);
    expect(rows[0].textContent).toContain("Commitment C1");
    expect(within(rows[0]).getByText("8")).toBeTruthy();
    enter("reinforce");
    fireEvent.pointerEnter(rows[1]);
    expect(stage()).toBe("map:reinforce:target:C3");
    expect(rows[1].getAttribute("data-hovered")).toBe("true");
    fireEvent.pointerLeave(rows[1]);
    expect(stage()).toBe("map:reinforce:top");
    fireEvent.click(within(rows[1]).getByRole("button", { pressed: false }));
    expect(stage()).toBe("map:reinforce:target:C3");
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Explore this target" }));
    expect(onExplore).toHaveBeenCalledWith("C3");
    fireEvent.click(within(rows[1]).getByRole("button", { pressed: true }));
    expect(stage()).toBe("map:reinforce:top");
    expect(within(rows[1]).queryByRole("button", { name: "Explore this target" })).toBeNull();
  });

  it("without the ring, an open row leads to the target's own panel", () => {
    const onOpenCommitment = vi.fn();
    renderHub({ onOpenCommitment });
    const rows = within(step("apart")).getAllByTestId("hub-apart-row");
    fireEvent.click(within(rows[0]).getByRole("button", { pressed: false }));
    fireEvent.click(within(rows[0]).getByRole("button", { name: "See its aligned and potentially misaligned targets" }));
    expect(onOpenCommitment).toHaveBeenCalledWith("B6");
  });

  it("areas of potential misalignment: its targets first, then its themes and types", () => {
    renderHub();
    const apart = step("apart");
    expect(within(apart).getByRole("heading", { level: 2 }).textContent).toBe("Areas of potential misalignment");
    const rows = within(apart).getAllByTestId("hub-apart-row");
    expect(rows).toHaveLength(6);
    expect(rows[0].textContent).toContain("Commitment B6");
    const theme = within(apart).getAllByTestId("brief-theme-row")[0];
    const kind = within(apart).getByText("Competing for resources").closest("li")!;
    expect(rows[5].compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(theme.compareDocumentPosition(kind) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    enter("apart");
    fireEvent.pointerEnter(kind);
    expect(stage()).toBe("map:apart:kind:resource_competition");
    fireEvent.pointerLeave(kind);
    fireEvent.click(within(rows[1]).getByRole("button", { pressed: false }));
    expect(stage()).toBe(`map:apart:target:${DATA.commitments[1].commitment.id}`);
  });

  it("opens its targets on how few of all the targets carry most of the potential misalignments", () => {
    const concentrated = {
      ...DATA,
      concentration: { ...DATA.concentration, total: 15, share: 0.8, top: ["B6", "C4"], concentrated: true },
    };
    renderHub({}, concentrated);
    const title = within(step("apart")).getByTestId("hub-apart-title");
    expect(title.tagName).toBe("H3");
    expect(title.textContent).toBe(
      `80% of the 15 potential misalignments involve 2 of the ${DATA.scope.commitments.length} targets.`,
    );
    cleanup();
    // Spread over many targets, the list keeps its plain title.
    renderHub({}, { ...DATA, concentration: { ...concentrated.concentration, concentrated: false } });
    expect(within(step("apart")).getByTestId("hub-apart-title").textContent).toBe("Targets to review first");
    cleanup();
    // So it does when the figure would count more targets than the list (and
    // the map) can show.
    const nine = Array.from({ length: 9 }, (_, i) => `T${i}`);
    renderHub({}, { ...DATA, concentration: { ...concentrated.concentration, top: nine } });
    expect(within(step("apart")).getByTestId("hub-apart-title").textContent).toBe("Targets to review first");
  });

  it("a pointed block's card names its two documents apart, each in its colour, then their figures", () => {
    withField(() => {
      const colours = ["#111111", "#222222", "#333333"];
      const data = {
        ...DATA,
        scope: { ...DATA.scope, docs: DATA.scope.docs.map((d, i) => ({ ...d, color: colours[i] })) },
      };
      render(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <Hub data={data} />
        </NextIntlClientProvider>,
      );
      enter("map");
      const layout = layoutHub({ kind: "map" }, hubParticles(data), data, 800, 500);
      const block = layout.groups.find((g) => g.key === "A<->C")!;
      fireEvent.pointerMove(field(), { clientX: (block.x0 + block.x1) / 2, clientY: (block.y0 + block.y1) / 2 });
      const card = screen.getByRole("presentation");
      const names = [...card.querySelectorAll<HTMLElement>(".brief-hub-tip-doc")];
      expect(names.map((el) => el.textContent)).toEqual(["Document A", "Document C"]);
      expect(names.map((el) => el.style.getPropertyValue("--doc"))).toEqual(["#111111", "#333333"]);
      expect(card.querySelector(".brief-hub-tip-figures")?.textContent).toBe(
        "36 target pairs: 83% aligned, 17% partially aligned, 0% potential misalignment",
      );
    });
  });

  it("on the map, a named target is a way to its row, and a block to its pair of documents", () => {
    withField(() => {
      const onOpenDocPair = vi.fn();
      renderHub({ onOpenDocPair });
      enter("apart");
      const layout = layoutHub({ kind: "map", side: "apart", focus: { kind: "top" } }, hubParticles(DATA), DATA, 800, 500);
      const b6 = layout.marks.find((m) => m.id === "B6")!;
      const name = screen.getByText(/Commitment B6/, { selector: ".brief-hub-mark-name" });
      expect(name.closest("[data-mark]")?.textContent).toBe("6 Commitment B6 Verbatim text of commitment B6.7");
      fireEvent.click(field(), { clientX: b6.labelX - 4, clientY: b6.labelY });
      expect(stage()).toBe("map:apart:target:B6");
      const row = within(step("apart")).getAllByTestId("hub-apart-row")[0];
      expect(within(row).getByRole("button", { pressed: true })).toBeTruthy();
      // A single pair's square opens its whole block: the two documents.
      const i = DATA.scope.comparisons.findIndex((x) => x.a.id === "B6" && x.b.id === "C2");
      fireEvent.click(field(), { clientX: layout.x[i], clientY: layout.y[i] });
      expect(onOpenDocPair).toHaveBeenCalledWith("B", "C");
    });
  });

  it("heads each side and the documents with a grey title alone, no finding in a headline", () => {
    renderHub();
    for (const [name, title] of [
      ["reinforce", "What works well together"],
      ["apart", "Areas of potential misalignment"],
      ["documents", "Alignment by document"],
    ] as const) {
      const headings = within(step(name)).getAllByRole("heading", { level: 2 });
      expect(headings.map((h) => h.textContent)).toEqual([title]);
      expect(headings[0]).toHaveClass("brief-hub-kicker");
      expect(step(name).firstElementChild).toBe(headings[0]);
    }
  });

  it("marks in the list the one target the map highlights: the one pointed at, else the one kept", () => {
    renderHub();
    enter("apart");
    const rows = within(step("apart")).getAllByTestId("hub-apart-row");
    const lit = () => rows.filter((r) => r.getAttribute("data-lit") === "true").map((r) => rows.indexOf(r));
    expect(lit()).toEqual([]);
    fireEvent.click(within(rows[0]).getByRole("button", { pressed: false }));
    expect(lit()).toEqual([0]);
    fireEvent.pointerEnter(rows[1]);
    expect(lit()).toEqual([1]);
    fireEvent.pointerLeave(rows[1]);
    expect(lit()).toEqual([0]);
  });

  describe("a target picked on the map", () => {
    const at = (top: number, bottom: number) =>
      (() => ({ top, bottom, left: 0, right: 400, width: 400, height: bottom - top, x: 0, y: top, toJSON() {} })) as () => DOMRect;
    const pickB6OnTheMap = () => {
      const layout = layoutHub({ kind: "map", side: "apart", focus: { kind: "top" } }, hubParticles(DATA), DATA, 800, 500);
      const b6 = layout.marks.find((m) => m.id === "B6")!;
      fireEvent.click(field(), { clientX: b6.labelX - 4, clientY: b6.labelY });
    };

    it("brings its row, open, to the middle of the window when the row is out of view", () => {
      withField(() => {
        renderHub();
        enter("apart");
        const row = within(step("apart")).getAllByTestId("hub-apart-row")[0];
        // Scrolled past: the row sits above the window.
        row.getBoundingClientRect = at(-240, -60);
        const scroll = vi.mocked(Element.prototype.scrollIntoView);
        scroll.mockClear();
        pickB6OnTheMap();
        expect(within(row).getByRole("button", { pressed: true })).toBeTruthy();
        expect(scroll.mock.contexts).toContain(row);
        expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
      });
    });

    it("leaves a row in view where it is", () => {
      withField(() => {
        renderHub();
        enter("apart");
        const row = within(step("apart")).getAllByTestId("hub-apart-row")[0];
        row.getBoundingClientRect = at(200, 380);
        const scroll = vi.mocked(Element.prototype.scrollIntoView);
        scroll.mockClear();
        pickB6OnTheMap();
        expect(within(row).getByRole("button", { pressed: true })).toBeTruthy();
        expect(scroll).not.toHaveBeenCalled();
      });
    });

    it("letting it go on the map moves nothing", () => {
      withField(() => {
        renderHub();
        enter("apart");
        const row = within(step("apart")).getAllByTestId("hub-apart-row")[0];
        row.getBoundingClientRect = at(-240, -60);
        pickB6OnTheMap();
        const scroll = vi.mocked(Element.prototype.scrollIntoView);
        scroll.mockClear();
        pickB6OnTheMap();
        expect(within(row).getByRole("button", { pressed: false })).toBeTruthy();
        expect(scroll).not.toHaveBeenCalled();
      });
    });
  });

  it("pointing at a target writes its count in each block of the map it crosses", () => {
    withField(() => {
      renderHub();
      enter("apart");
      const row = within(step("apart")).getAllByTestId("hub-apart-row")[0];
      fireEvent.pointerEnter(row);
      expect(stage()).toBe("map:apart:target:B6");
      const counts = [...document.querySelectorAll("[data-count]")].map((el) => el.textContent);
      expect(counts).toEqual(["1", "6"]);
    });
  });

  it("a row reached by keyboard brings its target forward, as pointing does", () => {
    renderHub();
    enter("reinforce");
    const row = within(step("reinforce")).getAllByTestId("hub-strong-row")[1];
    const button = within(row).getByRole("button", { pressed: false });
    fireEvent.focus(button);
    expect(stage()).toBe("map:reinforce:target:C3");
    expect(row.getAttribute("data-hovered")).toBe("true");
    fireEvent.blur(button);
    expect(stage()).toBe("map:reinforce:top");
  });

  it("opens the strongest alignments on how few of all the targets carry half of them, as the other side does", () => {
    const concentrated = {
      ...DATA,
      strongConcentration: { ...DATA.strongConcentration, total: 36, share: 0.5, top: ["C1", "C3"], concentrated: true },
    };
    renderHub({}, concentrated);
    const sub = within(step("reinforce")).getByRole("heading", { level: 3 });
    expect(sub.textContent).toBe(`50% of the 36 strong alignments involve 2 of the ${DATA.scope.commitments.length} targets.`);
    cleanup();
    // Spread over many targets, the list keeps its title.
    renderHub();
    expect(within(step("reinforce")).getByRole("heading", { level: 3 }).textContent).toBe("Strongest alignments");
    cleanup();
    // So it does when the figure would count more targets than the list can show.
    const nine = Array.from({ length: 9 }, (_, i) => `T${i}`);
    renderHub({}, { ...DATA, strongConcentration: { ...concentrated.strongConcentration, top: nine } });
    expect(within(step("reinforce")).getByRole("heading", { level: 3 }).textContent).toBe("Strongest alignments");
  });

  it("lists every target the strong headline names on the map, when it names seven or eight", () => {
    const ids = DATA.strongest.map((r) => r.commitment.id);
    expect(ids.length).toBeGreaterThanOrEqual(8);
    const withTop = (top: string[]) => ({
      ...DATA,
      strongConcentration: { ...DATA.strongConcentration, concentrated: true, top },
    });
    const { unmount } = render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub data={withTop(ids.slice(0, 7))} />
      </NextIntlClientProvider>,
    );
    expect(within(step("reinforce")).getAllByTestId("hub-strong-row")).toHaveLength(7);
    unmount();
    // More than the map names from a headline: eight rows, as the other side lists.
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub data={withTop([...ids.slice(0, 8), "X9"])} />
      </NextIntlClientProvider>,
    );
    expect(within(step("reinforce")).getAllByTestId("hub-strong-row")).toHaveLength(8);
  });

  it("lists every target a concentrated finding names, when they are more than six", () => {
    const top = ["X1", "X2", "X3", "X4", "X5", "X6", "X7"];
    const data = { ...DATA, concentration: { ...DATA.concentration, top, concentrated: true } };
    const commitments = Array.from({ length: 8 }, (_, i) => ({ ...DATA.commitments[i % DATA.commitments.length] }));
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub data={{ ...data, commitments: commitments.map((c, i) => ({ ...c, commitment: { ...c.commitment, id: `X${i + 1}` } })) }} />
      </NextIntlClientProvider>,
    );
    expect(within(step("apart")).getAllByTestId("hub-apart-row")).toHaveLength(7);
  });

  it("sums up the document at the centre, its partner's name opening the pair", () => {
    const onOpenDocPair = vi.fn();
    renderHub({ onOpenDocPair });
    enter("documents");
    expect(screen.getByTestId("hub-focus").textContent).toBe(
      "Document A: 75% of its 72 target pairs are aligned; 8% show potential misalignment, the highest share with Document B (17%).",
    );
    fireEvent.click(within(screen.getByTestId("hub-focus")).getByRole("button", { name: "Document B" }));
    expect(onOpenDocPair).toHaveBeenLastCalledWith("A", "B");
  });

  it("around the document in focus, another document's name puts it in the centre", () => {
    withField(() => {
      renderHub();
      enter("documents");
      expect(stage()).toBe("doc:A");
      const layout = layoutHub({ kind: "doc", doc: "A" }, hubParticles(DATA), DATA, 800, 500);
      const c = layout.groups.find((g) => g.key === "C")!;
      fireEvent.click(field(), { clientX: (c.x0 + c.x1) / 2, clientY: c.y0 - 20 });
      expect(stage()).toBe("doc:C");
      const rowC = within(step("documents")).getAllByTestId("brief-doc-row").find((r) => r.getAttribute("data-doc") === "C")!;
      expect(within(rowC).getByRole("button", { expanded: true })).toBeTruthy();
    });
  });

  it("keeps a translated finding translated, with its documents still linked", () => {
    render(
      <NextIntlClientProvider locale="es" messages={es} timeZone="UTC">
        <Hub data={DATA} />
      </NextIntlClientProvider>,
    );
    const together = within(step("map")).getByRole("heading");
    // Spanish sets a no-break space before the percent sign.
    expect(together.textContent).toMatch(/^Document A y Document C son los más alineados: 83\s%/);
    expect(within(together).getByRole("button", { name: "Document C" })).toBeTruthy();
  });

  it("follows a selection without potential misalignment, and one that adds it back", () => {
    const calm = buildBriefData(SOURCE, scopeOf(SOURCE, ["A", "C"]), null);
    expect(calm.counts.apart).toBe(0);
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub data={calm} />
      </NextIntlClientProvider>,
    );
    expect(within(step("apart")).getByRole("heading", { level: 2 }).textContent).toBe("Areas of potential misalignment");
    expect(within(step("apart")).getByText("No target shows potential misalignment.")).toBeTruthy();
    expect(within(step("apart")).queryAllByTestId("hub-apart-row")).toHaveLength(0);
    rerender(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub data={DATA} />
      </NextIntlClientProvider>,
    );
    enter("apart");
    expect(stage()).toBe("map:apart:top");
    expect(within(step("apart")).getAllByTestId("hub-apart-row")).toHaveLength(6);
    expect(within(step("apart")).queryByText("No target shows potential misalignment.")).toBeNull();
  });

  it("lets go of a picked target the selection no longer holds", () => {
    const { rerender } = renderHub();
    enter("apart");
    const rows = within(step("apart")).getAllByTestId("hub-apart-row");
    fireEvent.click(within(rows[0]).getByRole("button", { pressed: false }));
    expect(stage()).toBe("map:apart:target:B6");
    const withoutB = buildBriefData(SOURCE, scopeOf(SOURCE, ["A", "C"]), null);
    rerender(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub data={withoutB} />
      </NextIntlClientProvider>,
    );
    expect(stage()).toBe("map:apart:top");
  });

  it("lets go of a picked target whose pairs on that side the selection drops", () => {
    const { rerender } = renderHub();
    enter("apart");
    const a6 = within(step("apart"))
      .getAllByTestId("hub-apart-row")
      .find((r) => r.textContent?.includes("Commitment A6"))!;
    fireEvent.click(within(a6).getByRole("button", { pressed: false }));
    expect(stage()).toBe("map:apart:target:A6");
    // Without document B, A6 stays in the brief with no potential misalignment left.
    const withoutB = buildBriefData(SOURCE, scopeOf(SOURCE, ["A", "C"]), null);
    rerender(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub data={withoutB} />
      </NextIntlClientProvider>,
    );
    expect(stage()).toBe("map:apart:top");
  });

  it("builds the hub around the document the reader picks", () => {
    renderHub();
    enter("documents");
    expect(stage()).toBe("doc:A");
    const rowB = within(step("documents")).getAllByTestId("brief-doc-row").find((r) => r.getAttribute("data-doc") === "B")!;
    fireEvent.click(within(rowB).getByRole("button", { expanded: false }));
    expect(stage()).toBe("doc:B");
  });
});

describe("Hub: two documents compared", () => {
  /** The hub with the comparison held as the brief holds it. */
  function Compared({ data = DATA, onOpenDocPair = vi.fn(), start = NO_COMPARE }: {
    data?: typeof DATA;
    onOpenDocPair?: (a: string, b: string) => void;
    start?: DocCompare;
  }) {
    const [compare, setCompare] = useState<DocCompare>(start);
    return (
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <Hub
          data={data}
          compare={compare}
          onCompare={setCompare}
          onOpenDocPair={(a, b) => {
            setCompare({ a, b });
            onOpenDocPair(a, b);
          }}
        />
      </NextIntlClientProvider>
    );
  }
  const line = () => within(step("map")).getByRole("group", { name: "Compare two documents" });
  const choose = (side: "a" | "b", id: string) =>
    fireEvent.change(screen.getByTestId(`compare-${side}`), { target: { value: id } });
  const axisAt = (key: string) => {
    const a = layoutHub({ kind: "map" }, hubParticles(DATA), DATA, 800, 500).axis.find((x) => x.key === key)!;
    return a.edge === "row"
      ? { clientX: a.labelX - 4, clientY: a.labelY }
      : { clientX: a.labelX, clientY: a.labelY + a.labelHeight / 2 };
  };
  const on = () => [...document.querySelectorAll<HTMLElement>(".brief-hub-axis[data-on]")].map((el) => el.dataset.axis);

  it("offers any two documents by name in the map's step, and none where the headline already names the only pair", () => {
    render(<Compared />);
    const options = within(screen.getByTestId("compare-a")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Choose a document", ...DATA.scope.docs.map((d) => d.name)]);
    expect(within(line()).getByRole("combobox", { name: "First document" })).toBeTruthy();
    expect(within(line()).getByRole("combobox", { name: "Second document" })).toBeTruthy();
    cleanup();
    render(<Compared data={buildBriefData(SOURCE, scopeOf(SOURCE, ["A", "B"]), null)} />);
    expect(screen.queryByTestId("hub-compare")).toBeNull();
  });

  it("names a document's short name beside its name where the name does not hold it", () => {
    const data = {
      ...DATA,
      scope: {
        ...DATA.scope,
        docs: DATA.scope.docs.map((d) =>
          d.id === "B" ? { ...d, name: "National biodiversity targets for 2030", code: "NBSAP" } : d,
        ),
      },
    };
    render(<Compared data={data} />);
    const options = within(screen.getByTestId("compare-a")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toContain("National biodiversity targets for 2030 (NBSAP)");
  });

  it("gives two chosen documents their figures, and opens them only on request, in the order chosen", () => {
    const onOpenDocPair = vi.fn();
    render(<Compared onOpenDocPair={onOpenDocPair} />);
    enter("map");
    choose("a", "C");
    expect(stage()).toBe("map:doc:C");
    // The first document chosen is left out of the second choice.
    const second = within(screen.getByTestId("compare-b")).getAllByRole("option").map((o) => o.getAttribute("value"));
    expect(second).toEqual(["", "A", "B"]);
    expect(screen.queryByTestId("compare-figures")).toBeNull();
    choose("b", "A");
    expect(stage()).toBe("map:pair:C~A");
    expect(screen.getByTestId("compare-figures").textContent).toBe(
      "36 target pairs: 83% aligned, 17% partially aligned, 0% potential misalignment",
    );
    expect(onOpenDocPair).not.toHaveBeenCalled();
    fireEvent.click(within(line()).getByRole("button", { name: "Open the comparison" }));
    expect(onOpenDocPair).toHaveBeenCalledWith("C", "A");
  });

  it("on the map, a first name holds its document, a second opens the two, a chosen name lets go", () => {
    withField(() => {
      const onOpenDocPair = vi.fn();
      render(<Compared onOpenDocPair={onOpenDocPair} />);
      enter("map");
      fireEvent.click(field(), axisAt("A"));
      expect(stage()).toBe("map:doc:A");
      expect((screen.getByTestId("compare-a") as HTMLSelectElement).value).toBe("A");
      expect(on()).toEqual(["A"]);
      fireEvent.click(field(), axisAt("C"));
      expect(onOpenDocPair).toHaveBeenLastCalledWith("A", "C");
      expect(stage()).toBe("map:pair:A~C");
      // The chosen block's documents stay marked on the map's edges.
      expect(on().sort()).toEqual(["A", "C"]);
      fireEvent.click(field(), axisAt("A"));
      expect(stage()).toBe("map:doc:C");
      fireEvent.click(field(), axisAt("C"));
      expect(stage()).toBe("map");
      expect(onOpenDocPair).toHaveBeenCalledTimes(1);
    });
  });

  it("says on the cards what selecting does, and a block opens in the order the reader chose", () => {
    withField(() => {
      const onOpenDocPair = vi.fn();
      render(<Compared onOpenDocPair={onOpenDocPair} start={{ a: "C", b: null }} />);
      enter("map");
      fireEvent.pointerMove(field(), axisAt("A"));
      expect(screen.getByRole("presentation").querySelector(".brief-hub-tip-action")?.textContent).toBe(
        "Select to compare with Document C",
      );
      fireEvent.pointerMove(field(), axisAt("C"));
      expect(screen.getByRole("presentation").querySelector(".brief-hub-tip-action")?.textContent).toBe(
        "Select to leave out of the comparison",
      );
      const block = layoutHub({ kind: "map" }, hubParticles(DATA), DATA, 800, 500).groups.find((g) => g.key === "A<->C")!;
      const middle = { clientX: (block.x0 + block.x1) / 2, clientY: (block.y0 + block.y1) / 2 };
      fireEvent.pointerMove(field(), middle);
      expect(screen.getByRole("presentation").querySelector(".brief-hub-tip-action")?.textContent).toBe(
        "Open the comparison",
      );
      fireEvent.click(field(), middle);
      expect(onOpenDocPair).toHaveBeenCalledWith("C", "A");
    });
  });

  it("lets a rating chosen in the overall picture come before a held comparison", () => {
    render(<Compared start={{ a: "A", b: "C" }} />);
    enter("map");
    expect(stage()).toBe("map:pair:A~C");
    fireEvent.click(screen.getByRole("button", { name: "67% aligned" }));
    enter("map");
    expect(stage()).toBe("map:tone:reinforce");
  });
});
