"use client";

import { useLocale, useTranslations } from "next-intl";
import { clashOf, type Clash, type ClashGroup } from "@/lib/brief/interventions/clash";
import { evidenceIds, type InterventionOption } from "@/lib/brief/interventions/types";
import { useRefs } from "./ref-text";

/** The option's cited pairs as two sides of documents (lib/brief/interventions/clash.ts). */
export function useClash() {
  const { names, commitments } = useRefs();
  const docOf = (id: string) => commitments.get(id)?.doc ?? names.items[id]?.kind ?? id;
  return (option: InterventionOption): Clash | null =>
    clashOf(
      evidenceIds(option, "pair").flatMap((id) => names.pairs[id] ?? []),
      docOf,
    );
}

/** A side's documents as the map names them, for a row's one line. */
export function useClashLine() {
  const { documents } = useRefs();
  const t = useTranslations("brief.interventions.clash");
  const clash = useClash();
  const side = (groups: ClashGroup[]) =>
    groups
      .map(({ doc }) =>
        doc === "budget" || doc === "action" ? t(doc) : (documents.get(doc)?.mapLabel?.[0] ?? documents.get(doc)?.code ?? doc),
      )
      .join(", ");
  return (option: InterventionOption): string | null => {
    const c = clash(option);
    return c ? t("between", { a: side(c.sides[0]), b: side(c.sides[1]) }) : null;
  };
}

function Side({ groups }: { groups: ClashGroup[] }) {
  const { commitments, documents, names, open } = useRefs();
  const t = useTranslations("brief.interventions.clash");
  return (
    <div className="iv-clash-side">
      {groups.map(({ doc, ids }) => {
        const document = documents.get(doc);
        const item = doc === "budget" || doc === "action";
        return (
          <div key={doc} className="iv-clash-doc">
            <p className="iv-clash-doc-name">
              <span className="iv-clash-mark" style={{ background: document?.color ?? "#a9b3a4" }} aria-hidden="true" />
              {item ? t(doc) : (document?.name ?? doc)}
            </p>
            <ul>
              {ids.map((id) => {
                const target = commitments.get(id);
                if (!target) {
                  return (
                    <li key={id}>
                      <span className="iv-clash-text">{names.items[id]?.label ?? id}</span>
                    </li>
                  );
                }
                return (
                  <li key={id}>
                    <button type="button" className="iv-clash-target" onClick={() => open({ kind: "commitment", id })}>
                      <span className="iv-clash-n">{id.slice(id.lastIndexOf("_") + 1)}</span>
                      <span className="iv-clash-text">{target.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Where the country's own documents pull against each other in this option:
 * the targets on each side, grouped by document and marked with its colour as
 * on the map, joined by the dashed line the brief draws for potential
 * misalignment; then the public contracts paying for both sides and the
 * national report's own words, where the option has them. Every target opens
 * in full.
 */
export function OptionClash({ option, contracts }: { option: InterventionOption; contracts: number }) {
  const { names, open } = useRefs();
  const t = useTranslations("brief.interventions");
  const locale = useLocale();
  const clash = useClash()(option);
  // The pipeline checks the quote word for word against the report row's key
  // challenges, and its English against the row's translation where the
  // report is written in another language: the English leads on an English
  // page, the report's own words follow.
  const row = option.quote ? names.rows[option.quote.row] : undefined;
  const english = locale === "en" ? option.quote?.textEn : undefined;
  const quote = row && option.quote ? (english ?? option.quote.text) : null;
  // A report written in English, quoted on a page in another language: its
  // words lead, the matching words of its translation follow.
  const translation = locale !== "en" ? option.quote?.translation : undefined;
  if (!clash && !quote) return null;
  return (
    <section className="iv-clash" data-testid="option-clash">
      <h3 className="brief-panel-h">{t("clash.title")}</h3>
      {clash && (
        <>
          <Side groups={clash.sides[0]} />
          <p className="iv-clash-link">{t("clash.link", { count: clash.flagged })}</p>
          <Side groups={clash.sides[1]} />
        </>
      )}
      {contracts > 0 && <p className="iv-clash-fact">{t("clash.contracts", { count: contracts })}</p>}
      {quote && row && (
        <figure className="iv-quote">
          <blockquote>{quote.charAt(0).toUpperCase() + quote.slice(1)}</blockquote>
          {english && (
            <p className="iv-quote-original">
              {t("row.original")}: {option.quote!.text}
            </p>
          )}
          {translation && (
            <p className="iv-quote-translation">
              {t("row.translation")}: {translation}
            </p>
          )}
          <figcaption>
            <button type="button" className="iv-ref" onClick={() => open({ kind: "row", id: option.quote!.row })}>
              {t("evidence.row", { number: row.number })}
            </button>
          </figcaption>
        </figure>
      )}
    </section>
  );
}
