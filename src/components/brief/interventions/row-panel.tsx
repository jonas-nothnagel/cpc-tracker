"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { DrawerHeader, DrawerShell } from "@/components/ui/drawer-shell";
import type { Nr7Detail } from "@/lib/brief/nr7-detail";
import { useRefName, useRefs } from "./ref-text";

/** A report entry that takes longer than this to load says so. */
const SLOW_MS = 2000;

function useDetail(country: string, id: string, locale: string) {
  const [state, setState] = useState<{ detail?: Nr7Detail; failed?: boolean; slow?: boolean }>({});
  useEffect(() => {
    const controller = new AbortController();
    const slow = setTimeout(() => setState((cur) => (cur.detail || cur.failed ? cur : { slow: true })), SLOW_MS);
    const query = new URLSearchParams({ country, id, locale });
    fetch(`/api/brief/nr7?${query}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((detail: Nr7Detail) => setState({ detail }))
      .catch((error: unknown) => {
        if ((error as Error).name !== "AbortError") setState({ failed: true });
      });
    return () => {
      clearTimeout(slow);
      controller.abort();
    };
  }, [country, id, locale]);
  return state;
}

/**
 * One national target's entry in the 7th National Report, as an option cites
 * it: how the report rates progress and the challenges it states, in the
 * report's words. The entry stays on the server until the row is opened.
 */
export function RowPanel({
  countryId,
  id,
  onBack,
  onClose,
}: {
  countryId: string;
  id: string;
  onBack?: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("brief.interventions.row");
  const tp = useTranslations("brief.panel");
  const locale = useLocale();
  const { names, commitments } = useRefs();
  const name = useRefName();
  const row = names.rows[id];
  const { detail, failed, slow } = useDetail(countryId, id, locale);
  const target = row?.target ? commitments.get(row.target) : undefined;
  const number = row?.number ?? id;
  return (
    <DrawerShell
      open
      onClose={onClose}
      onBack={onBack}
      backLabel={tp("back")}
      dialogLabel={t("dialog", { number })}
      panelKey={`row:${id}`}
      scrim="light"
    >
      <DrawerHeader>
        <p className="brief-panel-context">{t("context")}</p>
        <h2 className="brief-panel-title">{t("title", { number })}</h2>
        {target && <p className="brief-panel-sub">{name(target.id).title}</p>}
      </DrawerHeader>
      <div className="brief-panel-body">
        {row && !target && <p className="brief-panel-text">{row.text}</p>}
        {failed && <p className="brief-panel-caveat">{t("failed")}</p>}
        {!detail && !failed && slow && <p className="brief-panel-caveat">{t("loading")}</p>}
        {detail && (
          <>
            {detail.level && (
              <section>
                <h3 className="brief-panel-h">{t("rating")}</h3>
                <p className="brief-panel-text">{detail.level}</p>
              </section>
            )}
            {detail.words.challenges && (
              <section>
                <h3 className="brief-panel-h">{t("challenges")}</h3>
                <p className="brief-panel-text iv-report-words">{detail.words.challenges}</p>
                {detail.original?.challenges && (
                  <>
                    <h4 className="brief-panel-note-label iv-report-original">{t("original")}</h4>
                    <p className="brief-panel-text iv-report-words">{detail.original.challenges}</p>
                  </>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </DrawerShell>
  );
}
