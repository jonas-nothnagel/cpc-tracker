/**
 * A country's list of policy intervention options, as the pipeline writes it
 * (python/src/synthesize_interventions.py, `intervention_options.json`), cut
 * to what the page shows. Experimental workstream.
 *
 * Pure types and a reader; safe to import from client components.
 */

export const OPTION_KINDS = ["policy_adjustment", "coordination", "implementation_pathway", "funding_pathway"] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];

/** The tool's three levels; every kind belongs to one (KIND_AREA in the pipeline). */
export const OPTION_AREAS = ["alignment", "finance", "implementation"] as const;
export type OptionArea = (typeof OPTION_AREAS)[number];

/** When an option could act: with the documents as they stand, or at a
 *  document's next revision (prompt version 2). */
export const OPTION_HORIZONS = ["now", "next_revision"] as const;
export type OptionHorizon = (typeof OPTION_HORIZONS)[number];

/** The last two are evidence blocks (prompt version 6): the spending table
 *  and the human rights themes (python/src/intervention_blocks.py). */
export const EVIDENCE_TYPES = ["target", "pair", "docPair", "area", "nationalTarget", "areaSpending", "lensCoverage"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export type OptionConfidence = "low" | "medium" | "high";

export interface OptionEvidence {
  type: EvidenceType;
  ids: string[];
}

/** The figures of the spending block an option rests on, as the pipeline
 *  computed them from the brief's own files for its default documents
 *  (a test holds them equal to `spendingAreas`). */
export interface SpendingBasis {
  type: "spending";
  lens: string;
  area: string;
  areaName: string;
  targets: number;
  placed: number;
  targetShare: number;
  spendShare: number;
  years: number[];
}

/** The human rights themes an option rests on: targets engaging each theme
 *  (relevance score of 0.5 or more), over the default documents. */
export interface CoverageBasis {
  type: "coverage";
  lens: string;
  themes: { id: string; name: string; targets: number }[];
  engaged: number;
  total: number;
}

export type OptionBasis = SpendingBasis | CoverageBasis;

export interface InterventionOption {
  /** Stable across runs and languages: its kind and the evidence it rests on. */
  id: string;
  /** Changes when the option's wording does. */
  contentHash: string;
  kind: OptionKind;
  area: OptionArea;
  /** A list written before prompt version 2 carries none: read as "now". */
  horizon: OptionHorizon;
  title: string;
  /** The step to consider. */
  intervention: string;
  reasoning: string;
  /** What an expert would need to verify before acting on it. */
  checkFirst: string;
  evidence: OptionEvidence[];
  /** The AI's own confidence in the option. */
  confidence: OptionConfidence;
  /** A second AI reading of the option against the evidence it cites. */
  check: { verdict: "supported" | "partly"; unsupportedClaims: string[] };
  /** Targets its evidence touches whose text is an AI synthesis of their document. */
  synthesisedTargets?: string[];
  /** One sentence of a cited national report row's key challenges, word for
   *  word (checked by the pipeline, prompt version 3). For a report written
   *  in another language, `textEn` is the matching sentence of its English
   *  machine translation, also word for word (prompt version 4). In a list
   *  translated into another language than the report's, `translation` is
   *  the matching part of the report's translation into the list's language,
   *  word for word (python/scripts/translate_interventions.py). */
  quote?: { row: string; text: string; textEn?: string; translation?: string };
  /** Set on an option resting on an evidence block (prompt version 6): the
   *  block's figures, shown in its panel in place of the target pairs. */
  basis?: OptionBasis;
}

export interface InterventionsFile {
  /** "2026-11-20T12:00:00Z". */
  builtAt: string;
  model: string | null;
  /** Fewer options than asked for survived the checks. */
  status: "ok" | "short";
  options: InterventionOption[];
}

const SCHEMA = 1;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.length > 0) : [];
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function share(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

/** The figures of an option's evidence block; null where they cannot be read. */
function parseBasis(raw: unknown): OptionBasis | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  const lens = text(b.lens);
  if (b.type === "spending") {
    const area = text(b.area);
    const areaName = text(b.areaName);
    const targets = count(b.targets);
    const placed = count(b.placed);
    const targetShare = share(b.targetShare);
    const spendShare = share(b.spendShare);
    const years = Array.isArray(b.years) && b.years.every((y) => count(y) !== null) ? (b.years as number[]) : null;
    if (!lens || !area || !areaName || targets === null || !placed || targetShare === null || spendShare === null || !years?.length) {
      return null;
    }
    return { type: "spending", lens, area, areaName, targets, placed, targetShare, spendShare, years };
  }
  if (b.type === "coverage") {
    const engaged = count(b.engaged);
    const total = count(b.total);
    const themes = Array.isArray(b.themes)
      ? b.themes.map((t) => {
          const theme = t && typeof t === "object" ? (t as Record<string, unknown>) : {};
          const id = text(theme.id);
          const name = text(theme.name);
          const targets = count(theme.targets);
          return id && name && targets !== null ? { id, name, targets } : null;
        })
      : null;
    if (!lens || engaged === null || !total || !themes?.length || themes.some((t) => t === null)) return null;
    return { type: "coverage", lens, themes: themes as CoverageBasis["themes"], engaged, total };
  }
  return null;
}

function parseOption(raw: unknown): InterventionOption | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const id = text(o.id);
  const contentHash = text(o.contentHash);
  const kind = oneOf(o.kind, OPTION_KINDS);
  const area = oneOf(o.area, OPTION_AREAS);
  const confidence = oneOf(o.confidence, ["low", "medium", "high"] as const);
  const title = text(o.title);
  const intervention = text(o.intervention);
  const reasoning = text(o.reasoning);
  const checkFirst = text(o.checkFirst);
  const check = o.check && typeof o.check === "object" ? (o.check as Record<string, unknown>) : null;
  const verdict = oneOf(check?.verdict, ["supported", "partly"] as const);
  if (!id || !contentHash || !kind || !area || !confidence || !title || !intervention || !reasoning || !checkFirst || !verdict) {
    return null;
  }
  const evidence: OptionEvidence[] = [];
  for (const group of Array.isArray(o.evidence) ? o.evidence : []) {
    const type = oneOf((group as Record<string, unknown> | null)?.type, EVIDENCE_TYPES);
    const ids = strings((group as Record<string, unknown> | null)?.ids);
    if (type && ids.length > 0) evidence.push({ type, ids });
  }
  const synthesised = strings(o.synthesisedTargets);
  // The pipeline keeps a quote only where it stands word for word in the row
  // it names (prompt version 3); half a quote is none.
  const rawQuote = o.quote && typeof o.quote === "object" ? (o.quote as Record<string, unknown>) : null;
  const quoteRow = text(rawQuote?.row);
  const quoteText = text(rawQuote?.text);
  const quoteEn = text(rawQuote?.textEn);
  const quoteTranslation = text(rawQuote?.translation);
  // An option resting on a block shows its figures; one whose figures cannot
  // be read is left out rather than shown without them.
  const basis = o.basis === undefined ? undefined : parseBasis(o.basis);
  if (basis === null) return null;
  return {
    id,
    contentHash,
    kind,
    area,
    horizon: oneOf(o.horizon, OPTION_HORIZONS) ?? "now",
    title,
    intervention,
    reasoning,
    checkFirst,
    evidence,
    confidence,
    check: { verdict, unsupportedClaims: strings(check?.unsupportedClaims) },
    ...(synthesised.length > 0 ? { synthesisedTargets: synthesised } : {}),
    ...(quoteRow && quoteText
      ? {
          quote: {
            row: quoteRow,
            text: quoteText,
            ...(quoteEn ? { textEn: quoteEn } : {}),
            ...(quoteTranslation ? { translation: quoteTranslation } : {}),
          },
        }
      : {}),
    ...(basis ? { basis } : {}),
  };
}

/** The list a file holds; null when it is not one, or holds no option the
 *  page can show. An option the page cannot read is left out, never guessed. */
export function parseInterventionsFile(raw: unknown): InterventionsFile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const file = raw as Record<string, unknown>;
  const status = oneOf(file.status, ["ok", "short"] as const);
  if (file.schema !== SCHEMA || !status || !Array.isArray(file.options)) return null;
  const options = file.options.map(parseOption).filter((o): o is InterventionOption => o !== null);
  if (options.length === 0) return null;
  return {
    builtAt: typeof file.builtAt === "string" ? file.builtAt : "",
    model: typeof file.model === "string" ? file.model : null,
    status,
    options,
  };
}

/** Every id of one type an option cites. */
export function evidenceIds(option: InterventionOption, type: EvidenceType): string[] {
  return option.evidence.find((group) => group.type === type)?.ids ?? [];
}
