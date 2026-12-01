"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { knownRefs, type EvidenceNames } from "@/lib/brief/interventions/evidence";
import type { Decision } from "@/lib/brief/interventions/feedback";
import type { OptionsReach } from "@/lib/brief/interventions/reach";
import {
  discardOrphan,
  emptyState,
  moveSelected,
  parseState,
  reconcile,
  selectOption,
  setAsideOption,
  setNote,
  storageKey,
  undecide,
  type ReaderState,
} from "@/lib/brief/interventions/state";
import type { InterventionOption, InterventionsFile } from "@/lib/brief/interventions/types";
import type { BriefSource } from "@/lib/brief/source";
import { RefProvider, usePlainText, type Opened, type RefContext } from "./ref-text";
import { sendDecision } from "./send-decision";

/** A country's list of options and the names behind its evidence, from the server. */
export interface BriefInterventions {
  file: InterventionsFile;
  names: EvidenceNames;
}

/** The country's built list; a list for a reader's own focus gets its own key. */
const LIST_KEY = "default";

export interface OptionsModel {
  file: InterventionsFile;
  options: InterventionOption[];
  byId: Map<string, InterventionOption>;
  /** Each option's reach into the brief's figures, for the documents it shows. */
  reach: OptionsReach;
  state: ReaderState;
  select: (option: InterventionOption) => void;
  setAside: (option: InterventionOption) => void;
  undo: (option: InterventionOption) => void;
  move: (option: InterventionOption, by: -1 | 1) => void;
  note: (option: InterventionOption, text: string) => void;
  discardOrphan: (index: number) => void;
  /** Opens an option in the brief's panel. */
  open: (id: string) => void;
  /** The last decision, for screen readers. */
  status: string;
}

const Model = createContext<OptionsModel | null>(null);

export function useOptions(): OptionsModel {
  const model = useContext(Model);
  if (!model) throw new Error("useOptions must be rendered inside OptionsProvider");
  return model;
}

/** The decisions as screen readers hear them; titles in plain words. */
function useStatus() {
  const t = useTranslations("brief.interventions.status");
  const plain = usePlainText();
  return (decision: Decision | "moved", option: InterventionOption, rank: number) => {
    const title = plain(option.title);
    if (decision === "selected") return t("selected", { rank, title });
    if (decision === "moved") return t("moved", { rank, title });
    if (decision === "setAside") return t("setAside", { title });
    return t("restored", { title });
  };
}

function ModelProvider({
  interventions,
  countryId,
  reach,
  onOpen,
  children,
}: {
  interventions: BriefInterventions;
  countryId: string;
  reach: OptionsReach;
  onOpen: (id: string) => void;
  children: ReactNode;
}) {
  const locale = useLocale();
  const say = useStatus();
  const { file } = interventions;
  const options = file.options;
  const [state, setState] = useState<ReaderState>(emptyState);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState("");
  const key = storageKey(countryId, LIST_KEY);

  // The page is built once for every reader, when the site is deployed: the
  // reader's own selection is read from this browser once it has loaded, and
  // brought to the list as it stands now.
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(key);
    } catch {
      // No storage (private mode): the selection lasts for this visit.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(reconcile(parseState(stored), options));
    setLoaded(true);
    // Once, as the page loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // See above.
    }
  }, [state, loaded, key]);

  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);

  const decide = (option: InterventionOption, decision: Decision) => {
    const next =
      decision === "selected"
        ? selectOption(state, option)
        : decision === "setAside"
          ? setAsideOption(state, option)
          : undecide(state, option.id);
    if (next === state) return;
    const rank = next.selected.indexOf(option.id) + 1;
    setState(next);
    setStatus(say(decision, option, rank));
    void sendDecision({
      country: countryId,
      option,
      decision,
      ...(decision === "selected" ? { rank, listSize: next.selected.length } : {}),
      locale,
    });
  };

  const model: OptionsModel = {
    file,
    options,
    byId,
    reach,
    state,
    select: (o) => decide(o, "selected"),
    setAside: (o) => decide(o, "setAside"),
    undo: (o) => decide(o, "undone"),
    move: (o, by) => {
      const next = moveSelected(state, o.id, by);
      if (next === state) return;
      const rank = next.selected.indexOf(o.id) + 1;
      setState(next);
      setStatus(say("moved", o, rank));
      void sendDecision({ country: countryId, option: o, decision: "selected", rank, listSize: next.selected.length, locale });
    },
    note: (o, text) => setState((cur) => setNote(cur, o, text)),
    discardOrphan: (index) => setState((cur) => discardOrphan(cur, index)),
    open: onOpen,
    status,
  };
  return <Model.Provider value={model}>{children}</Model.Provider>;
}

/**
 * Policy intervention options inside the brief (experimental workstream):
 * the list, the reader's selection (kept in this browser), and the names
 * behind every id the AI's text uses. Opening a reference from an option
 * steps further into the brief's panels; Back returns to the option.
 */
export function OptionsProvider({
  interventions,
  source,
  reach,
  onOpen,
  onPush,
  children,
}: {
  interventions: BriefInterventions;
  source: BriefSource;
  /** Each option's reach into the documents the brief shows (lib/brief/interventions/reach.ts). */
  reach: OptionsReach;
  /** Opens an option's panel from the overview. */
  onOpen: (id: string) => void;
  /** Steps from an open panel into a comparison, a target or a report row. */
  onPush: (panel: Opened) => void;
  children: ReactNode;
}) {
  const refs = useMemo<RefContext>(
    () => ({
      known: knownRefs(interventions.names, source.commitments),
      names: interventions.names,
      commitments: new Map(source.commitments.map((c) => [c.id, c])),
      documents: new Map(source.documents.map((d) => [d.id, d])),
      open: onPush,
    }),
    [interventions.names, source, onPush],
  );
  return (
    <RefProvider value={refs}>
      <ModelProvider interventions={interventions} countryId={source.countryId} reach={reach} onOpen={onOpen}>
        {children}
      </ModelProvider>
    </RefProvider>
  );
}
