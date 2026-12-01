/**
 * The targets an option's pairs set against each other, as two sides: each
 * document (or the budget lines, or the reported actions) on one side, so that
 * every cited pair runs from one side to the other wherever the documents
 * allow it. The side with the document most pairs touch comes first. Pure.
 */

export interface ClashGroup {
  /** A document id, or "budget" / "action" for items that are not targets. */
  doc: string;
  ids: string[];
}

export interface Clash {
  sides: [ClashGroup[], ClashGroup[]];
  /** Cited pairs rated potential misalignment. */
  flagged: number;
}

/** The number a target id ends in ("FSS_29" -> 29), for ordering. */
function numberOf(id: string): number {
  const n = Number(id.slice(id.lastIndexOf("_") + 1));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}

export function clashOf(pairs: { a: string; b: string; level: string }[], docOf: (id: string) => string): Clash | null {
  if (pairs.length === 0) return null;
  const touches = new Map<string, number>();
  const links = new Map<string, Set<string>>();
  const members = new Map<string, Set<string>>();
  for (const { a, b } of pairs) {
    for (const id of [a, b]) {
      const doc = docOf(id);
      touches.set(doc, (touches.get(doc) ?? 0) + 1);
      if (!members.has(doc)) members.set(doc, new Set());
      members.get(doc)!.add(id);
      if (!links.has(doc)) links.set(doc, new Set());
    }
    const [da, db] = [docOf(a), docOf(b)];
    if (da !== db) {
      links.get(da)!.add(db);
      links.get(db)!.add(da);
    }
  }
  const order = [...touches.keys()].sort((x, y) => touches.get(y)! - touches.get(x)! || x.localeCompare(y));
  // Two-colour the documents breadth first from the most touched one.
  const side = new Map<string, 0 | 1>();
  for (const start of order) {
    if (side.has(start)) continue;
    side.set(start, 0);
    const queue = [start];
    while (queue.length > 0) {
      const doc = queue.shift()!;
      for (const next of links.get(doc)!) {
        if (side.has(next)) continue;
        side.set(next, side.get(doc) === 0 ? 1 : 0);
        queue.push(next);
      }
    }
  }
  const groups = (s: 0 | 1): ClashGroup[] =>
    order
      .filter((doc) => side.get(doc) === s)
      .map((doc) => ({ doc, ids: [...members.get(doc)!].sort((x, y) => numberOf(x) - numberOf(y) || x.localeCompare(y)) }));
  const sides: [ClashGroup[], ClashGroup[]] = [groups(0), groups(1)];
  if (sides[1].length === 0) return null;
  return { sides, flagged: pairs.filter((p) => p.level === "flagged").length };
}
