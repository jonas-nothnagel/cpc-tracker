import { describe, expect, it } from "vitest";
import { refLabel, refSegments, type KnownRefs } from "./refs";

const KNOWN: KnownRefs = {
  targets: ["A_1", "A_10", "B_1", "panama_PEG_1"],
  pairs: { "A_1__B_1": ["A_1", "B_1"], "B_1__BER_P08": ["B_1", "BER_P08"] },
  rows: ["NT01"],
  items: ["BER_P08", "BTR_5"],
};

describe("the ids an AI text names, marked in place", () => {
  it("splits a text at every id it knows, leaving the AI's words as they are", () => {
    expect(refSegments("Consider revising A_1 against B_1.", KNOWN)).toEqual([
      "Consider revising ",
      { kind: "target", id: "A_1" },
      " against ",
      { kind: "target", id: "B_1" },
      ".",
    ]);
  });

  it("reads a pair as one reference, not as its two targets", () => {
    expect(refSegments("A_1__B_1 is read as a potential misalignment.", KNOWN)).toEqual([
      { kind: "pair", id: "A_1__B_1", a: "A_1", b: "B_1" },
      " is read as a potential misalignment.",
    ]);
  });

  it("takes the longest id where one starts another", () => {
    expect(refSegments("A_10 and A_1", KNOWN)).toEqual([
      { kind: "target", id: "A_10" },
      " and ",
      { kind: "target", id: "A_1" },
    ]);
  });

  it("marks a national report row, a budget line and a reported action", () => {
    expect(refSegments("NT01 and BTR_5 (PIOTA), with B_1__BER_P08.", KNOWN)).toEqual([
      { kind: "row", id: "NT01" },
      " and ",
      { kind: "item", id: "BTR_5" },
      " (PIOTA), with ",
      { kind: "pair", id: "B_1__BER_P08", a: "B_1", b: "BER_P08" },
      ".",
    ]);
  });

  it("leaves an id inside a longer word, and an unknown id, as text", () => {
    expect(refSegments("XA_1 and A_1x and C_9 and NT010", KNOWN)).toEqual(["XA_1 and A_1x and C_9 and NT010"]);
  });

  it("reads a target's id without its country prefix as that target", () => {
    // The AI shortens "panama_PEG_1" to "PEG_1"; the page still knows which target it means.
    const known = { ...KNOWN, aliases: { PEG_1: "panama_PEG_1" } };
    expect(refSegments("PEG_1 projects and panama_PEG_1.", known)).toEqual([
      { kind: "target", id: "panama_PEG_1" },
      " projects and ",
      { kind: "target", id: "panama_PEG_1" },
      ".",
    ]);
  });

  it("returns the text whole when nothing is known", () => {
    expect(refSegments("A_1 and B_1", { targets: [], pairs: {}, rows: [], items: [] })).toEqual(["A_1 and B_1"]);
  });
});

describe("a target's id as the page writes it", () => {
  it("is the document's code and the id's own number, without the underscores", () => {
    expect(refLabel("FSS_29", { id: "FSS", code: "FSS" })).toBe("FSS 29");
    expect(refLabel("panama_PEG_1", { id: "PEG", code: "PEG" })).toBe("PEG 1");
    expect(refLabel("NDC_Forests_1", { id: "NDC", code: "NDC" })).toBe("NDC Forests 1");
    // A code that ends in a number keeps the id's own number apart from it.
    expect(refLabel("SECTORAL_8", { id: "SECTORAL", code: "Vision 2050" })).toBe("Vision 2050 (8)");
  });

  it("is the id with spaces where the document is not part of it", () => {
    expect(refLabel("T_12", { id: "NDC", code: "NDC" })).toBe("T 12");
    expect(refLabel("BTR_5", undefined)).toBe("BTR 5");
  });
});
