import { describe, expect, it } from "vitest";
import { scopeOf } from "@/lib/brief/compute";
import { briefFixture } from "@/lib/brief/test-fixture";
import type { EvidenceNames } from "./evidence";
import { optionsReach } from "./reach";
import { optionFixture } from "./test-fixture";
import { parseInterventionsFile, type InterventionOption } from "./types";

// The brief's fixture: documents A, B and C with targets A1 to C6.
const SOURCE = briefFixture();
const SCOPE = scopeOf(SOURCE, ["A", "B", "C"]);
const flaggedOf = (id: string) =>
  SCOPE.comparisons.filter((c) => c.level === "flagged" && (c.a.id === id || c.b.id === id));
// Two targets that take part in potential misalignments, and one of their pairs.
const [first] = SCOPE.comparisons.filter((c) => c.level === "flagged");
const A = first.a.id;
const B = first.b.id;
const PAIR = [A, B].sort().join("__");
// The documents the brief shows by default.
const DEFAULT = ["A", "B", "C"];

function options(...raw: Record<string, unknown>[]): InterventionOption[] {
  return parseInterventionsFile({ schema: 1, status: "ok", builtAt: "", options: raw })!.options;
}

const NAMES: EvidenceNames = {
  pairs: { [PAIR]: { a: A, b: B, level: "flagged" }, [`BER_1__${A}`]: { a: A, b: "BER_1", level: "high" } },
  items: { BER_1: { label: "101 Forests", kind: "budget" } },
  rows: { NT01: { number: "1", target: "C1", text: "National target one." }, NT09: { number: "9", target: null, text: "" } },
  docPairs: {},
  areas: {},
  // c1 serves both of opt1's pairs.
  contracts: { [PAIR]: ["c1", "c2", "c3", "c4"], [`BER_1__${A}`]: ["c1", "c5"] },
};

describe("how far each option reaches into the brief's potential misalignments", () => {
  const list = options(
    optionFixture({ id: "opt1", evidence: [{ type: "pair", ids: [PAIR, `BER_1__${A}`] }, { type: "nationalTarget", ids: ["NT01", "NT09"] }] }),
    optionFixture({ id: "opt2", evidence: [{ type: "target", ids: [A] }, { type: "pair", ids: [PAIR] }] }),
  );
  const reach = optionsReach(list, NAMES, SCOPE, DEFAULT);

  it("counts the potential misalignments its targets take part in, each pair once", () => {
    const acted = new Set([A, B, "C1"]);
    const expected = SCOPE.comparisons.filter((c) => c.level === "flagged" && (acted.has(c.a.id) || acted.has(c.b.id))).length;
    expect(reach.byOption.opt1.targets).toEqual([A, B, "C1"]);
    expect(reach.byOption.opt1.misalignments).toBe(expected);
    expect(reach.byOption.opt2.misalignments).toBe(new Set([...flaggedOf(A), ...flaggedOf(B)]).size);
  });

  it("counts its budget lines, the contracts serving its pairs (each once) and its national report rows", () => {
    expect(reach.byOption.opt1).toMatchObject({ budgetLines: 1, contracts: 5, rows: ["1", "9"] });
    expect(reach.byOption.opt2).toMatchObject({ budgetLines: 0, contracts: 4, rows: [] });
  });

  it("states the whole list's reach over the brief's own figures", () => {
    const acted = new Set([A, B, "C1"]);
    expect(reach.total).toEqual({
      options: 2,
      targets: 3,
      misalignments: SCOPE.comparisons.filter((c) => c.level === "flagged" && (acted.has(c.a.id) || acted.has(c.b.id))).length,
      scopeMisalignments: SCOPE.comparisons.filter((c) => c.level === "flagged").length,
      others: 0,
    });
  });

  it("lists an option while every document it rests on is shown, and counts only the options listed", () => {
    expect(reach.byOption.opt1.shown).toBe(true);
    // Hiding the document of opt1's report row target (C1) takes opt1 out;
    // opt2 rests on A and B only.
    const docs = [first.a.doc, first.b.doc].filter((d, i, all) => all.indexOf(d) === i);
    const narrow = scopeOf(SOURCE, docs);
    expect(docs).not.toContain("C");
    const out = optionsReach(list, NAMES, narrow, DEFAULT);
    expect(out.byOption.opt1.shown).toBe(false);
    expect(out.byOption.opt2.shown).toBe(true);
    expect(out.total.options).toBe(1);
    expect(out.total.targets).toBe(2);
    expect(out.byOption.opt1.targets.every((id) => narrow.commitments.some((c) => c.id === id))).toBe(true);
  });

  it("hides an option when a document of its target pairs is hidden", () => {
    const out = optionsReach(list, NAMES, scopeOf(SOURCE, [first.a.doc]), DEFAULT);
    expect(first.a.doc).not.toBe(first.b.doc);
    expect(out.byOption.opt2.shown).toBe(false);
    expect(out.total).toMatchObject({ options: 0, targets: 0, misalignments: 0 });
  });
});

describe("an option resting on the spending table or the human rights themes", () => {
  const spending = {
    type: "spending", lens: "globe", area: "g1", areaName: "Protected areas", targets: 3, placed: 9,
    targetShare: 0.333, spendShare: 0.02, years: [2020, 2021],
  };
  const coverage = {
    type: "coverage", lens: "hr", engaged: 4, total: 18,
    themes: [{ id: "hr_a", name: "Access to justice", targets: 0 }, { id: "hr_b", name: "Gender equality", targets: 4 }],
  };
  const list = options(
    optionFixture({ id: "opt2", evidence: [{ type: "target", ids: [A] }, { type: "pair", ids: [PAIR] }] }),
    optionFixture({ id: "spend", kind: "funding_pathway", area: "finance", evidence: [{ type: "areaSpending", ids: ["spend:g1"] }], basis: spending }),
    optionFixture({ id: "cover", evidence: [{ type: "lensCoverage", ids: ["coverage:hr"] }], basis: coverage }),
  );

  it("is listed on the brief's default documents and counted apart from the others", () => {
    const reach = optionsReach(list, NAMES, SCOPE, DEFAULT);
    expect(reach.byOption.spend.shown).toBe(true);
    expect(reach.byOption.cover.shown).toBe(true);
    expect(reach.total.options).toBe(1);
    expect(reach.total.others).toBe(2);
    expect(reach.total.targets).toBe(2);
  });

  it("leaves when a document is switched off and comes back when it is on again", () => {
    const off = optionsReach(list, NAMES, scopeOf(SOURCE, ["A", "B"]), DEFAULT);
    expect(off.byOption.spend.shown).toBe(false);
    expect(off.byOption.cover.shown).toBe(false);
    expect(off.total.others).toBe(0);
    const on = optionsReach(list, NAMES, scopeOf(SOURCE, ["C", "B", "A"]), DEFAULT);
    expect(on.byOption.spend.shown).toBe(true);
    expect(on.total.others).toBe(2);
  });

  it("is not listed beside a document the brief hides by default", () => {
    const more = optionsReach(list, NAMES, SCOPE, ["A", "B"]);
    expect(more.byOption.spend.shown).toBe(false);
  });
});
