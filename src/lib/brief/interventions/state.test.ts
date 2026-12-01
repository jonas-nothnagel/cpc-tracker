import { describe, expect, it } from "vitest";
import {
  discardOrphan,
  emptyState,
  moveSelected,
  parseState,
  reconcile,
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
    const before = selectOption(emptyState(), A);
    const copy = JSON.stringify(before);
    setAsideOption(before, A);
    moveSelected(selectOption(before, B), "b", -1);
    setNote(before, A, "note");
    expect(JSON.stringify(before)).toBe(copy);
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
