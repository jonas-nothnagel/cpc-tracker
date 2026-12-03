"use client";

import { useState, type CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { isOwnId } from "@/lib/brief/interventions/state";
import { OPTION_KINDS } from "@/lib/brief/interventions/types";
import { briefDate } from "@/lib/brief/sheet";
import { useNumbers } from "../ink";
import { useClash, useClashLine } from "./option-clash";
import { useOptions, useOwnTitle } from "./options-model";
import { RefText, useRefs } from "./ref-text";
import { printSelection } from "./selection-sheet";

/** Reported actions and budget lines: columns after the documents. */
const LAYERS = ["action", "budget"] as const;
/** Their mark, as in the option's panel. */
const LAYER_COLOUR = "#a9b3a4";

/**
 * The brief's closing section, at full width: one figure (how much of the
 * brief's potential misalignment the options' targets carry), then the
 * options by kind, largest reach first, as a table whose columns are the
 * documents they rest on, a dot where an option rests on one. Pointing at a
 * column fades the options that do not; opening an option shows it in the
 * brief's panel, where the reader selects and ranks it. An option is listed
 * while every document it rests on is shown (lib/brief/interventions/reach.ts).
 * The reader's own priorities close the table, in their shortlist order: they
 * rest on no document and carry no count.
 */
export function OptionsStep() {
  const t = useTranslations("brief.interventions");
  const ts = useTranslations("brief.sections");
  const locale = useLocale();
  const { n, pct } = useNumbers();
  const { options, reach, state, open, file, discardOrphan, status, own, addOwn } = useOptions();
  const ownTitle = useOwnTitle();
  const { documents, commitments } = useRefs();
  const clash = useClash();
  const clashLine = useClashLine();
  const [column, setColumn] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const { total } = reach;

  const misalignmentsOf = (id: string) => reach.byOption[id]?.misalignments ?? 0;
  // Largest reach first; a recommendation resting on an evidence block shows
  // no count, so it follows the others in its group.
  const byReach = options
    .filter((o) => reach.byOption[o.id]?.shown)
    .sort((x, y) => Number(Boolean(x.basis)) - Number(Boolean(y.basis)) || misalignmentsOf(y.id) - misalignmentsOf(x.id));
  const groups = OPTION_KINDS.map((kind) => ({ kind, rows: byReach.filter((o) => o.kind === kind) })).filter(
    (g) => g.rows.length > 0,
  );
  const listed = groups.flatMap((g) => g.rows);
  // The reader's own priorities, in their shortlist order.
  const mine = state.selected.flatMap((id) => (isOwnId(id) ? own.filter((o) => o.id === id) : []));
  // Numbered on through the groups, in the order the table lists them.
  const numberOf = new Map(listed.map((o, i) => [o.id, i + 1]));
  // The documents (and layers) each option rests on: the two sides of its
  // pairs, and the documents of the other targets it acts on.
  const restsOn = new Map(
    listed.map((o) => {
      const docs = new Set<string>(clash(o)?.sides.flat().map((g) => g.doc) ?? []);
      // The spending table's recommendation rests on the budget lines.
      if (o.basis?.type === "spending") docs.add("budget");
      for (const id of reach.byOption[o.id]?.targets ?? []) {
        const doc = commitments.get(id)?.doc;
        if (doc) docs.add(doc);
      }
      return [o.id, docs];
    }),
  );
  const used = new Set([...restsOn.values()].flatMap((docs) => [...docs]));
  // The documents in the brief's own order, then the layers.
  const columns: string[] = [...[...documents.keys()].filter((d) => used.has(d)), ...LAYERS.filter((l) => used.has(l))];
  const pointedDocs = pointed ? restsOn.get(pointed) : undefined;
  // The recommendations resting on evidence blocks, named after the others.
  const blocks = new Set(listed.flatMap((o) => (o.basis ? [o.basis.type] : [])));
  const from = blocks.size > 1 ? "both" : blocks.has("spending") ? "spending" : "themes";

  const columnName = (c: string) =>
    c === "action" || c === "budget" ? t(`clash.${c}`) : (documents.get(c)?.name ?? c);
  const columnHead = (c: string) => {
    if (c === "action" || c === "budget") return <span className="iv-col-name">{t(`clash.${c}`)}</span>;
    const doc = documents.get(c);
    const [code, line] = doc?.mapLabel ?? [doc?.code || c, ""];
    return (
      <>
        <span className="iv-col-code">{code}</span>
        {line && <span className="iv-col-name">{line}</span>}
      </>
    );
  };
  const colour = (c: string) => (c === "action" || c === "budget" ? LAYER_COLOUR : (documents.get(c)?.color ?? LAYER_COLOUR));

  return (
    <section className="iv-step" data-step="options" id="brief-options">
      <h2 className="brief-hub-kicker" tabIndex={-1}>
        {ts("options")}
      </h2>
      {total.options > 0 && total.scopeMisalignments > 0 && (
        <h3 className="brief-hub-sub iv-step-headline" data-testid="hub-options-headline">
          {t(total.others > 0 ? "step.headlineMore" : "step.headline", {
            options: total.options,
            targets: total.targets,
            pct: pct(total.misalignments / total.scopeMisalignments),
            total: total.scopeMisalignments,
            others: total.others,
            from,
          })}
        </h3>
      )}
      <p className="brief-themes-title iv-step-title">{t("step.listTitle", { date: briefDate(file.builtAt, locale) })}</p>
      {listed.length === 0 && <p className="brief-hub-none">{t("step.none")}</p>}
      {(listed.length > 0 || mine.length > 0) && (
        <table className="iv-table" style={{ "--iv-columns": columns.length } as CSSProperties}>
          <thead>
            <tr>
              <th scope="col" className="iv-n">
                <span className="brief-sr-only">{t("step.number")}</span>
              </th>
              <th scope="col" className="iv-title">
                <span className="brief-sr-only">{t("step.option")}</span>
              </th>
              {columns.map((c) => (
                <th
                  key={c}
                  scope="col"
                  className="iv-col"
                  title={columnName(c)}
                  data-on={column === c || pointedDocs?.has(c) ? "true" : undefined}
                  onPointerEnter={() => setColumn(c)}
                  onPointerLeave={() => setColumn(null)}
                >
                  {columnHead(c)}
                </th>
              ))}
              <th scope="col" className="iv-count">
                {t("step.column")}
              </th>
            </tr>
          </thead>
          {groups.map(({ kind, rows }) => (
            <tbody key={kind}>
              <tr className="iv-group">
                <th scope="rowgroup" colSpan={columns.length + 3}>
                  {t(`kinds.${kind}`)}
                </th>
              </tr>
              {rows.map((option) => {
                const docs = restsOn.get(option.id) ?? new Set<string>();
                const at = columns.flatMap((c, i) => (docs.has(c) ? [i] : []));
                const lo = Math.min(...at);
                const hi = Math.max(...at);
                const r = reach.byOption[option.id];
                const rank = state.selected.indexOf(option.id) + 1;
                const aside = state.setAside.includes(option.id);
                const line = clashLine(option);
                return (
                  <tr
                    key={option.id}
                    className="iv-row"
                    data-testid="hub-option-row"
                    data-selected={rank > 0 ? "true" : undefined}
                    data-faded={column !== null && !docs.has(column) ? "true" : undefined}
                    onPointerEnter={() => setPointed(option.id)}
                    onPointerLeave={() => setPointed(null)}
                    onClick={() => open(option.id)}
                  >
                    <td className="iv-n">{numberOf.get(option.id)}</td>
                    <td className="iv-title">
                      <button
                        type="button"
                        className="iv-title-button"
                        onClick={(event) => {
                          event.stopPropagation();
                          open(option.id);
                        }}
                        onFocus={() => setPointed(option.id)}
                        onBlur={() => setPointed(null)}
                      >
                        <RefText text={option.title} plain />
                      </button>
                      {(rank > 0 || aside) && (
                        <span className={rank > 0 ? "iv-row-state iv-priority" : "iv-row-state"}>
                          {rank > 0 ? t("step.selected", { rank }) : t("step.setAside")}
                        </span>
                      )}
                      {line && <span className="iv-docline">{line}</span>}
                    </td>
                    {columns.map((c, i) => (
                      <td
                        key={c}
                        className="iv-cell"
                        data-left={i > lo && i <= hi ? "true" : undefined}
                        data-right={i >= lo && i < hi ? "true" : undefined}
                      >
                        {docs.has(c) && (
                          <span className="iv-dot" style={{ background: colour(c) }}>
                            <span className="brief-sr-only">{columnName(c)}</span>
                          </span>
                        )}
                      </td>
                    ))}
                    {/* A block's recommendation acts on no target pair: no count. */}
                    <td className="iv-count">{option.basis ? null : n(r?.misalignments ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          ))}
          {mine.length > 0 && (
            <tbody>
              <tr className="iv-group">
                <th scope="rowgroup" colSpan={columns.length + 3}>
                  {t("own.added")}
                </th>
              </tr>
              {mine.map((priority) => (
                <tr
                  key={priority.id}
                  className="iv-row"
                  data-testid="hub-own-row"
                  data-faded={column !== null ? "true" : undefined}
                  onClick={() => open(priority.id)}
                >
                  <td className="iv-n" />
                  <td className="iv-title">
                    <button
                      type="button"
                      className="iv-title-button"
                      onClick={(event) => {
                        event.stopPropagation();
                        open(priority.id);
                      }}
                    >
                      {ownTitle(priority)}
                    </button>
                    <span className="iv-row-state iv-priority">
                      {t("step.selected", { rank: state.selected.indexOf(priority.id) + 1 })}
                    </span>
                  </td>
                  {columns.map((c) => (
                    <td key={c} className="iv-cell" />
                  ))}
                  <td className="iv-count" />
                </tr>
              ))}
            </tbody>
          )}
        </table>
      )}
      {/* Under the table from the start: the shortlist, once there is one, and
          the reader's own priority, added at its end. */}
      <div className="iv-selection-bar" data-screen-only>
        {state.selected.length > 0 && (
          <>
            <p>
              {mine.length > 0
                ? t("own.selection", { count: state.selected.length })
                : t("step.selection", { count: state.selected.length })}
            </p>
            <button type="button" className="brief-button-quiet" onClick={printSelection}>
              {t("step.print")}
            </button>
          </>
        )}
        <button type="button" className="brief-button-quiet" onClick={addOwn}>
          {t("own.add")}
        </button>
      </div>
      {state.orphans.length > 0 && (
        <div className="iv-orphans" data-screen-only>
          <p className="brief-themes-title">{t("orphans.title")}</p>
          <ul>
            {state.orphans.map((orphan, i) => (
              <li key={`${orphan.title}:${i}`}>
                <p className="iv-orphan-title">{orphan.title || t("orphans.untitled")}</p>
                <p className="iv-orphan-note">{orphan.note}</p>
                <button type="button" className="brief-button-quiet" onClick={() => discardOrphan(i)}>
                  {t("orphans.discard")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="brief-sr-only" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
