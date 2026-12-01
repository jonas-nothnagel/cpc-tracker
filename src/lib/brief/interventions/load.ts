/**
 * Server side only: a country's list of intervention options, beside its
 * pipeline outputs (python/output/{country}/{model}/), read once and kept
 * while unchanged on disk.
 *
 * English reads `intervention_options.json`. Another language reads its own
 * translated file (`intervention_options.es.json`) and has no list until one
 * exists: the page is not built in a language the options were not written in.
 */

import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { derivePaths } from "@/lib/dashboard-data";
import { parseInterventionsFile, type InterventionsFile } from "./types";

const cache = new Map<string, { mtime: number; value: InterventionsFile | null }>();

export function readInterventionsAt(dir: string, locale: string): InterventionsFile | null {
  if (!/^[a-z]{2}$/.test(locale)) return null;
  const path = join(dir, locale === "en" ? "intervention_options.json" : `intervention_options.${locale}.json`);
  if (!existsSync(path)) return null;
  const mtime = statSync(path).mtimeMs;
  const hit = cache.get(path);
  if (hit && hit.mtime === mtime) return hit.value;
  let value: InterventionsFile | null = null;
  try {
    value = parseInterventionsFile(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    value = null;
  }
  cache.set(path, { mtime, value });
  return value;
}

export function loadInterventions(countryId: string, locale: string): InterventionsFile | null {
  const derived = derivePaths(null, countryId);
  return derived.kind === "country" ? readInterventionsAt(derived.paths.outputDir, locale) : null;
}
