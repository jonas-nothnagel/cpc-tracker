import { describe, expect, it } from "vitest";
import { proseOf, translationDrift } from "./translation-check";
import { fileFixture } from "./test-fixture";

type Option = Record<string, unknown> & { check: { unsupportedClaims: string[] }; basis?: Record<string, unknown> };

function translated(change: (options: Option[]) => void = () => {}) {
  const file = fileFixture();
  const options = file.options as Option[];
  for (const o of options) {
    o.title = `ES ${o.title}`;
    o.reasoning = `ES ${o.reasoning}`;
    o.check.unsupportedClaims = o.check.unsupportedClaims.map((c) => `ES ${c}`);
  }
  change(options);
  return file;
}

describe("a translated list beside its English one", () => {
  it("is current when only its prose differs", () => {
    expect(translationDrift(fileFixture(), translated())).toEqual([]);
  });

  it("is stale when an option's wording changed in English since", () => {
    const drift = translationDrift(fileFixture(), translated((o) => (o[1].contentHash = "0ld0ld0ld0ld")));
    expect(drift).toEqual(["option 2 (aaaaaaaaaaa2): contentHash differs"]);
  });

  it("is stale when the English list gained, lost or reordered an option", () => {
    expect(translationDrift(fileFixture(), translated((o) => o.pop()))).toEqual(["3 options in English, 2 translated"]);
    const swapped = translationDrift(fileFixture(), translated((o) => o.reverse()));
    expect(swapped).toEqual([
      "option 1: aaaaaaaaaaa1 in English, aaaaaaaaaaa3 translated",
      "option 3: aaaaaaaaaaa3 in English, aaaaaaaaaaa1 translated",
    ]);
  });

  it("is wrong when a field outside the prose differs", () => {
    const drift = translationDrift(fileFixture(), translated((o) => (o[0].confidence = "high")));
    expect(drift).toEqual(["option 1 (aaaaaaaaaaa1): confidence differs"]);
  });

  it("may carry a quote's translation and nothing else beside the English quote", () => {
    const english = fileFixture();
    (english.options[2] as Option).quote = { row: "NT01", text: "Capacity is thin." };
    const ok = translated((o) => (o[2].quote = { row: "NT01", text: "Capacity is thin.", translation: "Чадавх сул." }));
    expect(translationDrift(english, ok)).toEqual([]);
    const reworded = translated((o) => (o[2].quote = { row: "NT01", text: "La capacidad es escasa." }));
    expect(translationDrift(english, reworded)).toEqual(["option 3 (aaaaaaaaaaa3): quote differs"]);
  });

  it("reads the prose of an option: the four fields and the claims", () => {
    const option = fileFixture().options[1] as Option;
    expect(proseOf(option)).toEqual([
      option.title,
      option.intervention,
      option.reasoning,
      option.checkFirst,
      "the line covers all forests",
    ]);
  });
});
