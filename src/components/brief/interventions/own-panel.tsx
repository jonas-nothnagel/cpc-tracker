"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { DrawerHeader, DrawerShell } from "@/components/ui/drawer-shell";
import { NOTE_MAX, OWN_TITLE_MAX } from "@/lib/brief/interventions/state";
import { useOptions } from "./options-model";

/**
 * A priority the reader added, in the brief's panel: its title and text as
 * fields, saved as they are typed, and its place on the shortlist. It stays in
 * this browser; nothing here is sent. One opened and left empty is dropped
 * when the panel closes.
 */
export function OwnPanel({ id, onBack, onClose }: { id: string; onBack?: () => void; onClose: () => void }) {
  const t = useTranslations("brief.interventions");
  const tp = useTranslations("brief.panel");
  const model = useOptions();
  const titleRef = useRef<HTMLInputElement>(null);
  const own = model.own.find((o) => o.id === id);
  const blank = !own || (!own.title.trim() && !own.text.trim());

  // A new priority starts on its title, after the panel has placed its own
  // focus on the header (one frame after paint, see DrawerShell).
  useEffect(() => {
    if (!blank) return;
    const frame = requestAnimationFrame(() => titleRef.current?.focus());
    return () => cancelAnimationFrame(frame);
    // On opening only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!own) return null;
  const { state } = model;
  const rank = state.selected.indexOf(id) + 1;
  const heading = own.title.trim() || t("own.add");
  const leave = (go: () => void) => () => {
    if (blank) model.removeOwn(id);
    go();
  };
  const fieldId = `iv-own-${id.replace(/[^a-zA-Z0-9-]/g, "")}`;

  return (
    <DrawerShell
      open
      onClose={leave(onClose)}
      onBack={onBack ? leave(onBack) : undefined}
      backLabel={tp("back")}
      dialogLabel={t("own.dialog", { title: heading })}
      panelKey={`own:${id}`}
      scrim="light"
    >
      <DrawerHeader>
        <p className="brief-panel-context">{t("own.added")}</p>
        <h2 className="brief-panel-title">{heading}</h2>
      </DrawerHeader>
      <div className="brief-panel-body">
        <section className="iv-note iv-own" data-screen-only>
          <label htmlFor={`${fieldId}-title`} className="brief-panel-h">
            {t("own.title")}
          </label>
          <input
            ref={titleRef}
            id={`${fieldId}-title`}
            type="text"
            maxLength={OWN_TITLE_MAX}
            value={own.title}
            onChange={(e) => model.editOwn(id, e.target.value, own.text)}
          />
          <label htmlFor={`${fieldId}-text`} className="brief-panel-h">
            {t("own.text")}
          </label>
          <textarea
            id={`${fieldId}-text`}
            rows={6}
            maxLength={NOTE_MAX}
            value={own.text}
            onChange={(e) => model.editOwn(id, own.title, e.target.value)}
          />
          <p className="brief-panel-caveat">{t("panel.stored")}</p>
        </section>

        <div className="iv-decide" data-screen-only>
          <p className="iv-decide-state">{t("panel.priority", { rank, count: state.selected.length })}</p>
          <button type="button" className="brief-button-quiet" disabled={rank === 1} onClick={() => model.moveOwn(id, -1)}>
            {t("panel.moveUp")}
          </button>
          <button
            type="button"
            className="brief-button-quiet"
            disabled={rank === state.selected.length}
            onClick={() => model.moveOwn(id, 1)}
          >
            {t("panel.moveDown")}
          </button>
          <button
            type="button"
            className="brief-button-quiet"
            onClick={() => {
              model.removeOwn(id);
              onClose();
            }}
          >
            {t("own.delete")}
          </button>
        </div>
      </div>
    </DrawerShell>
  );
}
