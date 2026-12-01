"use client";

import { useTranslations } from "next-intl";
import { findDocPair, MIN_PAIR_COMPARISONS } from "@/lib/brief/compute";
import type { BriefData } from "@/lib/brief/data";
import type { DocCompare } from "@/lib/brief/selection";
import type { BriefDocument } from "@/lib/brief/source";
import { useNumbers } from "../ink";
import { ResultBar } from "../sections/documents";

/** A document as the reader looks for it: its name, with the short name it
 *  is known by where the name does not already hold it. */
export function docOption(doc: BriefDocument): string {
  return doc.code && !doc.name.includes(doc.code) ? `${doc.name} (${doc.code})` : doc.name;
}

/**
 * Two documents of the brief side by side, chosen by name: once both are
 * chosen, their result and a way into their comparison. The map shows the
 * same choice; choosing never opens the comparison by itself.
 */
export function CompareLine({
  data,
  compare,
  onCompare,
  onOpen,
}: {
  data: BriefData;
  compare: DocCompare;
  onCompare: (next: DocCompare) => void;
  onOpen: (a: string, b: string) => void;
}) {
  const t = useTranslations("brief.hub.compare");
  const tb = useTranslations("brief");
  const { pct } = useNumbers();
  const docs = data.scope.docs;
  const stat = compare.a && compare.b ? findDocPair(data.pairs, compare.a, compare.b) : null;
  const counts = stat?.counts;
  const part = (v: number) => pct(counts && counts.total > 0 ? v / counts.total : 0);

  const select = (side: "a" | "b") => {
    const other = side === "a" ? compare.b : compare.a;
    return (
      <select
        value={compare[side] ?? ""}
        onChange={(e) => onCompare({ ...compare, [side]: e.target.value || null })}
        aria-label={t(side === "a" ? "first" : "second")}
        data-testid={`compare-${side}`}
      >
        <option value="">{t("choose")}</option>
        {docs
          .filter((d) => d.id !== other)
          .map((d) => (
            <option key={d.id} value={d.id}>
              {docOption(d)}
            </option>
          ))}
      </select>
    );
  };

  return (
    <div className="brief-compare" role="group" aria-label={t("label")} data-testid="hub-compare">
      {/* The words read as a sentence; each choice is named by its place. */}
      <div className="brief-compare-line">
        <span className="brief-compare-word" aria-hidden="true">
          {t("compare")}
        </span>
        {select("a")}
      </div>
      <div className="brief-compare-line">
        <span className="brief-compare-word" aria-hidden="true">
          {t("with")}
        </span>
        {select("b")}
      </div>
      {/* Mounted before it fills, so the result is announced when it does. */}
      <div className="brief-compare-result" aria-live="polite">
        {compare.a && compare.b &&
          (counts && counts.total > 0 ? (
            <>
              <span className="brief-compare-bar">
                <ResultBar counts={counts} />
              </span>
              <p className="brief-compare-figures" data-testid="compare-figures">
                {tb("panel.docPairCounts", {
                  total: counts.total,
                  aligned: part(counts.reinforce),
                  partial: part(counts.partial),
                  apart: part(counts.apart),
                })}
                {counts.total < MIN_PAIR_COMPARISONS && <> ({tb("documents.few")})</>}
              </p>
              <button
                type="button"
                className="brief-compare-open"
                onClick={() => onOpen(compare.a as string, compare.b as string)}
              >
                {t("open")}
              </button>
            </>
          ) : (
            <p className="brief-compare-figures">{t("none")}</p>
          ))}
      </div>
    </div>
  );
}
