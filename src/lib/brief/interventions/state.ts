/**
 * What a reader does with a list of options: selects some, in an order of
 * priority, sets others aside, and writes an analysis note on any of them.
 * It lives in the reader's browser only (localStorage), per country and list.
 *
 * Pure functions over a plain value, so every rule is testable without a
 * browser; none changes the state it is given.
 */

const VERSION = 1;

/** The part of an option the state needs. */
export interface OptionRef {
  id: string;
  contentHash: string;
  title: string;
}

export interface ReaderState {
  v: 1;
  /** Selected options, in the reader's order of priority. */
  selected: string[];
  setAside: string[];
  /** The reader's analysis, by option. */
  notes: Record<string, string>;
  /** Each decided or annotated option as the reader last saw it. */
  seen: Record<string, { hash: string; title: string }>;
  /** Notes whose option a rebuilt list no longer holds: kept, apart from the list. */
  orphans: { title: string; note: string }[];
}

export function storageKey(country: string, listKey: string): string {
  return `pace-interventions-v${VERSION}:${country}:${listKey}`;
}

export function emptyState(): ReaderState {
  return { v: VERSION, selected: [], setAside: [], notes: {}, seen: {}, orphans: [] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A stored selection read back; anything unusable starts empty. */
export function parseState(raw: string | null): ReaderState {
  let parsed: unknown;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    return emptyState();
  }
  if (!isRecord(parsed) || parsed.v !== VERSION) return emptyState();
  const { selected, setAside, notes, seen, orphans } = parsed;
  if (!Array.isArray(selected) || !Array.isArray(setAside) || !isRecord(notes) || !isRecord(seen) || !Array.isArray(orphans)) {
    return emptyState();
  }
  const ids = (list: unknown[]) => [...new Set(list.filter((id): id is string => typeof id === "string" && id.length > 0))];
  const chosen = ids(selected);
  return {
    v: VERSION,
    selected: chosen,
    setAside: ids(setAside).filter((id) => !chosen.includes(id)),
    notes: Object.fromEntries(Object.entries(notes).filter((e): e is [string, string] => typeof e[1] === "string")),
    seen: Object.fromEntries(
      Object.entries(seen).filter(
        (e): e is [string, { hash: string; title: string }] =>
          isRecord(e[1]) && typeof e[1].hash === "string" && typeof e[1].title === "string",
      ),
    ),
    orphans: orphans.filter(
      (o): o is { title: string; note: string } => isRecord(o) && typeof o.title === "string" && typeof o.note === "string",
    ),
  };
}

function saw(state: ReaderState, option: OptionRef): ReaderState["seen"] {
  return { ...state.seen, [option.id]: { hash: option.contentHash, title: option.title } };
}

/** Select an option: it takes the last place; one already selected keeps its place. */
export function selectOption(state: ReaderState, option: OptionRef): ReaderState {
  if (state.selected.includes(option.id)) return state;
  return {
    ...state,
    selected: [...state.selected, option.id],
    setAside: state.setAside.filter((id) => id !== option.id),
    seen: saw(state, option),
  };
}

export function setAsideOption(state: ReaderState, option: OptionRef): ReaderState {
  if (state.setAside.includes(option.id)) return state;
  return {
    ...state,
    selected: state.selected.filter((id) => id !== option.id),
    setAside: [...state.setAside, option.id],
    seen: saw(state, option),
  };
}

/** Back to the options still to review. Its note stays. */
export function undecide(state: ReaderState, id: string): ReaderState {
  return {
    ...state,
    selected: state.selected.filter((x) => x !== id),
    setAside: state.setAside.filter((x) => x !== id),
  };
}

/** One place up (-1) or down (+1) among the selected; nothing at either end. */
export function moveSelected(state: ReaderState, id: string, by: -1 | 1): ReaderState {
  const from = state.selected.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= state.selected.length) return state;
  const selected = [...state.selected];
  [selected[from], selected[to]] = [selected[to], selected[from]];
  return { ...state, selected };
}

export function setNote(state: ReaderState, option: OptionRef, note: string): ReaderState {
  const notes = { ...state.notes };
  if (note.trim()) notes[option.id] = note;
  else delete notes[option.id];
  return { ...state, notes, seen: saw(state, option) };
}

export function discardOrphan(state: ReaderState, index: number): ReaderState {
  return { ...state, orphans: state.orphans.filter((_, i) => i !== index) };
}

/**
 * A stored selection brought to the list as it stands now. An option that
 * reads as it did keeps its place. One whose wording changed goes back to
 * review, with its note. One the list no longer holds leaves the selection;
 * its note is kept apart from the list, never deleted.
 */
export function reconcile(state: ReaderState, options: OptionRef[]): ReaderState {
  const now = new Map(options.map((o) => [o.id, o]));
  const same = (id: string) => now.has(id) && state.seen[id]?.hash === now.get(id)!.contentHash;
  const selected = state.selected.filter(same);
  const setAside = state.setAside.filter(same);
  const notes: ReaderState["notes"] = {};
  const orphans = [...state.orphans];
  for (const [id, note] of Object.entries(state.notes)) {
    if (now.has(id)) notes[id] = note;
    else orphans.push({ title: state.seen[id]?.title ?? "", note });
  }
  const seen = Object.fromEntries(Object.entries(state.seen).filter(([id]) => same(id)));
  const unchanged =
    selected.length === state.selected.length &&
    setAside.length === state.setAside.length &&
    orphans.length === state.orphans.length &&
    Object.keys(seen).length === Object.keys(state.seen).length;
  return unchanged ? state : { v: VERSION, selected, setAside, notes, seen, orphans };
}
