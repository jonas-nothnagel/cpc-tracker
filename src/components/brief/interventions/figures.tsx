"use client";

import { useTranslations } from "next-intl";
import type { OptionReach } from "@/lib/brief/interventions/reach";

/** An option's evidence beyond its target pairs, as one line of figures:
 *  budget lines, public contracts, national targets of the country's report.
 *  With `misalignments`, the potential misalignments its targets take part
 *  in lead the line. */
export function useFigures() {
  const t = useTranslations("brief.interventions.figures");
  const tc = useTranslations("brief.themes.count");
  return (reach: OptionReach, misalignments = false): string => {
    const parts: string[] = [];
    if (misalignments) parts.push(tc("apart", { count: reach.misalignments }));
    if (reach.budgetLines > 0) parts.push(t("budgetLines", { count: reach.budgetLines }));
    if (reach.contracts > 0) parts.push(t("contracts", { count: reach.contracts }));
    if (reach.rows.length > 0) parts.push(t("rows", { count: reach.rows.length, list: reach.rows.join(", ") }));
    return parts.join(" · ");
  };
}
