"use client";

import { useTranslations } from "next-intl";
import type { OptionBasis as Basis } from "@/lib/brief/interventions/types";
import { useNumbers } from "../ink";
import { Bar } from "../spending/spending-section";
import { useRefs } from "./ref-text";

/**
 * The evidence block a recommendation rests on, drawn before its AI text in
 * place of the target pairs (prompt version 6): an area's share of the
 * targets beside its share of the reviewed spending, in the spending
 * section's own row; or the human rights themes with the targets engaging
 * each. The figures are the brief's own for its default documents; the
 * areas and themes are named as the brief names them in the page's language.
 */
export function OptionBasis({ basis }: { basis: Basis }) {
  const t = useTranslations("brief.interventions.basis");
  const ts = useTranslations("brief.spending.areas");
  const tl = useTranslations("briefing.lens");
  const { n, pct } = useNumbers();
  const { names } = useRefs();
  const named = (id: string, english: string) => names.categories?.[id] ?? english;

  if (basis.type === "spending") {
    const years = basis.years.length > 1 ? `${basis.years[0]}-${basis.years[basis.years.length - 1]}` : String(basis.years[0]);
    const max = Math.max(basis.targetShare, basis.spendShare, 0.01);
    const targets = pct(basis.targetShare);
    const spend = pct(basis.spendShare);
    return (
      <section className="iv-basis sp-brief" data-testid="option-basis">
        <div className="sp-step sp-step-areas">
          <h3 className="brief-panel-h">{t("spendingTitle", { years })}</h3>
          <div>
            <div className="sp-row sp-row-head" aria-hidden="true">
              <span>{tl(basis.lens === "globe" ? "globe" : basis.lens)}</span>
              <span>{ts("colTargets")}</span>
              <span>{ts("colSpend")}</span>
            </div>
            <ol className="sp-areas">
              <li className="sp-area">
                <div className="sp-row">
                  <span className="sp-area-name">{named(basis.area, basis.areaName)}</span>
                  <Bar share={basis.targetShare} max={max} ink="targets" label={targets} />
                  <Bar share={basis.spendShare} max={max} ink="spend" label={spend} />
                  <span className="brief-sr-only">{ts("rowLabel", { targets, spend })}</span>
                </div>
              </li>
            </ol>
          </div>
        </div>
      </section>
    );
  }

  const most = Math.max(...basis.themes.map((theme) => theme.targets), 1);
  return (
    <section className="iv-basis iv-basis-themes sp-brief" data-testid="option-basis">
      <div className="sp-step sp-step-areas">
        <h3 className="brief-panel-h">{t("themesTitle")}</h3>
        <div>
          <div className="sp-row sp-row-head" aria-hidden="true">
            <span title={tl("hrTooltip")}>{tl("hr")}</span>
            <span>{t("themesCol", { total: basis.total })}</span>
          </div>
          <ol className="sp-areas">
            {basis.themes.map((theme) => (
              <li key={theme.id} className="sp-area">
                <div className="sp-row">
                  <span className="sp-area-name">{named(theme.id, theme.name)}</span>
                  <Bar share={theme.targets} max={most} ink="targets" label={n(theme.targets)} />
                  {/* The bar and its figure are hidden from screen readers; the count is read here. */}
                  <span className="brief-sr-only">{n(theme.targets)}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
