/**
 * How far each option reaches into the brief's own figures, computed in the
 * browser from the documents the brief shows, so its numbers move with the
 * reader's selection like every other number in the brief.
 *
 * An option acts on targets: those it cites, the targets in the pairs it
 * cites and the policy targets of the national report rows it cites. Its
 * reach is the potential misalignments those targets take part in. That is
 * where the option sits, not what it would resolve.
 *
 * An option is listed while every document it rests on is shown: it argues
 * from those documents, so hiding one takes the option out with it, and
 * showing it again brings the option back.
 *
 * An option resting on an evidence block (the spending table, the human
 * rights themes) carries figures computed for the brief's default documents,
 * so it is listed only while the brief shows exactly those, and is counted
 * apart (`others`): it acts on no target pair.
 */

import type { Scope } from "@/lib/brief/compute";
import type { EvidenceNames } from "./evidence";
import { evidenceIds, type InterventionOption } from "./types";

export interface OptionReach {
  /** Every document the option rests on is shown. */
  shown: boolean;
  /** Targets in the brief's documents the option acts on, in its own order. */
  targets: string[];
  /** Potential misalignments in the brief those targets take part in. */
  misalignments: number;
  budgetLines: number;
  /** Public contracts serving both targets of its cited pairs. */
  contracts: number;
  /** The country's own numbers of the national targets it cites. */
  rows: string[];
}

export interface OptionsReach {
  byOption: Record<string, OptionReach>;
  /** Over the options listed. */
  total: {
    options: number;
    targets: number;
    misalignments: number;
    scopeMisalignments: number;
    /** Options resting on an evidence block, listed. */
    others: number;
  };
}

export function optionsReach(
  options: InterventionOption[],
  names: EvidenceNames,
  scope: Scope,
  defaultDocs: readonly string[],
): OptionsReach {
  const inScope = new Set(scope.commitments.map((c) => c.id));
  const shownDocs = new Set(scope.docs.map((d) => d.id));
  const onDefault = shownDocs.size === new Set(defaultDocs).size && defaultDocs.every((d) => shownDocs.has(d));
  const flagged = scope.comparisons.filter((c) => c.level === "flagged");
  const touching = (targets: Set<string>) => flagged.filter((c) => targets.has(c.a.id) || targets.has(c.b.id)).length;

  const byOption: Record<string, OptionReach> = {};
  const all = new Set<string>();
  let listed = 0;
  let others = 0;
  for (const option of options) {
    const pairs = evidenceIds(option, "pair").flatMap((id) => (names.pairs[id] ? [{ id, ...names.pairs[id] }] : []));
    const rows = evidenceIds(option, "nationalTarget").flatMap((id) => (names.rows[id] ? [names.rows[id]] : []));
    // Every target it rests on, in its own order; budget lines and reported
    // actions are not targets of a document.
    const rests: string[] = [];
    const add = (id: string | null | undefined) => {
      if (id && !names.items[id] && !rests.includes(id)) rests.push(id);
    };
    for (const p of pairs) {
      add(p.a);
      add(p.b);
    }
    for (const id of evidenceIds(option, "target")) add(id);
    for (const row of rows) add(row.target);

    const acted = rests.filter((id) => inScope.has(id));
    const shown = option.basis ? onDefault && acted.length === rests.length : acted.length === rests.length;
    if (shown && option.basis) {
      others += 1;
    } else if (shown) {
      listed += 1;
      acted.forEach((id) => all.add(id));
    }
    byOption[option.id] = {
      shown,
      targets: acted,
      misalignments: touching(new Set(acted)),
      budgetLines: new Set(pairs.flatMap((p) => [p.a, p.b]).filter((id) => names.items[id]?.kind === "budget")).size,
      // A contract serving several of its pairs counts once.
      contracts: new Set(pairs.flatMap((p) => names.contracts?.[p.id] ?? [])).size,
      rows: rows.map((r) => r.number),
    };
  }
  return {
    byOption,
    total: {
      options: listed,
      targets: all.size,
      misalignments: touching(all),
      scopeMisalignments: flagged.length,
      others,
    },
  };
}
