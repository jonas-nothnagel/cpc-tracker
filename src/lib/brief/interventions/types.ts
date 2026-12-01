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

export const EVIDENCE_TYPES = ["target", "pair", "docPair", "area", "nationalTarget"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export type OptionConfidence = "low" | "medium" | "high";

export interface OptionEvidence {
  type: EvidenceType;
  ids: string[];
}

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
   *  machine translation, also word for word (prompt version 4). */
  quote?: { row: string; text: string; textEn?: string };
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
      ? { quote: { row: quoteRow, text: quoteText, ...(quoteEn ? { textEn: quoteEn } : {}) } }
      : {}),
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
