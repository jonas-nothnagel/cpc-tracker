import { describe, expect, it } from "vitest";
import { clashOf } from "./clash";

const docOf = (id: string) => (id.startsWith("BER_") ? "budget" : id.slice(0, id.lastIndexOf("_")));

describe("the targets an option sets against each other, as two sides", () => {
  it("puts each document on one side, the one most pairs touch first", () => {
    // Mongolia's water option: irrigation and crops against livestock water.
    const clash = clashOf(
      [
        { a: "FSS_21", b: "NAP_10", level: "flagged" },
        { a: "FSS_21", b: "NDC_11", level: "flagged" },
        { a: "NAP_10", b: "SECTORAL_8", level: "flagged" },
        { a: "NDC_11", b: "SECTORAL_8", level: "flagged" },
      ],
      docOf,
    );
    expect(clash).toEqual({
      sides: [
        [
          { doc: "FSS", ids: ["FSS_21"] },
          { doc: "SECTORAL", ids: ["SECTORAL_8"] },
        ],
        [
          { doc: "NAP", ids: ["NAP_10"] },
          { doc: "NDC", ids: ["NDC_11"] },
        ],
      ],
      flagged: 4,
    });
  });

  it("orders a document's targets by their number and counts only potential misalignments", () => {
    const clash = clashOf(
      [
        { a: "FSS_29", b: "NBSAP_16", level: "flagged" },
        { a: "FSS_11", b: "NBSAP_16", level: "flagged" },
        { a: "BER_7", b: "FSS_11", level: "high" },
      ],
      docOf,
    );
    expect(clash!.sides[0]).toEqual([{ doc: "FSS", ids: ["FSS_11", "FSS_29"] }]);
    expect(clash!.sides[1]).toEqual([
      { doc: "NBSAP", ids: ["NBSAP_16"] },
      { doc: "budget", ids: ["BER_7"] },
    ]);
    expect(clash!.flagged).toBe(2);
  });

  it("is nothing without pairs, or when every pair stays inside one document", () => {
    expect(clashOf([], docOf)).toBeNull();
    expect(clashOf([{ a: "FSS_1", b: "FSS_2", level: "flagged" }], docOf)).toBeNull();
  });
});
