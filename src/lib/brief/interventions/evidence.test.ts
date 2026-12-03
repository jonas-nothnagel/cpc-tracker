import { describe, expect, it } from "vitest";
import { evidenceNames, knownRefs } from "./evidence";
import { parseInterventionsFile } from "./types";
import { fileFixture } from "./test-fixture";

const file = parseInterventionsFile(fileFixture())!;

const source = {
  commitments: [
    { id: "A_1", doc: "A", label: "Target 1", text: "Text of A 1." },
    { id: "B_1", doc: "B", label: "Target 1", text: "Text of B 1." },
    { id: "B_2", doc: "B", label: "Target 2", text: "Text of B 2." },
  ],
  documents: [
    { id: "A", code: "A", name: "Alpha plan" },
    { id: "B", code: "B", name: "Beta strategy" },
  ],
  lenses: [{ id: "globe", taxonomyType: "globe", categories: [{ id: "g1", name: "Protected areas" }] }],
};

const data = {
  targets: [
    { id: "A_1", sourceLabel: "Target 1" },
    { id: "BTR_1", sourceLabel: "Use of renewable energy sources" },
  ],
  budgetPseudoTargets: [{ id: "BER_1", sourceLabel: "101 Forests" }],
  alignment: [
    // Stored the other way round than the pair's id reads.
    { targetAId: "B_1", targetBId: "A_1", alignment: "flagged", description: "…" },
    { targetAId: "A_1", targetBId: "BTR_1", alignment: "flagged", description: "…" },
    { targetAId: "A_1", targetBId: "B_2", alignment: "medium", description: "…" },
  ],
  budgetAlignment: [{ targetAId: "B_2", targetBId: "BER_1", alignment: "high", description: "…" }],
};

const rows = [{ id: "NT01", number: "1", targetId: "B_1", reportText: "National target one." }];

describe("the names behind the ids a list of options cites", () => {
  const names = evidenceNames(file, data, source, rows);

  it("finds each cited pair with its sides in the stored order and its rating", () => {
    expect(names.pairs).toEqual({
      "A_1__B_1": { a: "B_1", b: "A_1", level: "flagged" },
      "A_1__BTR_1": { a: "A_1", b: "BTR_1", level: "flagged" },
      "BER_1__B_2": { a: "B_2", b: "BER_1", level: "high" },
    });
  });

  it("names the budget lines and reported actions those pairs hold, apart from the targets", () => {
    expect(names.items).toEqual({
      BTR_1: { label: "Use of renewable energy sources", kind: "action" },
      BER_1: { label: "101 Forests", kind: "budget" },
    });
  });

  it("names each cited national report row, document pair and thematic area", () => {
    expect(names.rows).toEqual({ NT01: { number: "1", target: "B_1", text: "National target one." } });
    expect(names.docPairs).toEqual({ "A<->B": { a: "A", b: "B" } });
    expect(names.areas).toEqual({ "globe:g1": "Protected areas" });
  });

  it("names the public contracts serving both targets of a cited pair", () => {
    const contracts = {
      faultline: [
        { contract: "c1", pairs: [["A_1", "B_1"]] },
        { contract: "c2", pairs: [["A_1", "B_1"], ["A_1", "BTR_1"]] },
      ],
      contracts: [
        { id: "c1", title: "Wells", year: 2024, value: 10 },
        { id: "c2", title: "Ponds", year: 2025, value: 20 },
      ],
    };
    const withContracts = evidenceNames(file, data, source, rows, contracts as never);
    expect(withContracts.contracts).toEqual({ A_1__B_1: ["c2", "c1"], A_1__BTR_1: ["c2"] });
    expect(names.contracts).toEqual({});
  });

  it("leaves out what the country's data does not hold", () => {
    const empty = evidenceNames(file, { targets: [], alignment: [] }, { ...source, lenses: [], documents: [] }, []);
    expect(empty).toEqual({ pairs: {}, items: {}, rows: {}, docPairs: {}, areas: {}, categories: {}, contracts: {} });
  });

  it("gives the page every id it may mark in the AI's text", () => {
    const known = knownRefs(names, source.commitments);
    expect([...known.targets]).toEqual(["A_1", "B_1", "B_2"]);
    expect(known.pairs["A_1__B_1"]).toEqual(["B_1", "A_1"]);
    expect([...known.rows]).toEqual(["NT01"]);
    expect([...known.items].sort()).toEqual(["BER_1", "BTR_1"]);
    expect(known.aliases).toEqual({});
  });

  it("knows a target by its id from the document onward, where the id carries a prefix", () => {
    const commitments = [
      { id: "panama_PEG_1", doc: "PEG" },
      { id: "panama_NP_34", doc: "NP" },
      { id: "NP_34", doc: "NP" }, // already an id of its own: never an alias for another
      { id: "FSS_29", doc: "FSS" }, // no prefix: nothing to shorten
    ];
    expect(knownRefs(names, commitments).aliases).toEqual({ PEG_1: "panama_PEG_1" });
  });
});
