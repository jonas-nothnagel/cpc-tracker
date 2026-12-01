"use client";

import { useTranslations } from "next-intl";
import { evidenceIds, type InterventionOption } from "@/lib/brief/interventions/types";
import { useRefName, useRefs, type Opened } from "./ref-text";

/** One line of the evidence an option cites: what it is, and what opens it. */
export interface EvidenceLine {
  key: string;
  label: string;
  title?: string;
  /** The rating of a pair ("Potential misalignment"). */
  tone?: string;
  open?: Opened;
}

/** The evidence an option cites, by name: its target pairs (a target first,
 *  then what it was read against), national report rows, targets cited on
 *  their own, pairs of documents and thematic areas. */
export function useEvidenceLines(option: InterventionOption): EvidenceLine[] {
  const { names, commitments, documents } = useRefs();
  const t = useTranslations("brief.interventions.evidence");
  const name = useRefName();
  const lines: EvidenceLine[] = [];
  const inPairs = new Set<string>();
  for (const id of evidenceIds(option, "pair")) {
    const pair = names.pairs[id];
    if (!pair) continue;
    const [a, b] = commitments.has(pair.a) || !commitments.has(pair.b) ? [pair.a, pair.b] : [pair.b, pair.a];
    inPairs.add(pair.a).add(pair.b);
    lines.push({
      key: `pair:${id}`,
      label: t("pair", { a: name(a).label, b: name(b).label }),
      title: `${name(a).title}\n${name(b).title}`,
      tone: pair.level === "flagged" ? t("flagged") : pair.level === "high" ? t("high") : undefined,
      open: { kind: "pair", a: pair.a, b: pair.b },
    });
  }
  for (const id of evidenceIds(option, "nationalTarget")) {
    const row = names.rows[id];
    if (!row) continue;
    if (row.target) inPairs.add(row.target);
    lines.push({ key: `row:${id}`, label: t("row", { number: row.number }), title: row.text, open: { kind: "row", id } });
  }
  for (const id of evidenceIds(option, "target")) {
    if (inPairs.has(id) || !commitments.has(id)) continue;
    lines.push({ key: `target:${id}`, label: name(id).label, title: name(id).title, open: { kind: "commitment", id } });
  }
  for (const id of evidenceIds(option, "docPair")) {
    const pair = names.docPairs[id];
    if (!pair) continue;
    lines.push({
      key: `docs:${id}`,
      label: t("pair", { a: documents.get(pair.a)?.name ?? pair.a, b: documents.get(pair.b)?.name ?? pair.b }),
      open: { kind: "docPair", a: pair.a, b: pair.b },
    });
  }
  for (const id of evidenceIds(option, "area")) {
    if (names.areas[id]) lines.push({ key: `area:${id}`, label: t("area", { name: names.areas[id] }) });
  }
  return lines;
}
