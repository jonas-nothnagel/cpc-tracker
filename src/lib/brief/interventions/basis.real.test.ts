import { describe, expect, it } from "vitest";
import { COUNTRIES } from "@/config/countries";
import { getCountryDashboardPayload } from "@/lib/dashboard-data";
import { loadBerAreasByLens } from "../ber-areas";
import { loadBerNames } from "../ber-names";
import { buildBriefSource } from "../source";
import { spendingAreas, spendingSetup } from "../spending";
import { loadInterventions } from "./load";
import type { SpendingBasis } from "./types";

// A recommendation resting on the spending table carries the figures the
// pipeline computed for it (python/src/intervention_blocks.py). They must be
// the page's own: the spending section of the same brief, on its default
// documents, states the same shares for the same area (same share, same
// number). Read the way the brief page loads them (brief/page.tsx).
const WITH_SPENDING = COUNTRIES.filter((c) => c.visible).flatMap((c) => {
  const basis = loadInterventions(c.id, "en")?.options.find((o) => o.basis?.type === "spending")?.basis;
  return basis ? [[c.id, c.name, basis as SpendingBasis] as const] : [];
});

describe("the spending figures a recommendation stores", () => {
  it("exist for at least one country", () => {
    expect(WITH_SPENDING.map(([id]) => id)).toContain("countryx");
  });

  it.each(WITH_SPENDING)("equal the brief's spending section in %s", (id, name, basis) => {
    const result = getCountryDashboardPayload(id, "en", null);
    if (result.kind !== "ok") throw new Error(`${id}: ${result.error}`);
    const data = result.payload.data as unknown as Record<string, unknown>;
    const source = buildBriefSource({ countryId: id, countryName: name, data, locale: "en" });
    const setup = spendingSetup(data, source, { areas: loadBerAreasByLens(id), names: loadBerNames(id), locale: "en" });
    expect(setup).not.toBeNull();
    const docs = source.documents.filter((d) => d.defaultOn).map((d) => d.id);
    const table = spendingAreas(setup!, source, docs, basis.lens as "globe");
    const area = table.areas.find((a) => a.id === basis.area);
    expect(area?.name).toBe(basis.areaName);
    expect(table.placed).toBe(basis.placed);
    expect(area?.targets.length).toBe(basis.targets);
    expect(area!.targetShare.toFixed(3)).toBe(basis.targetShare.toFixed(3));
    expect(area!.spendShare.toFixed(3)).toBe(basis.spendShare.toFixed(3));
  });
});
