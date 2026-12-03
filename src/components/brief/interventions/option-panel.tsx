"use client";

import { useTranslations } from "next-intl";
import { DrawerHeader, DrawerShell } from "@/components/ui/drawer-shell";
import { firstSentence } from "@/lib/brief/text";
import { useEvidenceLines } from "./evidence-lines";
import { useOptions } from "./options-model";
import { RefText, usePlainText, useRefName, useRefs } from "./ref-text";
import { useFigures } from "./figures";
import { OptionBasis } from "./option-basis";
import { OptionClash } from "./option-clash";

/** The longest analysis the field takes. */
const NOTE_MAX = 4000;

/**
 * One policy option in the brief's panel: what it is and where it acts in the
 * header; the targets it sets apart; the AI's text in one block, closed by a
 * single note that it is AI's and how it was checked; the evidence it cites by
 * name (each opening its comparison, target or report row); and, once read,
 * the reader's decision and analysis.
 */
export function OptionPanel({ id, onBack, onClose }: { id: string; onBack?: () => void; onClose: () => void }) {
  const t = useTranslations("brief.interventions");
  const tp = useTranslations("brief.panel");
  const model = useOptions();
  const { open } = useRefs();
  const name = useRefName();
  const plain = usePlainText();
  const figures = useFigures();
  const option = model.byId.get(id);
  // Hooks run before the option is known to exist.
  const lines = useEvidenceLines(option ?? model.options[0]);
  if (!option) return null;

  const { state } = model;
  const rank = state.selected.indexOf(option.id) + 1;
  const aside = state.setAside.includes(option.id);
  const reach = model.reach.byOption[option.id];
  const synthesised = option.synthesisedTargets ?? [];
  const noteId = `iv-note-${option.id}`;
  // The step itself leads; how and where follow in the text's own size.
  const action = firstSentence(option.intervention);
  const partly = option.check.verdict === "partly" && option.check.unsupportedClaims.length > 0;
  return (
    <DrawerShell
      open
      onClose={onClose}
      onBack={onBack}
      backLabel={tp("back")}
      dialogLabel={t("panel.dialog", { title: plain(option.title) })}
      panelKey={`option:${option.id}`}
      scrim="light"
    >
      <DrawerHeader>
        <p className="brief-panel-context">
          {t(`kinds.${option.kind}`)}
          {option.horizon === "next_revision" && <> · {t("horizons.next_revision")}</>}
        </p>
        <h2 className="brief-panel-title">
          <RefText text={option.title} plain />
        </h2>
        {/* An option resting on a block acts on no target pair: its figures are the block's. */}
        {reach && !option.basis && <p className="brief-panel-sub">{figures(reach, true)}</p>}
      </DrawerHeader>
      <div className="brief-panel-body">
        {option.basis ? (
          <OptionBasis basis={option.basis} />
        ) : (
          <OptionClash option={option} contracts={reach?.contracts ?? 0} />
        )}

        <section className="brief-cmp-ai brief-panel-ai">
          <div className="brief-panel-note">
            <h3 className="brief-panel-note-label">{t("option.action")}</h3>
            <p className="brief-panel-lead">
              <RefText text={action.first} />
            </p>
            {action.rest && (
              <p className="brief-panel-text">
                <RefText text={action.rest} />
              </p>
            )}
          </div>
          <div className="brief-panel-note">
            <h3 className="brief-panel-note-label">{t("option.reasoning")}</h3>
            <p className="brief-panel-text">
              <RefText text={option.reasoning} />
            </p>
          </div>
          <div className="brief-panel-note">
            <h3 className="brief-panel-note-label">{t("option.checkFirst")}</h3>
            <p className="brief-panel-text">
              <RefText text={option.checkFirst} />
            </p>
          </div>
          {/* The one note that this text is AI's: last, not a label over it. */}
          <div className="brief-panel-caveat iv-check">
            <p>{t(partly ? "option.aiPartly" : "option.aiSupported", { confidence: option.confidence })}</p>
            {partly && (
              <ul>
                {option.check.unsupportedClaims.map((claim) => (
                  <li key={claim}>
                    <RefText text={claim} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          {synthesised.length > 0 && (
            <p className="brief-panel-caveat">
              {t("option.synthesised", {
                count: synthesised.length,
                targets: synthesised.map((target) => name(target).label).join(", "),
              })}
            </p>
          )}
        </section>

        {lines.length > 0 && (
          <section>
            <h3 className="brief-panel-h">{t("option.evidence")}</h3>
            <ul className="iv-evidence">
              {lines.map((line) => (
                <li key={line.key}>
                  {line.open ? (
                    <button type="button" className="iv-ref" title={line.title} onClick={() => open(line.open!)}>
                      {line.label}
                    </button>
                  ) : (
                    <span>{line.label}</span>
                  )}
                  {line.tone && <span className="iv-tone">{line.tone}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* The reader decides after reading the option and its sources. */}
        <div className="iv-decide" data-screen-only>
          {rank > 0 ? (
            <>
              <p className="iv-decide-state">{t("panel.priority", { rank, count: state.selected.length })}</p>
              <button type="button" className="brief-button-quiet" disabled={rank === 1} onClick={() => model.move(option, -1)}>
                {t("panel.moveUp")}
              </button>
              <button
                type="button"
                className="brief-button-quiet"
                disabled={rank === state.selected.length}
                onClick={() => model.move(option, 1)}
              >
                {t("panel.moveDown")}
              </button>
              <button type="button" className="brief-button-quiet" onClick={() => model.undo(option)}>
                {t("panel.remove")}
              </button>
            </>
          ) : aside ? (
            <>
              <p className="iv-decide-state">{t("panel.asideState")}</p>
              <button type="button" className="brief-button-quiet" onClick={() => model.undo(option)}>
                {t("panel.restore")}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="brief-button-primary" onClick={() => model.select(option)}>
                {t("panel.select")}
              </button>
              <button type="button" className="brief-button-quiet" onClick={() => model.setAside(option)}>
                {t("panel.setAside")}
              </button>
            </>
          )}
        </div>

        {rank > 0 && (
          <section className="iv-note" data-screen-only>
            <label htmlFor={noteId} className="brief-panel-h">
              {t("panel.note")}
            </label>
            <textarea
              id={noteId}
              rows={4}
              maxLength={NOTE_MAX}
              value={state.notes[option.id] ?? ""}
              onChange={(e) => model.note(option, e.target.value)}
            />
            <p className="brief-panel-caveat">{t("panel.stored")}</p>
          </section>
        )}
      </div>
    </DrawerShell>
  );
}
