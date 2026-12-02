import { describe, expect, it } from "vitest";
import { paginate } from "./sections";
import { DEFAULT_SECTIONS, SECTION_IDS } from "./selection";

describe("paginate", () => {
  it("lays the standard brief out on three pages, the policy areas last", () => {
    // The recommendations are the brief's last section on screen and are not
    // printed on the A4 pages, like the spending, the contracts and the
    // national report.
    expect(DEFAULT_SECTIONS).toEqual([
      "overall",
      "together",
      "aligned",
      "apart",
      "commitments",
      "areas",
      "spending",
      "contracts",
      "nr7",
      "options",
    ]);
    expect(SECTION_IDS.at(-1)).toBe("options");
    expect(paginate(DEFAULT_SECTIONS)).toEqual([
      { title: true, sections: ["overall", "together"] },
      { title: false, sections: ["aligned", "apart"] },
      { title: false, sections: ["commitments", "areas"] },
    ]);
  });

  it("leaves the documents side by side out of the standard brief, on offer in the menu", () => {
    expect(DEFAULT_SECTIONS).not.toContain("documents");
    expect(SECTION_IDS).toContain("documents");
  });

  it("moves a section that does not fit to the next page, keeping the order", () => {
    expect(paginate(["commitments", "documents", "apart"])).toEqual([
      { title: true, sections: ["commitments"] },
      { title: false, sections: ["documents", "apart"] },
    ]);
  });

  it("fills the space left on a page with a smaller section", () => {
    expect(paginate(["together", "overall", "apart"])).toEqual([
      { title: true, sections: ["together", "overall"] },
      { title: false, sections: ["apart"] },
    ]);
  });

  it("never prints a section shown on screen only", () => {
    expect(paginate(["overall", "contracts", "together"])).toEqual([
      { title: true, sections: ["overall", "together"] },
    ]);
  });

  it("prints a title page even without sections", () => {
    expect(paginate([])).toEqual([{ title: true, sections: [] }]);
  });

  it("keeps every printed section, in order, when all are chosen", () => {
    const pages = paginate(SECTION_IDS);
    expect(pages.flatMap((p) => p.sections)).toEqual([
      "overall",
      "together",
      "aligned",
      "apart",
      "commitments",
      "documents",
      "areas",
    ]);
    expect(SECTION_IDS).not.toContain("map");
    expect(pages).toHaveLength(4);
  });
});
