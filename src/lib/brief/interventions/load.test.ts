import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { readInterventionsAt } from "./load";
import { fileFixture } from "./test-fixture";

function dirWith(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "interventions-"));
  for (const [name, value] of Object.entries(files)) writeFileSync(join(dir, name), JSON.stringify(value));
  return dir;
}

describe("a country's list of options on disk", () => {
  it("is read from the file beside the country's analysis", () => {
    const dir = dirWith({ "intervention_options.json": fileFixture() });
    expect(readInterventionsAt(dir, "en")?.options).toHaveLength(3);
  });

  it("is read in the page's language where a translated list exists", () => {
    const translated = fileFixture();
    (translated.options[0] as Record<string, unknown>).title = "Explorar condiciones de ubicación";
    const dir = dirWith({ "intervention_options.json": fileFixture(), "intervention_options.es.json": translated });
    expect(readInterventionsAt(dir, "es")?.options[0].title).toBe("Explorar condiciones de ubicación");
    expect(readInterventionsAt(dir, "en")?.options[0].title).toBe("Explore siting conditions for land conversion");
  });

  it("is no list in a language it has not been translated into, or where there is no file", () => {
    const dir = dirWith({ "intervention_options.json": fileFixture() });
    expect(readInterventionsAt(dir, "mn")).toBeNull();
    expect(readInterventionsAt(dirWith({}), "en")).toBeNull();
    expect(readInterventionsAt(dirWith({ "intervention_options.json": { schema: 1, status: "none", options: [] } }), "en")).toBeNull();
  });

  it("refuses a language that is not a plain code", () => {
    const dir = dirWith({ "intervention_options.json": fileFixture() });
    expect(readInterventionsAt(dir, "../en")).toBeNull();
  });
});
