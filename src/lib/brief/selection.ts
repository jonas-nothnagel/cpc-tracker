import { firstParam, type LinkParams } from "./link";
import type { BriefSource, LensId } from "./source";

export type SectionId =
  | "overall"
  | "together"
  | "aligned"
  | "apart"
  | "commitments"
  | "documents"
  | "areas"
  /** Policy intervention options (experimental), a step of the overview. */
  | "options"
  | "spending"
  | "contracts"
  | "nr7";

export const SECTION_IDS: SectionId[] = [
  "overall",
  "together",
  "aligned",
  "apart",
  "commitments",
  "documents",
  "options",
  "areas",
  "spending",
  "contracts",
  "nr7",
];

/** The standard brief: three A4 pages, the policy areas last; then, on screen
 *  where the country has them, its reviewed spending, its public
 *  contracts and its national biodiversity targets as it reports them. Alignment by document is offered in the menu, not shown
 *  by default. */
export const DEFAULT_SECTIONS: SectionId[] = [
  "overall",
  "together",
  "aligned",
  "apart",
  "commitments",
  "options",
  "areas",
  "spending",
  "contracts",
  "nr7",
];

export interface BriefSelection {
  /** Selected document ids, in config order; always at least two. */
  docs: string[];
  lens: LensId | null;
  /** Sections in reading order. */
  sections: SectionId[];
}

function list(value: string | string[] | undefined): string[] | undefined {
  const raw = firstParam(value);
  if (raw === undefined) return undefined;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The sections a country's brief can hold: the policy areas need a lens,
 *  the reviewed spending a spending record, the public contracts a contract
 *  record. */
export function allowedSections(source: BriefSource): Set<SectionId> {
  return new Set(
    SECTION_IDS.filter(
      (id) =>
        (id !== "areas" || source.lenses.length > 0) &&
        (id !== "spending" || source.spending === true) &&
        (id !== "contracts" || source.contracts === true) &&
        (id !== "nr7" || source.nr7 === true) &&
        (id !== "options" || source.options === true),
    ),
  );
}

export function defaultSelection(source: BriefSource): BriefSelection {
  const on = source.documents.filter((d) => d.defaultOn).map((d) => d.id);
  const allowed = allowedSections(source);
  return {
    docs: on.length >= 2 ? on : source.documents.map((d) => d.id),
    lens: source.lenses[0]?.id ?? null,
    sections: DEFAULT_SECTIONS.filter((id) => allowed.has(id)),
  };
}

/** Read a selection from URL search params; anything unknown or unusable
 *  falls back to the standard brief, so a hand-edited link never breaks. */
export function parseSelection(params: LinkParams, source: BriefSource): BriefSelection {
  const fallback = defaultSelection(source);

  const wantedDocs = list(params.docs);
  const docs = wantedDocs
    ? source.documents.map((d) => d.id).filter((id) => wantedDocs.includes(id))
    : fallback.docs;

  const wantedLens = firstParam(params.lens);
  const lens =
    source.lenses.find((l) => l.id === wantedLens)?.id ?? fallback.lens;

  const allowed = allowedSections(source);
  const wantedSections = list(params.sections);
  const sections: SectionId[] = [];
  for (const id of wantedSections ?? fallback.sections) {
    if (allowed.has(id as SectionId) && !sections.includes(id as SectionId)) {
      sections.push(id as SectionId);
    }
  }

  return {
    docs: docs.length >= 2 ? docs : fallback.docs,
    lens,
    sections: sections.length > 0 ? sections : fallback.sections,
  };
}

/** `next`, keeping `current`'s lists where they hold the same ids (and
 *  `current` itself where nothing differs), so a selection read again from
 *  the link recomputes only what it changes. */
export function keepUnchanged(current: BriefSelection, next: BriefSelection): BriefSelection {
  const docs = sameList(current.docs, next.docs) ? current.docs : next.docs;
  const sections = sameList(current.sections, next.sections) ? current.sections : next.sections;
  return docs === current.docs && sections === current.sections && next.lens === current.lens
    ? current
    : { docs, lens: next.lens, sections };
}

/** Query string for a shareable link; only what differs from the standard brief. */
export function selectionQuery(selection: BriefSelection, source: BriefSource): string {
  const fallback = defaultSelection(source);
  const params = new URLSearchParams();
  if (!sameList(selection.docs, fallback.docs)) params.set("docs", selection.docs.join(","));
  if (selection.lens && selection.lens !== fallback.lens) params.set("lens", selection.lens);
  if (!sameList(selection.sections, fallback.sections)) {
    params.set("sections", selection.sections.join(","));
  }
  return params.toString();
}
