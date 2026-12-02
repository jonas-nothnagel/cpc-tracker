import { describe, expect, it } from "vitest";
import { parseInterventionsFile } from "./types";
import { optionFixture, fileFixture } from "./test-fixture";

describe("a country's list of intervention options, as read from its file", () => {
  it("keeps what the page shows of a well-formed list", () => {
    const file = parseInterventionsFile(fileFixture());
    expect(file).not.toBeNull();
    expect(file!.status).toBe("ok");
    expect(file!.builtAt).toBe("2026-11-20T12:00:00Z");
    expect(file!.options.map((o) => o.id)).toEqual(["aaaaaaaaaaa1", "aaaaaaaaaaa2", "aaaaaaaaaaa3"]);
    expect(file!.options[0]).toMatchObject({
      kind: "policy_adjustment",
      area: "alignment",
      confidence: "medium",
      check: { verdict: "supported", unsupportedClaims: [] },
      evidence: [
        { type: "target", ids: ["A_1", "B_1"] },
        { type: "pair", ids: ["A_1__B_1"] },
      ],
    });
    expect(file!.options[1].synthesisedTargets).toEqual(["B_2"]);
  });

  it("reads the national report's own words where an option quotes them, and nothing half-given", () => {
    const raw = fileFixture();
    raw.options = [
      optionFixture({ quote: { row: "NT16", text: "Harmful subsidies have been identified." } }),
      optionFixture({ id: "aaaaaaaaaaa2", quote: { row: "NT16", text: "" } }),
      optionFixture({ id: "aaaaaaaaaaa3" }),
    ];
    const [quoted, half, none] = parseInterventionsFile(raw)!.options;
    expect(quoted.quote).toEqual({ row: "NT16", text: "Harmful subsidies have been identified." });
    raw.options = [optionFixture({ quote: { row: "NT26", text: "Afectan humedales.", textEn: "They affect wetlands." } })];
    expect(parseInterventionsFile(raw)!.options[0].quote).toEqual({
      row: "NT26",
      text: "Afectan humedales.",
      textEn: "They affect wetlands.",
    });
    expect(half.quote).toBeUndefined();
    expect(none.quote).toBeUndefined();
  });

  it("reads when an option could act, and an option from before horizons as acting now", () => {
    const raw = fileFixture();
    raw.options = [optionFixture({ horizon: "next_revision" }), optionFixture({ id: "aaaaaaaaaaa2", horizon: "someday" }), optionFixture({ id: "aaaaaaaaaaa3" })];
    expect(parseInterventionsFile(raw)!.options.map((o) => o.horizon)).toEqual(["next_revision", "now", "now"]);
  });

  it("leaves out an option it cannot read and keeps the rest", () => {
    const raw = fileFixture();
    raw.options = [
      optionFixture({ id: "aaaaaaaaaaa1" }),
      optionFixture({ id: "aaaaaaaaaaa2", kind: "investment" }),
      optionFixture({ id: "aaaaaaaaaaa3", title: "" }),
      optionFixture({ id: "aaaaaaaaaaa4", evidence: [{ type: "contract", ids: ["x"] }] }),
      { id: "aaaaaaaaaaa5" },
    ];
    const file = parseInterventionsFile(raw);
    // An evidence group of an unknown type is dropped, not the option.
    expect(file!.options.map((o) => o.id)).toEqual(["aaaaaaaaaaa1", "aaaaaaaaaaa4"]);
    expect(file!.options[1].evidence).toEqual([]);
  });

  it("is no list when the run kept nothing, or the file is not a list at all", () => {
    expect(parseInterventionsFile({ ...fileFixture(), status: "none", options: [] })).toBeNull();
    expect(parseInterventionsFile({ ...fileFixture(), options: [] })).toBeNull();
    expect(parseInterventionsFile({ ...fileFixture(), schema: 2 })).toBeNull();
    expect(parseInterventionsFile(null)).toBeNull();
    expect(parseInterventionsFile([])).toBeNull();
  });
});

describe("an option resting on an evidence block", () => {
  const spending = {
    type: "spending", lens: "globe", area: "globe_9", areaName: "Sustainable use", targets: 93, placed: 250,
    targetShare: 0.372, spendShare: 0.0212, years: [2020, 2021], lines: ["Water"], byDocument: { "Food Security Programme": 30 },
    areas: [{ id: "globe_9", name: "Sustainable use", targetShare: 0.372, spendShare: 0.0212 }],
  };
  const coverage = {
    type: "coverage", lens: "hr", engaged: 51, total: 250,
    themes: [{ id: "hr_access_justice", name: "Access to justice", targets: 0 }],
  };
  const parse = (o: Record<string, unknown>) =>
    parseInterventionsFile({ schema: 1, status: "ok", builtAt: "", options: [optionFixture(), optionFixture({ id: "x", ...o })] })!.options;

  it("keeps the block's figures and its evidence ids", () => {
    const [, spend] = parse({ evidence: [{ type: "areaSpending", ids: ["spend:globe_9"] }], basis: spending });
    // What the pack alone needs (line names, counts by document, every area) stays behind.
    const core = Object.fromEntries(Object.entries(spending).filter(([key]) => !["lines", "byDocument", "areas"].includes(key)));
    expect(spend.basis).toEqual(core);
    expect(spend.evidence).toEqual([{ type: "areaSpending", ids: ["spend:globe_9"] }]);
    const [, cover] = parse({ evidence: [{ type: "lensCoverage", ids: ["coverage:hr"] }], basis: coverage });
    expect(cover.basis).toEqual(coverage);
  });

  it("leaves out an option whose figures it cannot read", () => {
    expect(parse({ basis: { ...spending, targetShare: "37%" } }).map((o) => o.id)).toEqual([optionFixture().id]);
    expect(parse({ basis: { ...coverage, themes: "none" } }).map((o) => o.id)).toEqual([optionFixture().id]);
    expect(parse({ basis: { type: "other" } }).map((o) => o.id)).toEqual([optionFixture().id]);
  });

  it("reads an option without a block as before", () => {
    expect(parse({}).every((o) => o.basis === undefined)).toBe(true);
  });
});
