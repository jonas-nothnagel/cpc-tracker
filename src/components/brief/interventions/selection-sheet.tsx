"use client";

import { useLocale, useTranslations } from "next-intl";
import { briefDate } from "@/lib/brief/sheet";
import { useEvidenceLines } from "./evidence-lines";
import { useFigures } from "./figures";
import { useOptions } from "./options-model";
import { RefText } from "./ref-text";
import type { InterventionOption } from "@/lib/brief/interventions/types";

/** Marks the page while the selection prints; see options.css. */
const PRINTING = "printOptions";

/**
 * Print the reader's selection on its own, not the brief's pages: the page
 * is marked so print shows only the sheet, with its own margins (the brief's
 * A4 sheets carry theirs and set the page's to none).
 */
export function printSelection(): void {
  const root = document.documentElement;
  const margins = document.createElement("style");
  margins.textContent = "@page { size: A4; margin: 18mm 16mm; }";
  document.head.appendChild(margins);
  root.dataset[PRINTING] = "true";
  const done = () => {
    delete root.dataset[PRINTING];
    margins.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

function SheetOption({ option, rank }: { option: InterventionOption; rank: number }) {
  const t = useTranslations("brief.interventions");
  const { reach, state } = useOptions();
  const figures = useFigures();
  const lines = useEvidenceLines(option);
  const r = reach.byOption[option.id];
  const note = state.notes[option.id]?.trim();
  return (
    <li className="iv-sheet-option">
      <p className="iv-sheet-kind">
        {t("sheet.priority", { rank })} · {t(`kinds.${option.kind}`)}
        {option.horizon === "next_revision" && <> · {t("horizons.next_revision")}</>}
      </p>
      <h2 className="iv-sheet-title">
        <RefText text={option.title} plain />
      </h2>
      {r && figures(r, !option.basis) && <p className="iv-sheet-figures">{figures(r, !option.basis)}</p>}
      <p className="iv-sheet-step">
        <RefText text={option.intervention} plain />
      </p>
      <dl className="iv-sheet-parts">
        <dt>{t("option.reasoning")}</dt>
        <dd>
          <RefText text={option.reasoning} plain />
        </dd>
        <dt>{t("option.checkFirst")}</dt>
        <dd>
          <RefText text={option.checkFirst} plain />
        </dd>
        {lines.length > 0 && (
          <>
            <dt>{t("option.evidence")}</dt>
            <dd>{lines.map((line) => (line.tone ? `${line.label} (${line.tone})` : line.label)).join("; ")}</dd>
          </>
        )}
        {note && (
          <>
            <dt>{t("sheet.analysis")}</dt>
            <dd className="iv-sheet-note">{note}</dd>
          </>
        )}
      </dl>
    </li>
  );
}

/** The reader's selected options in their order, each whole, with the
 *  reader's analysis: shown only when the selection is printed. */
export function SelectionSheet({ countryName }: { countryName: string }) {
  const t = useTranslations("brief.interventions");
  const locale = useLocale();
  const { state, byId, file } = useOptions();
  const selected = state.selected.flatMap((id) => byId.get(id) ?? []);
  if (selected.length === 0) return null;
  return (
    <section className="iv-sheet" aria-hidden="true">
      <p className="iv-sheet-country">{countryName}</p>
      <h1 className="iv-sheet-head">{t("sheet.title")}</h1>
      <p className="iv-sheet-meta">
        {t("sheet.meta", {
          date: briefDate(file.builtAt, locale),
          today: briefDate(new Date().toISOString(), locale),
        })}
      </p>
      <ol className="iv-sheet-list">
        {selected.map((option, i) => (
          <SheetOption key={option.id} option={option} rank={i + 1} />
        ))}
      </ol>
    </section>
  );
}
