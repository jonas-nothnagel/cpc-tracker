import { describe, expect, it } from "vitest";
import {
  compareValue,
  compareWithin,
  defaultSelection,
  parseCompare,
  parseSelection,
  selectionQuery,
} from "./selection";
import type { BriefDocument, BriefLens, BriefSource } from "./source";

function doc(id: string, defaultOn = true): BriefDocument {
  return { id, code: id, name: id, full: id, color: "#000", count: 3, defaultOn };
}

function lens(id: BriefLens["id"]): BriefLens {
  return { id, taxonomyType: id, categories: [{ id: "c", name: "C" }], primary: { x: "c" } };
}

const SOURCE: BriefSource = {
  countryId: "panama",
  countryName: "Panama",
  commitments: [],
  documents: [doc("NP"), doc("PEG"), doc("PNSH"), doc("ENR", false), doc("HR", false)],
  comparisons: [],
  lenses: [lens("globe"), lens("gga")],
  themes: null,
  model: null,
};

describe("defaultSelection", () => {
  it("takes the documents on by default, the first lens and the standard sections", () => {
    expect(defaultSelection(SOURCE)).toEqual({
      docs: ["NP", "PEG", "PNSH"],
      lens: "globe",
      sections: ["overall", "together", "aligned", "apart", "commitments", "areas"],
    });
  });

  it("falls back to every document when fewer than two are on by default", () => {
    const source = { ...SOURCE, documents: [doc("A"), doc("B", false), doc("C", false)] };
    expect(defaultSelection(source).docs).toEqual(["A", "B", "C"]);
  });

  it("has no lens when the country has none", () => {
    expect(defaultSelection({ ...SOURCE, lenses: [] }).lens).toBeNull();
  });

  it("ends with the public contracts where the country has a contract record", () => {
    expect(defaultSelection({ ...SOURCE, contracts: true }).sections).toEqual([
      "overall",
      "together",
      "aligned",
      "apart",
      "commitments",
      "areas",
      "contracts",
    ]);
  });

  it("leaves the public contracts out where the country has no contract record", () => {
    expect(defaultSelection(SOURCE).sections).not.toContain("contracts");
  });

  it("offers the reviewed spending, before the public contracts, only where the country has a spending record", () => {
    expect(defaultSelection(SOURCE).sections).not.toContain("spending");
    expect(defaultSelection({ ...SOURCE, spending: true, contracts: true }).sections.slice(-3)).toEqual([
      "areas",
      "spending",
      "contracts",
    ]);
  });
});

describe("parseSelection", () => {
  it("keeps known documents in config order and ignores the rest", () => {
    expect(parseSelection({ docs: "HR,NP,XYZ" }, SOURCE).docs).toEqual(["NP", "HR"]);
  });

  it("falls back to the default documents when fewer than two remain", () => {
    expect(parseSelection({ docs: "NP" }, SOURCE).docs).toEqual(["NP", "PEG", "PNSH"]);
  });

  it("falls back to the default lens when the requested one is not available", () => {
    expect(parseSelection({ lens: "hr" }, SOURCE).lens).toBe("globe");
    expect(parseSelection({ lens: "gga" }, SOURCE).lens).toBe("gga");
  });

  it("drops unknown and repeated sections and keeps the given order", () => {
    expect(parseSelection({ sections: "apart,bogus,overall,apart" }, SOURCE).sections).toEqual([
      "apart",
      "overall",
    ]);
  });

  it("drops the retired map section from older links", () => {
    expect(parseSelection({ sections: "map,overall" }, SOURCE).sections).toEqual(["overall"]);
  });

  it("falls back to the standard sections when none survive", () => {
    expect(parseSelection({ sections: "bogus" }, SOURCE).sections).toEqual([
      "overall",
      "together",
      "aligned",
      "apart",
      "commitments",
      "areas",
    ]);
  });

  it("drops the policy-area section when the country has no lens", () => {
    const source = { ...SOURCE, lenses: [] };
    expect(parseSelection({ sections: "areas,overall" }, source).sections).toEqual(["overall"]);
  });

  it("keeps the public contracts from a link only where the country has a contract record", () => {
    expect(parseSelection({ sections: "contracts,overall" }, SOURCE).sections).toEqual(["overall"]);
    expect(parseSelection({ sections: "contracts,overall" }, { ...SOURCE, contracts: true }).sections).toEqual([
      "contracts",
      "overall",
    ]);
  });

  it("reads the first value of a repeated parameter", () => {
    expect(parseSelection({ lens: ["gga", "globe"] }, SOURCE).lens).toBe("gga");
  });
});

describe("selectionQuery", () => {
  it("is empty for the standard brief", () => {
    expect(selectionQuery(defaultSelection(SOURCE), SOURCE)).toBe("");
  });

  it("is empty for the standard brief with public contracts too", () => {
    const source = { ...SOURCE, contracts: true };
    expect(selectionQuery(defaultSelection(source), source)).toBe("");
  });

  it("writes only what differs from the standard brief and round-trips", () => {
    const selection = {
      docs: ["NP", "PEG", "ENR"],
      lens: "gga" as const,
      sections: ["apart" as const, "overall" as const],
    };
    const query = selectionQuery(selection, SOURCE);
    expect(query).toBe("docs=NP%2CPEG%2CENR&lens=gga&sections=apart%2Coverall");
    const params = Object.fromEntries(new URLSearchParams(query));
    expect(parseSelection(params, SOURCE)).toEqual(selection);
  });
});

describe("parseCompare", () => {
  const docs = ["NP", "PEG", "PNSH"];
  it("reads two documents of the brief in the order the link gives them", () => {
    expect(parseCompare({ compare: "PNSH~NP" }, docs)).toEqual({ a: "PNSH", b: "NP" });
  });
  it("ignores a document outside the brief, one document twice, and anything malformed", () => {
    for (const compare of ["NP~ENR", "NP~NP", "NP", "NP~PEG~PNSH", "~NP", ""]) {
      expect(parseCompare({ compare }, docs)).toBeNull();
    }
    expect(parseCompare({}, docs)).toBeNull();
  });
  it("round-trips through its link value", () => {
    const value = compareValue({ a: "PEG", b: "NP" });
    expect(value).toBe("PEG~NP");
    expect(parseCompare({ compare: value! }, docs)).toEqual({ a: "PEG", b: "NP" });
    expect(compareValue({ a: "PEG", b: null })).toBeNull();
  });
});

describe("compareWithin", () => {
  it("keeps a comparison whose documents stay, as the same object", () => {
    const compare = { a: "NP", b: "PEG" };
    expect(compareWithin(compare, ["NP", "PEG", "PNSH"])).toBe(compare);
  });
  it("lets go of a document that leaves the brief, keeping the other where it was chosen", () => {
    expect(compareWithin({ a: "NP", b: "PEG" }, ["PEG", "PNSH"])).toEqual({ a: null, b: "PEG" });
    expect(compareWithin({ a: "NP", b: "PEG" }, ["NP", "PNSH"])).toEqual({ a: "NP", b: null });
  });
});
