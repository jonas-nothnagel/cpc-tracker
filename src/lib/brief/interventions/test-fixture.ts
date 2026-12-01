/** A small list of options for the tests of the interventions page. */

export function optionFixture(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "aaaaaaaaaaa1",
    contentHash: "c0ffee000001",
    kind: "policy_adjustment",
    area: "alignment",
    title: "Explore siting conditions for land conversion",
    intervention: "Consider adding a siting condition to A_1. The change would sit in document A.",
    reasoning: "A_1__B_1 is read as a potential misalignment over land. NT01 states that planning is fragmented.",
    checkFirst: "Whether the land under A_1 overlaps areas under B_1.",
    evidence: [
      { type: "target", ids: ["A_1", "B_1"] },
      { type: "pair", ids: ["A_1__B_1"] },
    ],
    confidence: "medium",
    check: { verdict: "supported", unsupportedClaims: [] },
    ...over,
  };
}

export function fileFixture(): Record<string, unknown> & { options: unknown[] } {
  return {
    schema: 1,
    promptVersion: 1,
    provider: "anthropic",
    model: "claude-opus-5-5",
    servedBy: ["claude-opus-5-5"],
    builtAt: "2026-11-20T12:00:00Z",
    country: "demo",
    countryName: "Demo",
    evidenceHash: "0123456789abcdef",
    asked: { min: 5, max: 10 },
    status: "ok",
    options: [
      optionFixture(),
      optionFixture({
        id: "aaaaaaaaaaa2",
        contentHash: "c0ffee000002",
        kind: "funding_pathway",
        area: "finance",
        title: "Review the forest budget line against the target",
        // A pair's id holds its two ids in order ("BER_1" sorts before "B_2").
        evidence: [{ type: "pair", ids: ["BER_1__B_2"] }, { type: "nationalTarget", ids: ["NT01"] }],
        check: { verdict: "partly", unsupportedClaims: ["the line covers all forests"] },
        synthesisedTargets: ["B_2"],
      }),
      optionFixture({
        id: "aaaaaaaaaaa3",
        contentHash: "c0ffee000003",
        kind: "implementation_pathway",
        area: "implementation",
        title: "Explore how the reported action is sequenced",
        evidence: [{ type: "pair", ids: ["A_1__BTR_1"] }, { type: "docPair", ids: ["A<->B"] }, { type: "area", ids: ["globe:g1"] }],
        confidence: "low",
      }),
    ],
    rejected: [],
    corrections: [],
    calls: { draft: 1, retry: 0, check: 3, topUp: 0 },
  };
}
