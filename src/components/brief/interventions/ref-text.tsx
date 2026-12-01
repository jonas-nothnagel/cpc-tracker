"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { EvidenceNames } from "@/lib/brief/interventions/evidence";
import { refLabel, refSegments, type KnownRefs } from "@/lib/brief/interventions/refs";
import type { BriefCommitment, BriefDocument } from "@/lib/brief/source";
import { AiText } from "../ai-text";
import { commitmentLine } from "../ink";
import type { PanelState } from "../panels";

/** What the brief can open: one of its own panels, a policy option, or a
 *  row of the 7th National Report an option cites. */
export type Opened = PanelState | { kind: "option"; id: string } | { kind: "row"; id: string };

export function isBriefPanel(panel: Opened): panel is PanelState {
  return panel.kind !== "option" && panel.kind !== "row";
}

/** Everything a reference needs to be written by name and opened. */
export interface RefContext {
  known: KnownRefs;
  names: EvidenceNames;
  commitments: Map<string, BriefCommitment>;
  documents: Map<string, BriefDocument>;
  open: (panel: Opened) => void;
}

const Refs = createContext<RefContext | null>(null);

export function RefProvider({ value, children }: { value: RefContext; children: ReactNode }) {
  return <Refs.Provider value={value}>{children}</Refs.Provider>;
}

export function useRefs(): RefContext {
  const refs = useContext(Refs);
  if (!refs) throw new Error("RefText must be rendered inside a RefProvider");
  return refs;
}

/** A target, budget line or reported action as the page writes it, and the
 *  line that says what it is. */
export function useRefName() {
  const { commitments, documents, names } = useRefs();
  const t = useTranslations("brief.interventions.evidence");
  return (id: string): { label: string; title: string } => {
    const target = commitments.get(id);
    if (target) {
      const doc = documents.get(target.doc);
      return { label: refLabel(id, doc), title: `${doc?.name ?? target.doc}: ${commitmentLine(target, 140)}` };
    }
    const item = names.items[id];
    if (item) return { label: t(item.kind, { label: item.label }), title: item.label };
    return { label: refLabel(id, undefined), title: id };
  };
}

/** The text before a reference ends a sentence, or there is none: the
 *  reference opens one and takes a capital. */
function opensSentence(before: unknown): boolean {
  return typeof before !== "string" || /(^|[.!?:]\s+)$/.test(before);
}

/** Each reference in a text with the words the page writes for it. */
function useNamedSegments() {
  const { known, names } = useRefs();
  const t = useTranslations("brief.interventions.evidence");
  const name = useRefName();
  return (text: string) => {
    const segments = refSegments(text, known);
    return segments.map((seg, i) => {
      if (typeof seg === "string") return { seg, label: seg, title: "" };
      if (seg.kind === "target") return { seg, ...name(seg.id) };
      if (seg.kind === "pair") {
        const a = name(seg.a);
        const b = name(seg.b);
        return { seg, label: t("pairInline", { a: a.label, b: b.label }), title: `${a.title}\n${b.title}` };
      }
      if (seg.kind === "row") {
        const row = names.rows[seg.id];
        const key = opensSentence(segments[i - 1]) ? "rowInlineStart" : "rowInline";
        return { seg, label: t(key, { number: row.number }), title: row.text };
      }
      return { seg, label: refLabel(seg.id, undefined), title: name(seg.id).title };
    });
  };
}

/** An AI text as plain words, each id it names written by name: for a
 *  control's label or a status line, where nothing can be opened. */
export function usePlainText(): (text: string) => string {
  const named = useNamedSegments();
  return (text) => named(text).map((part) => part.label).join("");
}

/**
 * An AI text as written, with each id it names shown by name: a target, a
 * pair or a national report row opens its evidence; a budget line, a
 * reported action or a document's code is explained in a tooltip. The words
 * around them are the AI's own. `plain` writes the names without anything to
 * open, for a heading.
 */
export function RefText({ text, plain = false }: { text: string; plain?: boolean }) {
  const { open, documents } = useRefs();
  const named = useNamedSegments();
  const docs = [...documents.values()];
  return (
    <>
      {named(text).map(({ seg, label, title }, i) => {
        if (typeof seg === "string") return <AiText key={i} text={seg} docs={docs} />;
        if (seg.kind === "item" || plain) {
          return (
            <abbr key={i} title={title}>
              {label}
            </abbr>
          );
        }
        const panel: Opened =
          seg.kind === "target"
            ? { kind: "commitment", id: seg.id }
            : seg.kind === "pair"
              ? { kind: "pair", a: seg.a, b: seg.b }
              : { kind: "row", id: seg.id };
        return (
          <button key={i} type="button" className="iv-ref" title={title} onClick={() => open(panel)}>
            {label}
          </button>
        );
      })}
    </>
  );
}
