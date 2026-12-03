/**
 * What a reader does with a list of options: selects some, in an order of
 * priority, sets others aside, and writes an analysis note on any of them.
 * The reader may also add priorities of their own (a title and a text),
 * ranked on the shortlist with the options. It lives in the reader's browser
 * only (localStorage), per country and list, and none of the reader's own
 * words is ever sent anywhere.
 *
 * Pure functions over a plain value, so every rule is testable without a
 * browser; none changes the state it is given.
 */

/**
 * Stays 1: a stored selection of any other version reads as empty, so raising
 * it would empty every reader's shortlist. Fields added since read as empty.
 */
const VERSION = 1;

/** The longest text a reader's analysis or own priority takes. */
export const NOTE_MAX = 4000;
/** The longest title of a reader's own priority. */
export const OWN_TITLE_MAX = 120;
/** Every own priority's id starts with this, so it never meets an option's. */
const OWN_PREFIX = "own:";

/** The part of an option the state needs. */
export interface OptionRef {
  id: string;
  contentHash: string;
  title: string;
}

/** A priority the reader wrote: on the shortlist, ranked with the options. */
export interface OwnPriority {
  id: string;
  title: string;
  text: string;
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
  /** The reader's own priorities, each also in `selected`, which holds their rank. */
  own: OwnPriority[];
}

export function storageKey(country: string, listKey: string): string {
  return `pace-interventions-v${VERSION}:${country}:${listKey}`;
}

export function emptyState(): ReaderState {
  return { v: VERSION, selected: [], setAside: [], notes: {}, seen: {}, orphans: [], own: [] };
}

export function isOwnId(id: string): boolean {
  return id.startsWith(OWN_PREFIX);
}

function newOwnId(): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${OWN_PREFIX}${random}`;
}

function clampOwn(title: string, text: string): { title: string; text: string } {
  return { title: title.slice(0, OWN_TITLE_MAX), text: text.slice(0, NOTE_MAX) };
}

/** Own priorities read back: well formed, not blank, each once. */
function parseOwn(value: unknown): OwnPriority[] {
  if (!Array.isArray(value)) return [];
  const own: OwnPriority[] = [];
  for (const o of value) {
    if (!isRecord(o) || typeof o.id !== "string" || !isOwnId(o.id) || o.id.length <= OWN_PREFIX.length) continue;
    if (typeof o.title !== "string" || typeof o.text !== "string") continue;
    if (!o.title.trim() && !o.text.trim()) continue;
    if (own.some((x) => x.id === o.id)) continue;
    own.push({ id: o.id, ...clampOwn(o.title, o.text) });
  }
  return own;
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
  const own = parseOwn(parsed.own);
  const ownIds = new Set(own.map((o) => o.id));
  // An own priority is on the shortlist while it exists: an own id without
  // its entry goes, and an entry the shortlist lost takes the last place.
  const listed = ids(selected).filter((id) => !isOwnId(id) || ownIds.has(id));
  const chosen = [...listed, ...own.map((o) => o.id).filter((id) => !listed.includes(id))];
  return {
    v: VERSION,
    selected: chosen,
    setAside: ids(setAside).filter((id) => !chosen.includes(id) && !isOwnId(id)),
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
    own,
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

/** A priority of the reader's own, at the end of the shortlist. */
export function addOwn(state: ReaderState, title: string, text: string, id: string = newOwnId()): ReaderState {
  if (state.own.some((o) => o.id === id)) return state;
  return {
    ...state,
    selected: [...state.selected.filter((x) => x !== id), id],
    own: [...state.own, { id, ...clampOwn(title, text) }],
  };
}

export function editOwn(state: ReaderState, id: string, title: string, text: string): ReaderState {
  if (!state.own.some((o) => o.id === id)) return state;
  return { ...state, own: state.own.map((o) => (o.id === id ? { id, ...clampOwn(title, text) } : o)) };
}

/** Deletes it; the others keep their order. */
export function removeOwn(state: ReaderState, id: string): ReaderState {
  if (!state.own.some((o) => o.id === id)) return state;
  return {
    ...state,
    selected: state.selected.filter((x) => x !== id),
    own: state.own.filter((o) => o.id !== id),
  };
}

export function discardOrphan(state: ReaderState, index: number): ReaderState {
  return { ...state, orphans: state.orphans.filter((_, i) => i !== index) };
}

/**
 * A stored selection brought to the list as it stands now. An option that
 * reads as it did keeps its place. One whose wording changed goes back to
 * review, with its note. One the list no longer holds leaves the selection;
 * its note is kept apart from the list, never deleted. The reader's own
 * priorities are no list's to change: they keep their places.
 */
export function reconcile(state: ReaderState, options: OptionRef[]): ReaderState {
  const now = new Map(options.map((o) => [o.id, o]));
  const same = (id: string) => now.has(id) && state.seen[id]?.hash === now.get(id)!.contentHash;
  const mine = (id: string) => isOwnId(id) && state.own.some((o) => o.id === id);
  const selected = state.selected.filter((id) => same(id) || mine(id));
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
  return unchanged ? state : { v: VERSION, selected, setAside, notes, seen, orphans, own: state.own };
}
