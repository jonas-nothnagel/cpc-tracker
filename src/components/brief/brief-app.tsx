"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslations } from "next-intl";
import { scopeOf, type Scope } from "@/lib/brief/compute";
import { buildBriefData } from "@/lib/brief/data";
import { linkParams } from "@/lib/brief/link";
import { paginate } from "@/lib/brief/sections";
import {
  COMPARE_PARAM,
  compareValue,
  compareWithin,
  defaultSelection,
  keepUnchanged,
  NO_COMPARE,
  parseCompare,
  parseSelection,
  selectionQuery,
  type BriefSelection,
  type DocCompare,
  type SectionId,
} from "@/lib/brief/selection";
import type { BriefSource, LensId } from "@/lib/brief/source";
import type { ExploreSetup } from "@/lib/brief/explore/setup";
import { focusKey } from "@/lib/brief/explore/focus";
import type { SpendingSetup } from "@/lib/brief/spending";
import type { Nr7Setup } from "@/lib/brief/nr7";
import { EXPLORE_PARAMS } from "@/lib/brief/explore/state";
import { AreasView } from "./areas/areas-view";
import { ContractsSection, type BriefContracts } from "./contracts/contracts-section";
import { useLinkCurrency } from "./contracts/currency-switch";
import { CurrencyProvider } from "./contracts/money";
import { Explore } from "./explore/explore";
import { useExploreLink } from "./explore/use-explore-link";
import { Builder } from "./builder";
import { Flow } from "./flow";
import { Hero } from "./hero";
import { lensNameOf } from "./lens-tooltip";
import { Hub } from "./hub/hub";
import { BriefPanels } from "./panels";
import { clip } from "./ink";
import { optionsReach } from "@/lib/brief/interventions/reach";
import { isOwnId } from "@/lib/brief/interventions/state";
import { OptionPanel } from "./interventions/option-panel";
import { OptionsProvider, type BriefInterventions } from "./interventions/options-model";
import { OptionsStep } from "./interventions/options-step";
import { OwnPanel } from "./interventions/own-panel";
import { isBriefPanel, type Opened } from "./interventions/ref-text";
import { RowPanel } from "./interventions/row-panel";
import { SelectionSheet } from "./interventions/selection-sheet";
import "./interventions/options.css";
import { SectionView, type SectionHandlers } from "./section-view";
import { Sheets, TitleBlock } from "./sheets";
import { SpendingSection } from "./spending/spending-section";
import { Nr7Section } from "./nr7/nr7-section";
import "./brief.css";
import "./print-page.css";

/** Verbatim commitments for the landing, dealt across documents in turn. */
function driftLines(scope: Scope, max = 108): string[] {
  const byDoc = scope.docs.map((d) => scope.commitments.filter((c) => c.doc === d.id));
  const lines: string[] = [];
  for (let i = 0; lines.length < max && byDoc.some((list) => i < list.length); i++) {
    for (const list of byDoc) {
      if (i < list.length && lines.length < max) lines.push(clip(list[i].text, 150));
    }
  }
  return lines;
}

/** The page's address with `params` as its query, its hash kept, without a
 *  server round trip. */
function replaceQuery(params: URLSearchParams) {
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history.replaceState(window.history.state, "", url);
}

/** Sections the coherence overview shows on screen, each while the brief
 *  keeps it; they print as sections. */
const OVERVIEW_SECTIONS: SectionId[] = ["overall", "together", "aligned", "apart", "commitments", "documents"];

/**
 * The coherence brief. On screen it is one flowing page; the A4 sheets are
 * always laid out (off screen, so their charts are drawn at page size) and
 * come forward as a print preview from the print button, and in print.
 */
export function BriefApp({
  source,
  initialSelection,
  preparedOn,
  explore,
  contracts,
  spending,
  nr7,
  interventions,
  localCurrency = false,
}: {
  source: BriefSource;
  /** The brief the page opens with, before a shared link's choices apply. */
  initialSelection: BriefSelection;
  preparedOn: string;
  /** The explorer's layers and groupings, from the server. */
  explore?: ExploreSetup;
  /** The country's public contract record, where one is baked. */
  contracts?: BriefContracts;
  /** The country's reviewed spending, where its review states the public
   *  spending it is part of. */
  spending?: SpendingSetup;
  /** The country's national biodiversity targets as its report rates them. */
  nr7?: Nr7Setup;
  /** The country's policy intervention options, where a list exists in the
   *  page's language (experimental). */
  interventions?: BriefInterventions;
  /** The page is in the country's own language, the only page where its own
   *  currency appears (by default, with a switch to US$); elsewhere every
   *  amount is in US$. */
  localCurrency?: boolean;
}) {
  const tl = useTranslations("briefing.lens");
  const tp = useTranslations("brief.preview");
  const tx = useTranslations("brief.explore");
  const [selection, setSelection] = useState(initialSelection);
  const [panels, setPanels] = useState<Opened[]>([]);
  const pushPanel = useCallback((next: Opened) => setPanels((stack) => [...stack, next]), []);
  const openOption = useCallback((id: string) => setPanels([{ kind: "option", id }]), []);
  // Two documents the reader sets side by side; the link carries them once
  // both are chosen, so a comparison can be sent on.
  const [compare, setCompareState] = useState<DocCompare>(NO_COMPARE);
  const setCompare = useCallback((next: DocCompare) => {
    setCompareState(next);
    const params = new URLSearchParams(window.location.search);
    const value = compareValue(next);
    if (value) params.set(COMPARE_PARAM, value);
    else params.delete(COMPARE_PARAM);
    replaceQuery(params);
  }, []);
  const [mode, setMode] = useState<"read" | "preview">("read");
  const [builderOpen, setBuilderOpen] = useState(false);
  const [currency, setCurrency] = useLinkCurrency(localCurrency);
  // Where the reader was on the flowing page when the preview opened.
  const readScroll = useRef(0);
  const printRef = useRef<HTMLButtonElement>(null);
  const lastMode = useRef(mode);

  useEffect(() => {
    if (lastMode.current === mode) return;
    lastMode.current = mode;
    if (mode === "preview") {
      // The preview opens at its first page, with Print in reach.
      document.getElementById("brief-main")?.scrollIntoView({ block: "start" });
      printRef.current?.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, readScroll.current);
    }
  }, [mode]);
  const openPreview = () => {
    readScroll.current = window.scrollY;
    setMode("preview");
  };

  const update = useCallback(
    (next: BriefSelection) => {
      setSelection(next);
      // A comparison keeps the documents still in the brief; a panel on a
      // pair of documents closes with either of them.
      const kept = compareWithin(compare, next.docs);
      if (kept !== compare) setCompareState(kept);
      setPanels((stack) =>
        stack.some((p) => p.kind === "docPair" && !(next.docs.includes(p.a) && next.docs.includes(p.b))) ? [] : stack,
      );
      // A shallow URL update keeps the brief shareable without a server
      // round trip; every number is computed here from the source.
      const params = new URLSearchParams(selectionQuery(next, source));
      // The explorer's part of the link, and the currency, stay as they are.
      const current = new URLSearchParams(window.location.search);
      for (const key of [...EXPLORE_PARAMS, "cur"]) {
        const value = current.get(key);
        if (value) params.set(key, value);
      }
      const value = compareValue(kept);
      if (value) params.set(COMPARE_PARAM, value);
      replaceQuery(params);
    },
    [source, compare],
  );

  const scope = useMemo(() => scopeOf(source, selection.docs), [source, selection.docs]);
  const pages = useMemo(() => paginate(selection.sections), [selection.sections]);
  const lines = useMemo(() => driftLines(scope), [scope]);
  const data = useMemo(
    () => buildBriefData(source, scope, selection.lens),
    [source, scope, selection.lens],
  );
  const lensName = selection.lens ? lensNameOf(source.lenses, selection.lens, tl) : null;
  // The options' reach follows the documents the brief shows, like every figure in it.
  const reach = useMemo(
    () =>
      interventions
        ? optionsReach(
            interventions.file.options,
            interventions.names,
            scope,
            source.documents.filter((d) => d.defaultOn).map((d) => d.id),
          )
        : null,
    [interventions, scope, source.documents],
  );
  // The explorer, and a comparison a shared link opens beside its centre (the
  // ring opens anew with it).
  const {
    state: exploreState,
    dispatch: dispatchExplore,
    follow: followExploreLink,
    pair: linkedPair,
  } = useExploreLink(source, explore);

  // The page is built once for every reader, when the site is deployed: the
  // choices a shared link carries apply once it has loaded (the currency's
  // in useLinkCurrency).
  useEffect(() => {
    const params = linkParams(window.location.search);
    const linked = parseSelection(params, source);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (params.docs || params.lens || params.sections) setSelection((cur) => keepUnchanged(cur, linked));
    followExploreLink(params, linked.docs);
    // Two documents the link compares: chosen, with their panel open.
    const linkedCompare = parseCompare(params, linked.docs);
    if (linkedCompare?.a && linkedCompare.b) {
      setCompareState(linkedCompare);
      setPanels([{ kind: "docPair", a: linkedCompare.a, b: linkedCompare.b }]);
    }
    // Once, as the page loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Say so whenever the commitments on the page are not the documents' own wording.
  const translation = scope.commitments.some((c) => c.translated === "machine")
    ? "machine"
    : scope.commitments.some((c) => c.translated === "translation")
      ? "source"
      : null;

  const handlers: SectionHandlers = useMemo(
    () => ({
      onOpenPair: (a, b) => setPanels([{ kind: "pair", a, b }]),
      // Opening a pair of documents, from anywhere, chooses the two.
      onOpenDocPair: (a, b) => {
        setCompare({ a, b });
        setPanels([{ kind: "docPair", a, b }]);
      },
      onOpenCommitment: (id) => setPanels([{ kind: "commitment", id }]),
      onOpenTheme: (type, name) => setPanels([{ kind: "theme", type, name }]),
    }),
    [setCompare],
  );

  // A target from the overview goes to the ring's centre, and the reader with it.
  const exploreTarget = (id: string) => {
    dispatchExplore({ type: "focus", id });
    document.getElementById("brief-explore")?.scrollIntoView({ behavior: "smooth", block: "start" });
    // Keyboard and screen-reader users arrive where the page went.
    document.getElementById("brief-explore-title")?.focus({ preventScroll: true });
  };

  // An area from the spending, in the lens the spending shows, goes to the
  // ring's centre with the budget lines shown.
  const exploreArea = (areaId: string, lens: LensId) => {
    dispatchExplore({ type: "layer", layer: "budget", on: true });
    exploreTarget(focusKey({ kind: "area", lens, id: areaId }));
  };

  const readBrief = () =>
    document.getElementById("brief-main")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const customize = () => {
    // A hidden builder has to be back on the page before the reader can go to it.
    flushSync(() => setBuilderOpen(true));
    const title = document.getElementById("brief-builder-title");
    title?.scrollIntoView({ behavior: "smooth", block: "start" });
    title?.focus({ preventScroll: true });
  };
  const preview = mode === "preview";
  const hubKept = selection.sections.some((id) => OVERVIEW_SECTIONS.includes(id));
  const optionsKept = reach !== null && selection.sections.includes("options");
  const top = panels[panels.length - 1];
  const back = panels.length > 1 ? () => setPanels((stack) => stack.slice(0, -1)) : undefined;
  const close = () => setPanels([]);

  const page = (
    <div data-brief className="brief-root">
      <Hero
        origin={source}
        countryName={source.countryName}
        commitments={scope.commitments.length}
        documents={scope.docs.length}
        comparisons={scope.comparisons.length}
        lines={lines}
        translation={translation}
        onRead={readBrief}
        onCustomize={customize}
      />
      <div className="brief-desk" data-mode={mode} data-builder={builderOpen ? "open" : "hidden"}>
        <Builder
          source={source}
          selection={selection}
          pageCount={pages.length}
          open={builderOpen}
          onToggle={() => setBuilderOpen((o) => !o)}
          onChange={update}
          onReset={() => update(defaultSelection(source))}
          onPrint={() => (preview ? window.print() : openPreview())}
        />
        <div className="brief-main" id="brief-main">
          {preview && (
            <div className="brief-preview-bar" data-screen-only>
              <p className="brief-preview-pages">{tp("pages", { count: pages.length })}</p>
              <button ref={printRef} type="button" className="brief-button-primary" onClick={() => window.print()}>
                {tp("print")}
              </button>
              <button type="button" className="brief-button-quiet" onClick={() => setMode("read")}>
                {tp("back")}
              </button>
            </div>
          )}
          <Flow
            hidden={preview}
            overview={
              hubKept ? (
                <Hub
                  data={data}
                  sections={selection.sections}
                  onOpenTheme={handlers.onOpenTheme}
                  onOpenCommitment={handlers.onOpenCommitment}
                  onOpenDocPair={handlers.onOpenDocPair}
                  compare={compare}
                  onCompare={setCompare}
                  onExplore={explore ? exploreTarget : undefined}
                />
              ) : undefined
            }
            sections={selection.sections.filter(
              (id) =>
                !OVERVIEW_SECTIONS.includes(id) &&
                (id !== "contracts" || contracts !== undefined) &&
                (id !== "spending" || spending !== undefined) &&
                (id !== "nr7" || nr7 !== undefined) &&
                (id !== "options" || optionsKept),
            )}
            renderSection={(id) =>
              id === "options" ? (
                <OptionsStep />
              ) : id === "spending" && spending ? (
                <SpendingSection
                  setup={spending}
                  source={source}
                  docs={selection.docs}
                  lens={selection.lens}
                  onLens={(next) => update({ ...selection, lens: next })}
                  currency={currency}
                  onCurrency={localCurrency ? setCurrency : undefined}
                  onExploreArea={explore?.layers?.items.some((it) => it.layer === "budget") ? exploreArea : undefined}
                />
              ) : id === "nr7" && nr7 ? (
                <Nr7Section
                  setup={nr7}
                  spending={spending}
                  source={source}
                  scope={scope}
                  currency={currency}
                  onExplore={explore ? exploreTarget : undefined}
                  onOpenPair={(a, b) => setPanels([{ kind: "pair", a, b }])}
                />
              ) : id === "contracts" && contracts ? (
                <ContractsSection
                  contracts={contracts}
                  docs={selection.docs}
                  lens={selection.lens}
                  onLens={(next) => update({ ...selection, lens: next })}
                  currency={currency}
                  onCurrency={localCurrency ? setCurrency : undefined}
                  onExplore={explore ? exploreTarget : undefined}
                />
              ) : id === "areas" ? (
                <AreasView
                  source={source}
                  data={data}
                  lens={selection.lens}
                  onLens={(next) => update({ ...selection, lens: next })}
                  onExplore={explore ? exploreTarget : undefined}
                  onOpenCommitment={handlers.onOpenCommitment}
                  onOpenAreaPair={(pair) => setPanels([{ kind: "areaPair", ...pair }])}
                />
              ) : (
                <SectionView id={id} variant="screen" data={data} lensName={lensName} handlers={handlers} />
              )
            }
          />
          <Sheets
            pages={pages}
            countryName={source.countryName}
            preparedOn={preparedOn}
            hidden={!preview}
            titleBlock={
              <TitleBlock
                countryName={source.countryName}
                commitments={scope.commitments.length}
                documents={scope.docs.length}
                comparisons={scope.comparisons.length}
                translation={translation}
              />
            }
            renderSection={(id) => (
              <SectionView id={id} variant="print" data={data} lensName={lensName} handlers={handlers} />
            )}
          />
        </div>
      </div>
      {explore && (
        <section
          id="brief-explore"
          className="brief-explore"
          data-screen-only
          hidden={preview}
          aria-labelledby="brief-explore-title"
        >
          <h2 id="brief-explore-title" className="brief-sec-title" tabIndex={-1}>
            {tx("title")}
          </h2>
          <Explore
            key={linkedPair ? `${linkedPair.a}~${linkedPair.b}` : undefined}
            source={source}
            data={data}
            state={exploreState}
            dispatch={dispatchExplore}
            groups={explore.groups}
            layers={explore.layers}
            initialPair={linkedPair}
          />
        </section>
      )}
      <div data-screen-only>
        {top?.kind === "option" && isOwnId(top.id) ? (
          <OwnPanel key={top.id} id={top.id} onBack={back} onClose={close} />
        ) : top?.kind === "option" ? (
          <OptionPanel key={top.id} id={top.id} onBack={back} onClose={close} />
        ) : top?.kind === "row" ? (
          <RowPanel key={top.id} countryId={source.countryId} id={top.id} onBack={back} onClose={close} />
        ) : (
          <BriefPanels
            stack={panels.filter(isBriefPanel)}
            depth={panels.length}
            source={source}
            data={data}
            onPush={pushPanel}
            onBack={() => setPanels((stack) => stack.slice(0, -1))}
            onClose={close}
          />
        )}
      </div>
      {interventions && <SelectionSheet countryName={source.countryName} />}
    </div>
  );
  const withOptions =
    interventions && reach ? (
      <OptionsProvider interventions={interventions} source={source} reach={reach} onOpen={openOption} onPush={pushPanel}>
        {page}
      </OptionsProvider>
    ) : (
      page
    );
  // One currency for every amount on the page, the contracts under a comparison too.
  return (
    <CurrencyProvider currency={currency} rate={contracts?.setup.file.source.usdRate ?? 0} local={localCurrency}>
      {withOptions}
    </CurrencyProvider>
  );
}
