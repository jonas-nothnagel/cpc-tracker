import { normalizeTarget } from "@/lib/normalize-target";
import { shortName } from "./abbreviate";
import { parseDocDate } from "./doc-dates";
import { loadDocPairSyntheses, type CorpusThemesPayload } from "@/lib/coherence-briefing";
import { OWN_LENS_TYPE } from "@/lib/own-lens";
import type {
  AlignmentLevel,
  AlignmentMechanism,
  CountryConfig,
  CountryTaxonomy,
  DocumentTypeEntry,
  Target,
} from "@/types";

/** Reported-measure pseudo-documents never enter the brief. */
const PSEUDO_DOCUMENTS = new Set(["BTR", "BER"]);

/** Longest full document name used in running text before the medium label
 *  takes over (Mongolia's LDN report title runs to 87 characters). */
const MAX_NAME_LENGTH = 60;

/** A target label that is only a clause number: "6", "2.1". */
const BARE_NUMBER = /^\d+(?:\.\d+)*$/;

export type LensId = "own" | "globe" | "ipcc" | "gga" | "adaptation" | "lossDamage" | "hr";

/** Index = code in `BriefSource.comparisons`. */
export const LEVEL_CODES = ["high", "medium", "low", "none", "flagged"] as const;
/** Index = code in `BriefSource.comparisons`; 0 = no mechanism. */
export const MECHANISM_CODES = [
  null,
  "goal_conflict",
  "resource_competition",
  "delivery_friction",
] as const;

export interface BriefCommitment {
  id: string;
  doc: string;
  label: string;
  text: string;
  /** Set when the text shown is not the document's own wording: a machine
   *  translation, or a translation of an original in another language. */
  translated?: "machine" | "translation";
}

export interface BriefDocument {
  id: string;
  /** Short code for tight grids, e.g. "NDC". */
  code: string;
  /** Name for running text: the full name without a trailing parenthetical. */
  name: string;
  full: string;
  color: string;
  /** Short name and a line of context under the map's column (`mapLabelOf`). */
  mapLabel?: [string, string];
  /** Commitments this document contributes to the brief. */
  count: number;
  /** In the standard brief (not hidden or secondary in the country config). */
  defaultOn: boolean;
  /** When the document came out, where its config states it: a year ("2016")
   *  or a year and a month ("2024-12"). The year views set it on their axis. */
  publishedOn?: string;
}

export interface BriefLens {
  id: LensId;
  taxonomyType: string;
  categories: { id: string; name: string }[];
  /** Commitment id -> its primary category under this lens. */
  primary: Record<string, string>;
  /** A country's own lens names its source here (from its taxonomy file,
   *  English); the global lenses' attributions live in the catalog. */
  tooltip?: string;
  /** The policy areas an upload brings carry their own name; the catalog
   *  names every other lens. */
  name?: string;
}

/** The pipeline's AI synthesis for one pair of documents (the dashboard's
 *  pair panel): a short title, how they align, where they may diverge, and
 *  a hedged process pointer. */
export interface BriefPairNote {
  a: string;
  b: string;
  title: string;
  align: string;
  diverge: string;
  hint: string;
  /** The AI's own confidence in the reading, kept with feedback on it. */
  confidence?: string;
}

export interface BriefSource {
  /** The registered country's slug; empty for an uploaded analysis. */
  countryId: string;
  /** Set for an uploaded analysis: the brief's routes and links use it. */
  analysisId?: string;
  /** An uploaded analysis's languages beside English (the one the upload
   *  was started in); a country's come from the registry. */
  languages?: string[];
  countryName: string;
  commitments: BriefCommitment[];
  documents: BriefDocument[];
  /** Flat `[a, b, level, mechanism]` per cross-document comparison: `a`/`b`
   *  index `commitments`, `level` indexes LEVEL_CODES, `mechanism` indexes
   *  MECHANISM_CODES. Compact so the whole set can travel to the browser. */
  comparisons: number[];
  lenses: BriefLens[];
  themes: CorpusThemesPayload | null;
  /** AI syntheses per pair of documents; empty when the pipeline wrote none. */
  pairNotes?: BriefPairNote[];
  model: string | null;
  /** Set where a public contract record is baked for the country: the brief
   *  then offers its public contracts (on screen only). */
  contracts?: boolean;
  /** Set where the country's expenditure review states the public spending
   *  it is part of: the brief then offers its reviewed spending (on screen
   *  only). */
  spending?: boolean;
  /** Set where the country has published its 7th National Report: the brief
   *  then offers its national biodiversity targets (on screen only). */
  nr7?: boolean;
  /** Set where the country has a list of policy intervention options in the
   *  page's language: the brief then offers them as a step of its overview
   *  (on screen only; experimental). */
  options?: boolean;
}

/** A document's name for running text: its full name without a trailing
 *  parenthetical, or its medium label when the name is still too long. The
 *  medium label's own parenthetical is a category hint ("NDC (Climate)"),
 *  so it is never used on its own as a name. */
export function briefDocName(
  entry: Pick<DocumentTypeEntry, "id" | "mediumLabel" | "fullLabel">,
): string {
  const full = (entry.fullLabel ?? "").replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (full && full.length <= MAX_NAME_LENGTH) return full;
  return entry.mediumLabel || full || entry.id;
}

/** A document's name under the map, by the same rules for every country:
 *  its code over its plain name in the page's language (the config's
 *  `plainName`, else its medium label's hint: "NP (Nature Pledge)"), long
 *  words in their standard short form where the name runs long. */
export function mapLabelOf(
  entry: Pick<DocumentTypeEntry, "id" | "shortLabel" | "mediumLabel" | "plainName"> | undefined,
  id: string,
  locale: string,
): [string, string] {
  const split = /^(.*?)\s*\((.+)\)\s*$/.exec(entry?.mediumLabel ?? "");
  const code = entry?.shortLabel || split?.[1] || entry?.mediumLabel || id;
  const plain = entry?.plainName || split?.[2] || "";
  return [code, plain ? shortName(plain, locale) : ""];
}

/** Whether the text shown for a raw target in this locale is a translation.
 *  Machine back-translations are shown only in their own locale (see
 *  `normalizeTarget`); originals swapped in server-side carry `textLocale`. */
function translationOf(
  raw: Record<string, unknown>,
  locale: string,
): BriefCommitment["translated"] {
  const original = raw.textOriginal;
  if (typeof original !== "string" || !original || original === raw.text) return undefined;
  if (raw.textOriginalSource === "machine") return raw.language === locale ? "machine" : undefined;
  if (raw.textLocale && raw.textLocale === raw.language) return undefined;
  return "translation";
}

/** The lenses in menu order. A global lens reads its categories from the
 *  payload key; a country's own lens (`own`) from `countryTaxonomies`, so it
 *  appears only for a country that sets it. Sri Lanka's adaptation sectors
 *  stand in for the GGA areas, whose records the pipeline then never writes. */
const LENS_SPECS: { id: LensId; key?: string; taxonomyType: string; own?: true }[] = [
  // The policy areas an upload brings come first: the brief opens on them.
  { id: "own", taxonomyType: OWN_LENS_TYPE, own: true },
  { id: "globe", key: "globeCategories", taxonomyType: "globe" },
  { id: "ipcc", key: "sectors", taxonomyType: "sector" },
  { id: "gga", key: "ggaCategories", taxonomyType: "gga" },
  { id: "adaptation", taxonomyType: "adaptation", own: true },
  { id: "lossDamage", taxonomyType: "loss_damage", own: true },
  { id: "hr", key: "hrCategories", taxonomyType: "hr" },
];

/**
 * Slim the dashboard payload into what the brief needs in the browser:
 * policy commitments (locale-swapped text), documents in config order,
 * cross-document comparisons in a compact numeric encoding, the policy-area
 * lenses backed by primary classifications, and the recurring themes.
 */
export function buildBriefSource(args: {
  countryId: string;
  countryName: string;
  data: Record<string, unknown>;
  locale: string;
  /** Targets' titles in the page's language where their documents give
   *  none (`loadTargetLabels`), by id. */
  labels?: Record<string, string>;
}): BriefSource {
  const { data, locale } = args;
  const config = (data.countryConfig as CountryConfig | null) ?? null;
  const configDocs = config?.documentTypes ?? [];
  const offByDefault = new Set([
    ...(config?.defaultHiddenDocTypes ?? []),
    ...(config?.secondaryDocTypes ?? []),
  ]);

  const raws = ((data.targets as Record<string, unknown>[]) ?? []).filter(
    (t) => !PSEUDO_DOCUMENTS.has(String(t.sourceDocument)),
  );
  const translated = new Map(raws.map((t) => [String(t.id), translationOf(t, locale)]));
  const targets: Target[] = raws.map((t) => normalizeTarget(t, locale));

  const present = new Set(targets.map((t) => t.sourceDocument));
  const docOrder = [
    ...configDocs.map((d) => d.id).filter((id) => present.has(id)),
    ...[...present].filter((id) => !configDocs.some((d) => d.id === id)).sort(),
  ];
  const rank = new Map(docOrder.map((id, i) => [id, i]));
  // A label that is only a number ("6") takes its document's code ("NBT 6"),
  // so it never reads as a count beside the figures in a row.
  const codeOf = new Map(configDocs.map((d) => [d.id, d.shortLabel || d.id]));
  // A title in the page's language, where the country gives one, stands in
  // for the document's, so a line never mixes two languages.
  const labelOf = (t: Target) => {
    const label = args.labels?.[t.id] ?? t.sourceLabel;
    return BARE_NUMBER.test(label) ? `${codeOf.get(t.sourceDocument) ?? t.sourceDocument} ${label}` : label;
  };

  const commitments: BriefCommitment[] = targets
    .map((t, i) => ({ t, i }))
    .sort(
      (x, y) =>
        (rank.get(x.t.sourceDocument) ?? 0) - (rank.get(y.t.sourceDocument) ?? 0) ||
        x.i - y.i,
    )
    .map(({ t }) => {
      const flag = translated.get(t.id);
      const c: BriefCommitment = { id: t.id, doc: t.sourceDocument, label: labelOf(t), text: t.text };
      return flag ? { ...c, translated: flag } : c;
    });
  const indexOf = new Map(commitments.map((c, i) => [c.id, i]));

  const counts = new Map<string, number>();
  for (const c of commitments) counts.set(c.doc, (counts.get(c.doc) ?? 0) + 1);
  const documents: BriefDocument[] = docOrder.map((id) => {
    const entry = configDocs.find((d) => d.id === id);
    return {
      id,
      code: entry?.shortLabel ?? id,
      name: entry ? briefDocName(entry) : id,
      full: entry?.fullLabel ?? id,
      color: entry?.color ?? "#94a3b8",
      mapLabel: mapLabelOf(entry, id, locale),
      count: counts.get(id) ?? 0,
      defaultOn: !offByDefault.has(id),
      // Only a value the brief can read as a date travels to the page.
      ...(parseDocDate(entry?.publishedOn) ? { publishedOn: entry!.publishedOn } : {}),
    };
  });

  const comparisons: number[] = [];
  for (const r of (data.alignment as Record<string, unknown>[]) ?? []) {
    const a = indexOf.get(String(r.targetAId));
    const b = indexOf.get(String(r.targetBId));
    if (a === undefined || b === undefined) continue;
    if (commitments[a].doc === commitments[b].doc) continue;
    const level = LEVEL_CODES.indexOf(r.alignment as AlignmentLevel);
    if (level < 0) continue;
    const mechanism = Math.max(
      0,
      MECHANISM_CODES.indexOf((r.mechanism as AlignmentMechanism | undefined) ?? null),
    );
    comparisons.push(a, b, level, mechanism);
  }

  const classifications =
    (data.classifications as {
      targetId: string;
      categoryId: string;
      taxonomyType: string;
      isPrimary?: boolean;
    }[]) ?? [];
  const ownTaxonomies = (data.countryTaxonomies as CountryTaxonomy[] | undefined) ?? [];
  const lenses: BriefLens[] = [];
  for (const spec of LENS_SPECS) {
    const own = spec.own
      ? ownTaxonomies.find((t) => t.taxonomyType === spec.taxonomyType)
      : undefined;
    const raw = spec.own
      ? (own?.categories ?? [])
      : ((data[spec.key!] as { id: string; name: string }[]) ?? []);
    const categories = raw.map((c) => ({ id: String(c.id), name: String(c.name) }));
    if (categories.length === 0) continue;
    const known = new Set(categories.map((c) => c.id));
    const primary: Record<string, string> = {};
    for (const c of classifications) {
      if (!c.isPrimary || c.taxonomyType !== spec.taxonomyType) continue;
      if (!indexOf.has(c.targetId) || !known.has(c.categoryId)) continue;
      primary[c.targetId] = c.categoryId;
    }
    if (Object.keys(primary).length === 0) continue;
    lenses.push({
      id: spec.id,
      taxonomyType: spec.taxonomyType,
      categories,
      primary,
      ...(own?.tooltip ? { tooltip: own.tooltip } : {}),
      ...(own?.name ? { name: own.name } : {}),
    });
  }

  const pairNotes: BriefPairNote[] = loadDocPairSyntheses(data)
    .filter((p) => p.synthesis_error === null && p.synthesis)
    .map((p) => ({
      a: p.doc_a,
      b: p.doc_b,
      title: p.synthesis.storyline_name,
      align: p.synthesis.reinforce,
      diverge: p.synthesis.clash,
      hint: p.synthesis.coordination_hint,
      confidence: p.synthesis.confidence,
    }));

  return {
    countryId: args.countryId,
    countryName: args.countryName,
    commitments,
    documents,
    comparisons,
    lenses,
    themes: (data.corpusThemes as CorpusThemesPayload | null) ?? null,
    pairNotes,
    model: (data.model as string | null) ?? null,
  };
}
