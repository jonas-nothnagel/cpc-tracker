import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { COUNTRIES } from "@/config/countries";
import { derivePaths, getCountryDashboardPayload } from "@/lib/dashboard-data";
import { buildBriefSource } from "../source";
import { evidenceNames } from "./evidence";
import { loadInterventions } from "./load";
import { proseOf, translationDrift } from "./translation-check";

// A country with a page in a second language shows its recommendations there
// from a translated copy of the English list
// (python/scripts/translate_interventions.py). The copy must be the English
// list with its prose translated and nothing else changed: a reader's
// shortlist is kept by id and contentHash whatever the language, and an
// English list re-run while its translation stays is a stale translation.
const PAGES = COUNTRIES.filter((c) => c.visible).flatMap((c) =>
  (c.languages ?? []).flatMap((locale) => (loadInterventions(c.id, "en") ? [[c.id, c.name, locale] as const] : [])),
);

// Words the tool does not use for a potential misalignment, in each language.
const BANNED: Record<string, RegExp> = {
  es: /\b(contradic\w*|conflict\w*|tensi[oó]n(es)?)\b/i,
  mn: /зөрчил/i,
};

function raw(countryId: string, locale: string): unknown {
  const derived = derivePaths(null, countryId);
  if (derived.kind !== "country") throw new Error(countryId);
  const name = locale === "en" ? "intervention_options.json" : `intervention_options.${locale}.json`;
  return JSON.parse(readFileSync(join(derived.paths.outputDir, name), "utf8"));
}

describe("the recommendations on a country's page in its own language", () => {
  it("exist for Panama in Spanish and Mongolia in Mongolian", () => {
    expect(PAGES.map(([id, , locale]) => `${id}:${locale}`)).toEqual(expect.arrayContaining(["panama:es", "mongolia:mn"]));
  });

  it.each(PAGES)("in %s (%s, %s) are the English list with its prose translated, nothing else", (id, _name, locale) => {
    expect(loadInterventions(id, locale)).not.toBeNull();
    expect(translationDrift(raw(id, "en"), raw(id, locale))).toEqual([]);
  });

  it.each(PAGES)("in %s (%s, %s) are written in that language, with no em dash and no banned word", (id, _name, locale) => {
    const english = loadInterventions(id, "en")!.options;
    const translated = loadInterventions(id, locale)!.options;
    translated.forEach((option, i) => {
      expect(option.title).not.toBe(english[i].title);
      for (const text of proseOf(option)) {
        expect(text).not.toContain("—");
        expect(text).not.toMatch(BANNED[locale]);
      }
    });
  });

  it.each(PAGES)("in %s (%s, %s) name each block's areas and themes as the brief does in that language", (id, name, locale) => {
    const file = loadInterventions(id, locale)!;
    const result = getCountryDashboardPayload(id, locale, null);
    if (result.kind !== "ok") throw new Error(`${id}: ${result.error}`);
    const data = result.payload.data as unknown as Record<string, unknown>;
    const source = buildBriefSource({ countryId: id, countryName: name, data, locale });
    const names = evidenceNames(file, data, source, []);
    for (const option of file.options) {
      const basis = option.basis;
      if (!basis) continue;
      const shown = basis.type === "spending" ? [[basis.area, basis.areaName]] : basis.themes.map((t) => [t.id, t.name]);
      for (const [category, english] of shown) {
        expect(names.categories?.[category], `${id} ${locale} ${category}`).toBeTruthy();
        expect(names.categories?.[category]).not.toBe(english);
      }
    }
  });
});
