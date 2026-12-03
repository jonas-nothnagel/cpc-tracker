import { describe, expect, it } from "vitest";
import {
  addOwn,
  discardOrphan,
  editOwn,
  emptyState,
  isOwnId,
  moveSelected,
  parseState,
  reconcile,
  removeOwn,
  selectOption,
  setAsideOption,
  setNote,
  storageKey,
  undecide,
} from "./state";

const A = { id: "a", contentHash: "h-a", title: "Option A" };
const B = { id: "b", contentHash: "h-b", title: "Option B" };
const C = { id: "c", contentHash: "h-c", title: "Option C" };

describe("a reader's selection of options", () => {
  it("is kept under the country and the list it belongs to", () => {
    expect(storageKey("mongolia", "default")).toBe("pace-interventions-v1:mongolia:default");
  });

  it("ranks options in the order the reader selects them", () => {
    let state = selectOption(emptyState(), A);
    state = selectOption(state, B);
    state = selectOption(state, A); // already selected: its rank stays
    expect(state.selected).toEqual(["a", "b"]);
  });

  it("moves an option between selected and set aside, never holding it in both", () => {
    let state = selectOption(selectOption(emptyState(), A), B);
    state = setAsideOption(state, A);
    expect(state.selected).toEqual(["b"]);
    expect(state.setAside).toEqual(["a"]);
    state = selectOption(state, A);
    expect(state.selected).toEqual(["b", "a"]);
    expect(state.setAside).toEqual([]);
    state = undecide(state, "b");
    expect(state.selected).toEqual(["a"]);
    expect(state.setAside).toEqual([]);
  });

  it("moves a selected option up or down one place, and stops at the ends", () => {
    let state = [A, B, C].reduce(selectOption, emptyState());
    state = moveSelected(state, "c", -1);
    expect(state.selected).toEqual(["a", "c", "b"]);
    state = moveSelected(state, "a", -1);
    expect(state.selected).toEqual(["a", "c", "b"]);
    state = moveSelected(state, "b", 1);
    expect(state.selected).toEqual(["a", "c", "b"]);
    state = moveSelected(state, "a", 1);
    expect(state.selected).toEqual(["c", "a", "b"]);
    expect(moveSelected(state, "zzz", 1)).toBe(state);
  });

  it("keeps a note with its option, and drops an emptied one", () => {
    let state = setNote(emptyState(), A, "Check with the land agency first.");
    expect(state.notes).toEqual({ a: "Check with the land agency first." });
    state = setNote(state, A, "   ");
    expect(state.notes).toEqual({});
  });

  it("never changes the state it was given", () => {
    const before = addOwn(selectOption(emptyState(), A), "Mine", "Text", "own:x");
    const copy = JSON.stringify(before);
    setAsideOption(before, A);
    moveSelected(selectOption(before, B), "b", -1);
    setNote(before, A, "note");
    addOwn(before, "Another", "", "own:y");
    editOwn(before, "own:x", "Changed", "Changed");
    removeOwn(before, "own:x");
    expect(JSON.stringify(before)).toBe(copy);
  });
});

describe("a reader's own priorities", () => {
  const two = [A, B].reduce(selectOption, emptyState());

  it("loads a shortlist saved before own priorities", () => {
    const raw = JSON.stringify({
      v: 1,
      selected: ["a", "b"],
      setAside: ["c"],
      notes: { a: "Note on A" },
      seen: { a: { hash: "h-a", title: "Option A" } },
      orphans: [],
    });
    const state = parseState(raw);
    expect(state.selected).toEqual(["a", "b"]);
    expect(state.setAside).toEqual(["c"]);
    expect(state.notes).toEqual({ a: "Note on A" });
    expect(state.own).toEqual([]);
  });

  it("adds one at the end of the shortlist", () => {
    const state = addOwn(two, "Fund the dry-land pilots", "Text", "own:x");
    expect(state.selected).toEqual(["a", "b", "own:x"]);
    expect(state.own).toEqual([{ id: "own:x", title: "Fund the dry-land pilots", text: "Text" }]);
  });

  it("gives each a fresh id of its own kind", () => {
    const first = addOwn(emptyState(), "One", "");
    const second = addOwn(first, "Two", "");
    const [x, y] = second.own.map((o) => o.id);
    expect(isOwnId(x)).toBe(true);
    expect(isOwnId(y)).toBe(true);
    expect(x).not.toBe(y);
    expect(isOwnId("opt000000001")).toBe(false);
  });

  it("ranks and moves with the others", () => {
    const state = addOwn(two, "Mine", "", "own:x");
    expect(moveSelected(state, "own:x", -1).selected).toEqual(["a", "own:x", "b"]);
  });

  it("edits, and holds a title to 120 characters and a text to 4,000", () => {
    const state = addOwn(two, "Mine", "", "own:x");
    const edited = editOwn(state, "own:x", "t".repeat(130), "x".repeat(4100));
    expect(edited.own[0].title).toHaveLength(120);
    expect(edited.own[0].text).toHaveLength(4000);
    expect(edited.selected).toEqual(state.selected);
    expect(editOwn(state, "own:none", "T", "X")).toBe(state);
    expect(addOwn(two, "t".repeat(130), "", "own:y").own[0].title).toHaveLength(120);
  });

  it("removing one leaves the others' order", () => {
    const state = moveSelected(addOwn(two, "Mine", "", "own:x"), "own:x", -1);
    const removed = removeOwn(state, "own:x");
    expect(removed.selected).toEqual(["a", "b"]);
    expect(removed.own).toEqual([]);
  });

  it("survives reconcile against a list that never held it", () => {
    const state = moveSelected(addOwn(two, "Mine", "Text", "own:x"), "own:x", -1);
    expect(reconcile(state, [A, B])).toBe(state);
    const rebuilt = reconcile(state, [{ ...A, contentHash: "h-a2" }, B]);
    expect(rebuilt.selected).toEqual(["own:x", "b"]);
    expect(rebuilt.own).toEqual(state.own);
  });

  it("survives a round trip", () => {
    const state = addOwn(setNote(two, A, "Note"), "Mine", "Line one\nLine two", "own:x");
    expect(parseState(JSON.stringify(state))).toEqual(state);
  });

  it("keeps own entries and selected in step", () => {
    const raw = JSON.stringify({
      v: 1,
      selected: ["own:gone", "a"],
      setAside: ["own:y"],
      notes: {},
      seen: {},
      orphans: [],
      own: [
        { id: "own:y", title: "Y", text: "" },
        { id: "bad", title: "Z", text: "" },
        { id: "own:e", title: " ", text: "  " },
        { id: "own:n", title: 3, text: "" },
        { id: "own:y", title: "Y again", text: "" },
      ],
    });
    const state = parseState(raw);
    expect(state.selected).toEqual(["a", "own:y"]);
    expect(state.setAside).toEqual([]);
    expect(state.own).toEqual([{ id: "own:y", title: "Y", text: "" }]);
  });

  it("reads an unusable list of own priorities as none, keeping the rest", () => {
    const raw = JSON.stringify({ v: 1, selected: ["a"], setAside: [], notes: {}, seen: {}, orphans: [], own: "x" });
    const state = parseState(raw);
    expect(state.selected).toEqual(["a"]);
    expect(state.own).toEqual([]);
  });
});

describe("a selection read back from the browser", () => {
  it("survives a round trip", () => {
    const state = setNote(setAsideOption(selectOption(emptyState(), A), B), A, "A note");
    expect(parseState(JSON.stringify(state))).toEqual(state);
  });

  it("starts empty when nothing usable is stored", () => {
    for (const raw of [null, "", "not json", "[]", '{"v":2,"selected":["a"]}', '{"v":1,"selected":"a"}']) {
      expect(parseState(raw)).toEqual(emptyState());
    }
  });

  it("drops ids that are not text and an option held twice", () => {
    const raw = JSON.stringify({ v: 1, selected: ["a", 7, "a", "b"], setAside: ["b", "c"], notes: { a: "x", b: 3 }, seen: {}, orphans: [] });
    const state = parseState(raw);
    expect(state.selected).toEqual(["a", "b"]);
    expect(state.setAside).toEqual(["c"]); // b is selected, so not also set aside
    expect(state.notes).toEqual({ a: "x" });
  });
});

describe("a selection met by a rebuilt list", () => {
  const chosen = setNote(setNote(setAsideOption([A, B].reduce(selectOption, emptyState()), C), A, "Note on A"), C, "Note on C");

  it("stays as it is while every option reads the same", () => {
    expect(reconcile(chosen, [A, B, C])).toEqual(chosen);
  });

  it("puts an option whose wording changed back to review, with its note", () => {
    const state = reconcile(chosen, [{ ...A, contentHash: "h-a2" }, B, C]);
    expect(state.selected).toEqual(["b"]);
    expect(state.notes.a).toBe("Note on A");
    expect(state.seen.a).toBeUndefined();
  });

  it("keeps the note of an option the list no longer holds, apart from the list", () => {
    const state = reconcile(chosen, [A, B]);
    expect(state.setAside).toEqual([]);
    expect(state.notes).toEqual({ a: "Note on A" });
    expect(state.orphans).toEqual([{ title: "Option C", note: "Note on C" }]);
    // Reading the same list again does not list the note twice.
    expect(reconcile(state, [A, B]).orphans).toEqual([{ title: "Option C", note: "Note on C" }]);
  });

  it("forgets a vanished option that carried no note", () => {
    const state = reconcile(chosen, [A, C]);
    expect(state.selected).toEqual(["a"]);
    expect(state.orphans).toEqual([]);
  });

  it("lets the reader discard a note that lost its option", () => {
    const state = reconcile(chosen, [A, B]);
    expect(discardOrphan(state, 0).orphans).toEqual([]);
  });
});
