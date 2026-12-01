/**
 * The ids an AI text names ("FSS_29", "FSS_29__NBSAP_16", "NT16"), marked in
 * place, so the page can show each as a readable reference that opens its
 * evidence, without changing the AI's words around it.
 *
 * Only ids the page knows are marked, whole and case-sensitive: the targets
 * of the country, and the pairs, national report rows, budget lines and
 * reported actions the list cites.
 */

export interface KnownRefs {
  targets: Iterable<string>;
  /** A cited pair's id and its two sides, in the stored order. */
  pairs: Record<string, [string, string]>;
  rows: Iterable<string>;
  /** Budget lines and reported actions. */
  items: Iterable<string>;
  /** A target's id from its document onward ("PEG_1" for "panama_PEG_1"),
   *  which an AI text may write for it. */
  aliases?: Record<string, string>;
}

export type RefSegment =
  | string
  | { kind: "target"; id: string }
  | { kind: "pair"; id: string; a: string; b: string }
  | { kind: "row"; id: string }
  | { kind: "item"; id: string };

const escape = (id: string) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function refSegments(text: string, known: KnownRefs): RefSegment[] {
  const kinds = new Map<string, "target" | "pair" | "row" | "item">();
  // Later kinds win an id two lists share: a pair before its sides is settled
  // by length below, not here.
  const aliases = known.aliases ?? {};
  for (const id of known.items) kinds.set(id, "item");
  for (const id of Object.keys(aliases)) kinds.set(id, "target");
  for (const id of known.targets) kinds.set(id, "target");
  for (const id of known.rows) kinds.set(id, "row");
  for (const id of Object.keys(known.pairs)) kinds.set(id, "pair");
  if (kinds.size === 0) return [text];
  // Longest first, so "A_10" is never read as "A_1" and a pair never as its
  // first target. An id inside a longer word ("XA_1", "A_1x") is not one.
  const ids = [...kinds.keys()].sort((x, y) => y.length - x.length).map(escape);
  const pattern = new RegExp(`(?<![\\w-])(${ids.join("|")})(?![\\w-])`, "g");
  const out: RefSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0;
    const id = m[1];
    if (at > last) out.push(text.slice(last, at));
    const kind = kinds.get(id)!;
    if (kind === "pair") out.push({ kind, id, a: known.pairs[id][0], b: known.pairs[id][1] });
    else if (kind === "target") out.push({ kind, id: aliases[id] ?? id });
    else out.push({ kind, id });
    last = at + id.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out.length > 0 ? out : [text];
}

/**
 * An id as the page writes it: the document's code and the id's own number
 * ("FSS_29" as "FSS 29", "panama_PEG_1" as "PEG 1"), without the underscores
 * that only a file needs. Where the document is not part of the id, the id
 * with spaces.
 */
export function refLabel(id: string, doc: { id: string; code: string } | undefined): string {
  const marker = doc ? `${doc.id}_` : null;
  const at = marker ? id.indexOf(marker) : -1;
  const spaced = (value: string) => value.replace(/_+/g, " ").trim();
  if (doc && marker && at >= 0) {
    const own = spaced(id.slice(at + marker.length));
    // A code that ends in a number ("Vision 2050") keeps the id's number apart from it.
    return /\d$/.test(doc.code) ? `${doc.code} (${own})` : `${doc.code} ${own}`;
  }
  return spaced(id);
}
