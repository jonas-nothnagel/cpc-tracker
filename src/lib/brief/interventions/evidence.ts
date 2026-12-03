/**
 * The names behind the ids a list of options cites, gathered once on the
 * server from the country's own data: each pair's two sides and rating, the
 * budget lines and reported actions among them, the national report rows,
 * document pairs and thematic areas. The page shows evidence by name and
 * opens it in the brief's panels; it never shows an id it cannot explain.
 */

import { servingBoth } from "@/lib/brief/contracts/both";
import type { ContractsFile } from "@/lib/brief/contracts/model";
import type { BriefSource } from "@/lib/brief/source";
import type { KnownRefs } from "./refs";
import { EVIDENCE_TYPES, evidenceIds, type EvidenceType, type InterventionsFile } from "./types";

export interface EvidenceNames {
  /** A cited pair's sides in the stored order (an AI reading that says "the
   *  first target" means `a`) and its rating. */
  pairs: Record<string, { a: string; b: string; level: string }>;
  /** Budget lines and reported actions in those pairs: not targets of a document. */
  items: Record<string, { label: string; kind: "budget" | "action" }>;
  /** A cited row of the 7th National Report: the country's number for the
   *  national target, the policy target it restates, the report's wording. */
  rows: Record<string, { number: string; target: string | null; text: string }>;
  docPairs: Record<string, { a: string; b: string }>;
  /** A cited thematic area's name. */
  areas: Record<string, string>;
  /** The brief's name, in the page's language, for each category the
   *  figures of a cited evidence block name (its area, its themes), by id. */
  categories?: Record<string, string>;
  /** The ids of the public contracts serving both targets of a cited pair,
   *  where any do; one contract may serve several pairs. */
  contracts?: Record<string, string[]>;
}

type Json = Record<string, unknown>;

interface ReportRow {
  id: string;
  number: string;
  targetId: string | null;
  reportText: string;
}

type SourceParts = {
  commitments: Pick<BriefSource["commitments"][number], "id">[];
  documents: Pick<BriefSource["documents"][number], "id">[];
  lenses: (Pick<BriefSource["lenses"][number], "taxonomyType" | "categories"> & { id: string })[];
};

function rowsOf(data: Json, key: string): Json[] {
  const value = data[key];
  return Array.isArray(value) ? (value as Json[]) : [];
}

/** A pair's id as the pipeline writes it: its two ids in order, joined. */
function pairId(a: string, b: string): string {
  return [a, b].sort().join("__");
}

export function evidenceNames(
  file: InterventionsFile,
  data: Json,
  source: SourceParts,
  reportRows: ReportRow[],
  /** The country's public contract record, where one is baked. */
  contractsFile?: ContractsFile | null,
): EvidenceNames {
  const cited = Object.fromEntries(
    EVIDENCE_TYPES.map((type) => [type, new Set(file.options.flatMap((o) => evidenceIds(o, type)))]),
  ) as Record<EvidenceType, Set<string>>;

  const pairs: EvidenceNames["pairs"] = {};
  for (const row of [...rowsOf(data, "alignment"), ...rowsOf(data, "budgetAlignment")]) {
    const a = String(row.targetAId ?? "");
    const b = String(row.targetBId ?? "");
    const id = pairId(a, b);
    if (cited.pair.has(id) && !pairs[id]) pairs[id] = { a, b, level: String(row.alignment ?? "") };
  }

  const targets = new Set(source.commitments.map((c) => c.id));
  const items: EvidenceNames["items"] = {};
  const labelled = (rows: Json[], kind: "budget" | "action") => {
    for (const row of rows) {
      const id = String(row.id ?? "");
      if (id && !targets.has(id) && !items[id]) items[id] = { label: String(row.sourceLabel ?? id), kind };
    }
  };
  const sides = new Set(Object.values(pairs).flatMap((p) => [p.a, p.b]));
  labelled(rowsOf(data, "budgetPseudoTargets").filter((r) => sides.has(String(r.id))), "budget");
  labelled(rowsOf(data, "targets").filter((r) => sides.has(String(r.id))), "action");

  const rows: EvidenceNames["rows"] = {};
  for (const row of reportRows) {
    if (cited.nationalTarget.has(row.id)) rows[row.id] = { number: row.number, target: row.targetId, text: row.reportText };
  }

  const documents = new Set(source.documents.map((d) => d.id));
  const docPairs: EvidenceNames["docPairs"] = {};
  for (const id of cited.docPair) {
    const [a, b] = id.split("<->");
    if (a && b && documents.has(a) && documents.has(b)) docPairs[id] = { a, b };
  }

  const areas: EvidenceNames["areas"] = {};
  for (const id of cited.area) {
    const at = id.indexOf(":");
    const lens = source.lenses.find((l) => l.taxonomyType === id.slice(0, at));
    const name = lens?.categories.find((c) => c.id === id.slice(at + 1))?.name;
    if (at > 0 && name) areas[id] = name;
  }

  // A block's figures carry English names; the page names the categories as
  // the brief does in its language (lib/dashboard-data.ts localizes them).
  const categories: Record<string, string> = {};
  for (const { basis } of file.options) {
    if (!basis) continue;
    const lens = source.lenses.find((l) => l.id === basis.lens);
    const ids = basis.type === "spending" ? [basis.area] : basis.themes.map((t) => t.id);
    for (const id of ids) {
      const name = lens?.categories.find((c) => c.id === id)?.name;
      if (name) categories[id] = name;
    }
  }

  const contracts: Record<string, string[]> = {};
  if (contractsFile) {
    for (const [id, pair] of Object.entries(pairs)) {
      const serving = servingBoth(contractsFile, pair.a, pair.b)?.contracts ?? [];
      if (serving.length > 0) contracts[id] = serving.map((c) => c.id);
    }
  }

  return { pairs, items, rows, docPairs, areas, categories, contracts };
}

/** Every id the page may mark in the AI's text: the country's targets, and
 *  what the list cites beside them. */
export function knownRefs(names: EvidenceNames, commitments: { id: string; doc?: string }[]): KnownRefs {
  // An id that carries a prefix before its document ("panama_PEG_1") is also
  // known from the document onward ("PEG_1"), unless that is another id.
  const ids = new Set(commitments.map((c) => c.id));
  const aliases: Record<string, string> = {};
  for (const c of commitments) {
    const at = c.doc ? c.id.indexOf(`${c.doc}_`) : -1;
    const short = at > 0 ? c.id.slice(at) : null;
    if (short && !ids.has(short)) aliases[short] = c.id;
  }
  return {
    aliases,
    targets: commitments.map((c) => c.id),
    pairs: Object.fromEntries(Object.entries(names.pairs).map(([id, p]) => [id, [p.a, p.b] as [string, string]])),
    rows: Object.keys(names.rows),
    items: Object.keys(names.items),
  };
}
