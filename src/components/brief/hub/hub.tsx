"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  findDocPair,
  MIN_PAIR_COMPARISONS,
  shareOf,
  type DocPairStat,
  type Tone,
  type ToneCounts,
} from "@/lib/brief/compute";
import { MAX_THEMES, type BriefData } from "@/lib/brief/data";
import { DOT_ORDER } from "@/lib/brief/dot-layout";
import {
  HUB_TOP,
  MARK_TEXT,
  namesConcentration,
  pairInOrder,
  sideLevel,
  type HubGroup,
  type HubMark,
  type HubStage,
  type HubTone,
  type MapFocus,
} from "@/lib/brief/hub";
import { NO_COMPARE, SECTION_IDS, type DocCompare, type SectionId } from "@/lib/brief/selection";
import { getDocPairKey, getStorylineDocPairKeys } from "@/lib/coherence-briefing";
import type { AlignmentMechanism } from "@/types";
import { DOT_COLORS } from "../dot-field";
import { commitmentLine, useNumbers } from "../ink";
import { StrongestList } from "../sections/aligned";
import { ReviewList } from "../sections/commitments";
import { DocList, ResultBar } from "../sections/documents";
import { useOverallHeadline } from "../sections/overall";
import { ThemeList } from "../sections/themes";
import { CompareLine } from "./compare-line";
import { HubCanvas, type HubTarget } from "./hub-canvas";

export type HubStep = "overview" | "map" | "reinforce" | "apart" | "documents";

/** Most targets the list of targets to review first shows (its data holds eight). */
const REVIEW_MAX = 8;

const aligned = (c: ToneCounts) => (c.total > 0 ? c.reinforce / c.total : 0);

/** A document named in a finding: set apart, and a way into it. An inline
 *  element with a button's role, so a long name wraps with the sentence. */
function DocName({
  children,
  onSelect,
  onHover,
}: {
  children: ReactNode;
  onSelect?: () => void;
  /** Pointing at the name brings its part of the field forward. */
  onHover?: (on: boolean) => void;
}) {
  if (!onSelect) return <span className="brief-docname brief-docname-static">{children}</span>;
  return (
    <span
      role="button"
      tabIndex={0}
      className="brief-docname"
      onClick={onSelect}
      onPointerEnter={onHover ? () => onHover(true) : undefined}
      onPointerLeave={onHover ? () => onHover(false) : undefined}
      onFocus={onHover ? () => onHover(true) : undefined}
      onBlur={onHover ? () => onHover(false) : undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      {children}
    </span>
  );
}

/** The step across the middle of the window, if any. */
function stepAtMiddle(root: HTMLElement | null): HubStep | null {
  const y = window.innerHeight / 2;
  for (const el of root?.querySelectorAll<HTMLElement>("[data-step]") ?? []) {
    const box = el.getBoundingClientRect();
    if (box.top <= y && box.bottom >= y) return el.dataset.step as HubStep;
  }
  return null;
}

/** A theme (`theme:<side>:<n>`), a type of potential misalignment
 *  (`kind:<type>`) or a target (`target:<side>:<id>`) under the pointer:
 *  the side of the map it belongs to, and what that side brings forward. */
function previewOf(key: string | null): { side: HubTone; focus: MapFocus } | null {
  if (!key) return null;
  const theme = /^theme:(reinforce|apart):(\d+)$/.exec(key);
  if (theme) return { side: theme[1] as HubTone, focus: { kind: "theme", index: Number(theme[2]) } };
  if (key.startsWith("kind:")) {
    return { side: "apart", focus: { kind: "mechanism", mechanism: key.slice(5) as AlignmentMechanism } };
  }
  const target = /^target:(reinforce|apart):(.+)$/.exec(key);
  if (target) return { side: target[1] as HubTone, focus: { kind: "target", id: target[2] } };
  return null;
}

/**
 * The coherence overview on screen: the dot field of every target pair on
 * one side, the steps of the overview beside it, each a level deeper. The
 * overall picture by rating; the same dots as a map of the documents; each
 * side of it as its own landscape (what works well together, areas of potential misalignment),
 * its targets named on the map and listed, its themes and types brought
 * forward on request; and one document in the centre with its pairs with
 * every other. A single target is explored further on the ring. Only the
 * parts of the sections the brief keeps are shown.
 */
export function Hub({
  data,
  sections = SECTION_IDS,
  onOpenTheme,
  onOpenCommitment,
  onOpenDocPair,
  compare = NO_COMPARE,
  onCompare,
  onExplore,
}: {
  data: BriefData;
  /** The sections the brief keeps: the overall picture and the map go with
   *  the overall coherence, each list and its themes with their own
   *  section, a step once none of its parts is kept. */
  sections?: readonly SectionId[];
  onOpenTheme?: (type: "reinforcement" | "friction", name: string) => void;
  onOpenCommitment?: (id: string) => void;
  onOpenDocPair?: (a: string, b: string) => void;
  /** Two documents the reader sets side by side, in the map's line and on
   *  the map itself. */
  compare?: DocCompare;
  onCompare?: (next: DocCompare) => void;
  /** Puts a target in the centre of the ring further down. */
  onExplore?: (id: string) => void;
}) {
  const tb = useTranslations("brief");
  const th = useTranslations("brief.hub");
  const ts = useTranslations("brief.sections");
  const tm = useTranslations("labels.contradictionType");
  const td = useTranslations("labels.contradictionDescription");
  const { n, pct } = useNumbers();
  const overall = useOverallHeadline(data);

  const [active, setActive] = useState<HubStep>("overview");
  // What the pointer or keyboard is on: its key, the step it sits in (none
  // for the field itself) and the step that led when it arrived.
  const [hover, setHover] = useState<{ key: string; home: HubStep | null; at: HubStep } | null>(null);
  // The target the reader keeps forward on each side.
  const [picked, setPicked] = useState<Record<HubTone, string | null>>({ reinforce: null, apart: null });
  // A rating chosen in the overall picture, brought forward on the map
  // until the reader moves on.
  const [mapTone, setMapTone] = useState<HubTone | null>(null);
  // The document at the centre of the hub, and the row open in the list: the
  // first document's until the reader opens or closes one (undefined), so a
  // shared link's documents, applied once the page has loaded, open theirs.
  const firstDoc = data.docs[0]?.doc.id ?? null;
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const inScope = (id: string | null) => id !== null && data.docs.some((d) => d.doc.id === id);
  const focus = inScope(chosen) ? chosen : firstDoc;
  const openDoc = open === undefined ? firstDoc : inScope(open) ? open : null;

  const root = useRef<HTMLDivElement>(null);
  const stepEl = (step: HubStep) => root.current?.querySelector<HTMLElement>(`[data-step="${step}"]`) ?? null;
  const hasPairs = data.counts.total > 0;
  const hasApart = data.counts.apart > 0;
  const hasStrong = data.strongest.length > 0;

  // The parts the brief keeps, and the steps that hold them.
  const keeps = (id: SectionId) => sections.includes(id);
  const keepsDocuments = keeps("documents");
  const steps: HubStep[] = [];
  if (keeps("overall")) steps.push("overview");
  if (hasPairs) {
    if (keeps("overall")) steps.push("map");
    if (keeps("aligned") || keeps("together")) steps.push("reinforce");
    if (keeps("commitments") || keeps("apart")) steps.push("apart");
    if (keepsDocuments) steps.push("documents");
  }
  const stepsKey = steps.join(" ");
  // The step that leads; while the brief no longer keeps it, the first one kept.
  const lead: HubStep = steps.includes(active) ? active : (steps[0] ?? "overview");

  const concentration = data.concentration;
  const reviewLimit = concentration.concentrated
    ? Math.min(REVIEW_MAX, Math.max(HUB_TOP, concentration.top.length))
    : HUB_TOP;
  // The strongest alignments are listed as the potential misalignments are:
  // every target their sentence counts (up to eight), so each name on the
  // map has its row.
  const strong = data.strongConcentration;
  const strongLimit = strong.concentrated ? Math.min(REVIEW_MAX, Math.max(HUB_TOP, strong.top.length)) : HUB_TOP;
  // The targets with pairs on each side: a picked target the selection
  // leaves without any is let go.
  const onSide = useMemo(() => {
    const sets: Record<HubTone, Set<string>> = { reinforce: new Set(), apart: new Set() };
    for (const c of data.scope.comparisons) {
      const side: HubTone | null = c.level === sideLevel("reinforce") ? "reinforce" : c.level === sideLevel("apart") ? "apart" : null;
      if (!side) continue;
      sets[side].add(c.a.id);
      sets[side].add(c.b.id);
    }
    return sets;
  }, [data]);
  const pickedOn = (side: HubTone) => {
    const id = picked[side];
    return id !== null && onSide[side].has(id) ? id : null;
  };

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    // A step leads while it crosses the middle of the window. When the lead
    // leaves after a jump (the walkthrough, a link), the step now at the
    // middle leads, even one that was in the band all along.
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const step = (entry.target as HTMLElement).dataset.step as HubStep | undefined;
          if (!step) continue;
          if (entry.isIntersecting) setActive(step);
          else {
            const next = stepAtMiddle(root.current);
            if (next) setActive((cur) => (cur === step ? next : cur));
          }
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    root.current?.querySelectorAll("[data-step]").forEach((el) => io.observe(el));
    return () => io.disconnect();
    // Steps come and go with the brief's sections and the selection (no
    // pairs at all): observe anew.
  }, [stepsKey]);

  // A step the brief no longer keeps hands the lead to the step now at the
  // middle of the window, else to the first one kept.
  useEffect(() => {
    const kept = stepsKey ? (stepsKey.split(" ") as HubStep[]) : [];
    if (kept.length === 0 || kept.includes(active)) return;
    setActive(stepAtMiddle(root.current) ?? kept[0]);
  }, [stepsKey, active]);

  // A target picked on the map: once its row has opened, the row is brought
  // to the middle of the window unless it is already in view.
  const reveal = useRef<{ side: HubTone; id: string } | null>(null);
  useEffect(() => {
    const want = reveal.current;
    if (!want) return;
    reveal.current = null;
    const rows = stepEl(want.side)?.querySelectorAll<HTMLElement>("[data-row]") ?? [];
    const row = [...rows].find((el) => el.dataset.row === want.id);
    if (!row) return;
    const box = row.getBoundingClientRect();
    if (box.top >= 0 && box.bottom <= window.innerHeight) return;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [picked]);

  // A rating brought forward on the map holds while the map leads.
  const lastLead = useRef<HubStep>(lead);
  useEffect(() => {
    if (lastLead.current === "map" && lead !== "map") setMapTone(null);
    lastLead.current = lead;
  }, [lead]);

  // It holds while its own step leads, or until another step takes the lead
  // (a row keeps focus after the reader scrolled away).
  const hovered = hover && (hover.home === lead || hover.at === lead) ? hover.key : null;
  const pointAt = (home: HubStep | null) => (key: string | null) =>
    setHover((prev) =>
      key === null ? null : prev && prev.key === key && prev.home === home ? prev : { key, home, at: lead },
    );
  const setHovered = pointAt(null);

  // A theme, type or target the reader points at shows its pairs on its own
  // side of the map, whichever step leads.
  const preview = previewOf(hovered);
  const axisDoc = hovered?.startsWith("axis:") ? hovered.slice(5) : null;
  // The documents chosen for a comparison, while they are in the brief: one
  // holds its row and column forward on the map, two their block. With a
  // single pair of documents there is nothing to choose.
  const chosenDocs =
    data.pairs.length > 1
      ? [compare.a, compare.b].filter((id): id is string => id !== null && data.docs.some((d) => d.doc.id === id))
      : [];
  const chosenPair = chosenDocs.length === 2 ? getDocPairKey(chosenDocs[0], chosenDocs[1]) : null;
  const heldFocus: MapFocus | null =
    chosenDocs.length === 2
      ? { kind: "pair", a: chosenDocs[0], b: chosenDocs[1] }
      : chosenDocs.length === 1
        ? { kind: "doc", doc: chosenDocs[0] }
        : null;
  const sideFocus = (side: HubTone): MapFocus => {
    if (axisDoc) return { kind: "doc", doc: axisDoc };
    const id = pickedOn(side);
    return id ? { kind: "target", id } : { kind: "top" };
  };
  const stageSpec: HubStage = preview
    ? { kind: "map", side: preview.side, focus: preview.focus }
    : lead === "overview"
      ? { kind: "overview" }
      : lead === "map"
        ? {
            kind: "map",
            ...(mapTone ? { tone: mapTone } : {}),
            // A rating chosen in the overall picture comes before a held comparison.
            ...(axisDoc
              ? { focus: { kind: "doc", doc: axisDoc } }
              : heldFocus && !mapTone
                ? { focus: heldFocus }
                : {}),
          }
        : lead === "reinforce" || lead === "apart"
          ? { kind: "map", side: lead, focus: sideFocus(lead) }
          : focus
            ? { kind: "doc", doc: focus }
            : { kind: "overview" };
  const specKey = JSON.stringify(stageSpec);
  // One stage object per step and question, so the field only re-forms when they change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stage = useMemo<HubStage>(() => stageSpec, [specKey]);

  const goTo = (step: HubStep) => {
    const el = stepEl(step);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    // Keyboard and screen-reader users arrive where the pointer went.
    el.querySelector<HTMLElement>("h2, h3")?.focus({ preventScroll: true });
  };
  const focusDoc = (id: string) => {
    setOpen(id);
    setChosen(id);
  };
  // A rating from the overall picture: on to the map, with its pairs forward.
  const showTone = (tone: HubTone) => {
    setMapTone(tone);
    goTo("map");
  };
  // A second click on the kept target lets it go.
  const pick = (side: HubTone) => (id: string) =>
    setPicked((cur) => ({ ...cur, [side]: cur[side] === id ? null : id }));
  const toggleDoc = (id: string) => {
    setOpen(openDoc === id ? null : id);
    setChosen(id);
  };

  const c = data.counts;
  const share = (v: number) => (c.total > 0 ? v / c.total : 0);
  const docName = (id: string) => data.scope.docs.find((d) => d.id === id)?.name ?? id;
  const pairStat = (a: string, b: string) => findDocPair(data.pairs, a, b);
  const commitment = (id: string) => data.scope.commitments.find((x) => x.id === id);
  const mixTotal = data.mix.reduce((sum, m) => sum + m.count, 0);
  const pairCounts = (counts: ToneCounts) => {
    const part = (v: number) => pct(counts.total > 0 ? v / counts.total : 0);
    return tb("panel.docPairCounts", {
      total: counts.total,
      aligned: part(counts.reinforce),
      partial: part(counts.partial),
      apart: part(counts.apart),
    });
  };

  // Findings that name documents: the names lead into the documents, and
  // pointing at them brings their block forward on the map.
  const pairNames = (pair: DocPairStat) => {
    const openPair = () => onOpenDocPair?.(pair.a.id, pair.b.id);
    const block = getDocPairKey(pair.a.id, pair.b.id);
    const point = (on: boolean) => pointAt("map")(on ? block : null);
    const name = (chunks: ReactNode) => (
      <DocName onSelect={openPair} onHover={point}>
        {chunks}
      </DocName>
    );
    return { docA: pair.a.name, docB: pair.b.name, first: name, second: name };
  };
  const leadLine = (tone: "reinforce" | "apart") => {
    const lead = data.leading[tone];
    const key = tone === "reinforce" ? "together" : "apart";
    if (!lead) {
      return tb(`${key}.headlineFallback`, {
        pct: pct(data.counts.total > 0 ? data.counts[tone] / data.counts.total : 0),
      });
    }
    return th.rich(tone === "reinforce" ? "leadTogether" : "leadApart", {
      ...pairNames(lead),
      pct: pct(shareOf(lead.counts, tone)),
    });
  };
  // The map's finding. The only pair of documents is described, not ranked;
  // a pair that leads both sides is named once with both shares, so the two
  // findings never read as contradicting each other.
  const onlyPair = data.pairs.length === 1 ? data.pairs[0] : null;
  const leadsBoth = (() => {
    const { reinforce, apart } = data.leading;
    return reinforce && apart && reinforce.a.id === apart.a.id && reinforce.b.id === apart.b.id ? reinforce : null;
  })();
  const bothShares = (pair: DocPairStat) => ({
    ...pairNames(pair),
    aligned: pct(shareOf(pair.counts, "reinforce")),
    apart: pct(shareOf(pair.counts, "apart")),
  });
  const mapLead = onlyPair
    ? th.rich("leadOnly", bothShares(onlyPair))
    : leadsBoth
      ? th.rich("leadBoth", bothShares(leadsBoth))
      : leadLine("reinforce");
  const leadBlocks = [data.leading.reinforce, data.leading.apart]
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .map((p) => getDocPairKey(p.a.id, p.b.id));
  const themeRows = (tone: HubTone) => (tone === "reinforce" ? data.together : data.apart).rows.slice(0, MAX_THEMES);
  // The map outlines the pairs of documents a finding names: the two lead
  // pairs on the map itself, a theme's pairs while it is pointed at.
  const previewTheme = preview?.focus.kind === "theme" ? themeRows(preview.side)[preview.focus.index] : undefined;
  const themeBlocks = previewTheme ? [...getStorylineDocPairKeys(previewTheme.storyline)] : null;
  // Documents the reader chose replace the findings' outlines.
  const mapBlocks = chosenPair ? [chosenPair] : chosenDocs.length > 0 ? [] : leadBlocks;
  const outlined = themeBlocks ?? (lead === "map" && !preview ? mapBlocks : []);

  // The document at the centre, in one line: its shares, and the other
  // document with the highest share of potential misalignment (among those
  // with enough target pairs to rate).
  const focusStat = data.docs.find((d) => d.doc.id === focus) ?? null;
  const takeaway = (() => {
    if (!focusStat || !focus) return null;
    const counts = focusStat.counts;
    const values = {
      doc: focusStat.doc.name,
      aligned: pct(aligned(counts)),
      apart: pct(counts.total > 0 ? counts.apart / counts.total : 0),
      total: counts.total,
      name: (chunks: ReactNode) => <DocName>{chunks}</DocName>,
    };
    if (counts.apart === 0) return th.rich("focusNone", values);
    const worst = data.pairs
      .filter((p) => (p.a.id === focus || p.b.id === focus) && p.counts.total >= MIN_PAIR_COMPARISONS && p.counts.apart > 0)
      .map((p) => ({ other: p.a.id === focus ? p.b : p.a, share: shareOf(p.counts, "apart") }))
      .sort((x, y) => y.share - x.share)[0];
    if (!worst) return th.rich("focusPlain", values);
    return th.rich("focus", {
      ...values,
      partner: worst.other.name,
      partnerShare: pct(worst.share),
      other: (chunks: ReactNode) => (
        <DocName onSelect={() => onOpenDocPair?.(focus, worst.other.id)}>{chunks}</DocName>
      ),
    });
  })();

  const labelFor = (g: HubGroup): ReactNode => {
    if (stage.kind === "overview") return pct(share(g.count));
    const counts = stage.kind === "doc" ? pairStat(stage.doc, g.key)?.counts : undefined;
    return (
      <>
        <span className="brief-hub-label-name">{docName(g.key)}</span>
        {counts && counts.total > 0 && (
          <span className="brief-hub-label-bar">
            <ResultBar counts={counts} />
          </span>
        )}
      </>
    );
  };

  // On the whole map, a document's name chooses it for a comparison: a
  // first name holds it, a second opens the two, a chosen name lets it go.
  const plainMap = stage.kind === "map" && !stage.side;
  const chooseDoc = (id: string) => {
    const { a, b } = compare;
    if (id === a) onCompare?.({ a: null, b });
    else if (id === b) onCompare?.({ a, b: null });
    else if (a && b) onCompare?.({ a: id, b: null });
    else if (a || b) onOpenDocPair?.(a ?? id, a ? id : (b as string));
    else onCompare?.({ a: id, b: null });
  };
  // A block opens its two documents in the order the reader chose them.
  const openBlock = (x: string, y: string) =>
    compare.a === y || compare.b === x ? onOpenDocPair?.(y, x) : onOpenDocPair?.(x, y);
  const chooseAction = (id: string) => {
    if (id === compare.a || id === compare.b) return th("compare.tipLeave");
    const one = compare.a && compare.b ? null : (compare.a ?? compare.b);
    return one ? th("compare.tipWith", { doc: docName(one) }) : th("compare.tipChoose");
  };

  const markCount = (side: HubTone, count: number) =>
    side === "apart" ? th("countApart", { count }) : tb("aligned.row", { count });

  const tipFor = (t: HubTarget): ReactNode => {
    if (t.kind === "axis") {
      const stat = data.docs.find((d) => d.doc.id === t.axis.key);
      const action = plainMap && onCompare ? (
        <span className="brief-hub-tip-action">{chooseAction(t.axis.key)}</span>
      ) : null;
      if (!stat) return docName(t.axis.key);
      return (
        <>
          <strong>{stat.doc.name}</strong>
          <br />
          {pairCounts(stat.counts)}
          {action}
        </>
      );
    }
    if (t.kind === "mark") {
      const c = commitment(t.mark.id);
      const side = stage.kind === "map" ? stage.side : undefined;
      return (
        <>
          <strong>{c ? commitmentLine(c, 110) : t.mark.id}</strong>
          <br />
          {side ? markCount(side, t.mark.count) : n(t.mark.count)}
          <br />
          <span className="brief-hub-tip-meta">{docName(t.mark.doc)}</span>
        </>
      );
    }
    const g = t.group;
    if (stage.kind === "overview") {
      const tone = g.key as Tone;
      return (
        <>
          <strong>{n(g.count)}</strong> {tb(`tone.${tone}`)} ({pct(share(g.count))})
        </>
      );
    }
    if (stage.kind === "map") {
      // A block's two documents apart, each beside its colour as on the
      // map's edges, then their figures.
      const [a, b] = pairInOrder(g.key, data.scope.docs);
      const counts = pairStat(a, b)?.counts;
      const colour = (id: string) => data.scope.docs.find((d) => d.id === id)?.color;
      return (
        <>
          {[a, b].map((id) => (
            <span key={id} className="brief-hub-tip-doc" style={{ "--doc": colour(id) } as CSSProperties}>
              {docName(id)}
            </span>
          ))}
          {counts && <span className="brief-hub-tip-figures">{pairCounts(counts)}</span>}
          {onOpenDocPair && <span className="brief-hub-tip-action">{th("compare.open")}</span>}
        </>
      );
    }
    const counts = stage.kind === "doc" ? pairStat(stage.doc, g.key)?.counts : undefined;
    if (!counts) return docName(g.key);
    return (
      <>
        <strong>{docName(g.key)}</strong>
        <br />
        {pairCounts(counts)}
      </>
    );
  };
  const clickable = (t: HubTarget) => {
    // A document's name chooses it on the whole map; elsewhere it leads on
    // to the documents while the brief keeps them.
    if (t.kind === "axis") return (plainMap && onCompare !== undefined) || keepsDocuments;
    if (t.kind !== "group") return true;
    if (stage.kind === "overview") return t.group.key === "reinforce" || t.group.key === "apart";
    return true;
  };
  const onSelect = (t: HubTarget) => {
    if (t.kind === "axis") {
      if (plainMap && onCompare) {
        chooseDoc(t.axis.key);
        return;
      }
      focusDoc(t.axis.key);
      goTo("documents");
      return;
    }
    if (t.kind === "mark") {
      if (stage.kind === "map" && stage.side) {
        // Picking (not letting go) shows the target's row beside the map.
        if (pickedOn(stage.side) !== t.mark.id) reveal.current = { side: stage.side, id: t.mark.id };
        pick(stage.side)(t.mark.id);
      }
      return;
    }
    const g = t.group;
    if (stage.kind === "overview") showTone(g.key as HubTone);
    // Around a document, another document takes the centre.
    else if (stage.kind === "doc") focusDoc(g.key);
    else if (stage.kind === "map") {
      const [a, b] = pairInOrder(g.key, data.scope.docs);
      openBlock(a, b);
    }
  };

  const markLabel = (m: HubMark): ReactNode => {
    const c = commitment(m.id);
    return (
      <>
        <span className="brief-hub-mark-name">{c ? commitmentLine(c, MARK_TEXT) : m.id}</span>
        <span className="brief-hub-mark-count">{n(m.count)}</span>
      </>
    );
  };

  const focusCounts = focusStat?.counts;
  const center =
    stage.kind === "doc" ? (
      <>
        <span className="brief-hub-center-name">{docName(stage.doc)}</span>
        {focusCounts && focusCounts.total > 0 && (
          <>
            <span className="brief-hub-center-bar">
              <ResultBar counts={focusCounts} />
            </span>
            <span className="brief-hub-center-meta">{th("centerPairs", { count: focusCounts.total })}</span>
          </>
        )}
      </>
    ) : undefined;
  // The picture's title: what it shows as it re-forms with the steps, in the
  // findings' words. Never how to read it.
  const stageTitle = !hasPairs
    ? null
    : stage.kind === "overview"
      ? th("title.overview", { total: c.total })
      : stage.kind === "doc"
        ? th("title.doc", { doc: docName(stage.doc) })
        : stage.side
          ? th(stage.side === "reinforce" ? "title.reinforce" : "title.apart")
          : th("title.map");
  // A picked row's way on: the ring when there is one, else the target's panel.
  const openTarget = onExplore ?? onOpenCommitment;
  const openLabel = () => th(onExplore ? "exploreTarget" : "openTarget");
  const hoverTarget = (side: HubTone) => (id: string | null) => pointAt(side)(id ? `target:${side}:${id}` : null);
  const hoveredTarget = (side: HubTone) =>
    preview?.side === side && preview.focus.kind === "target" ? preview.focus.id : null;
  const themeHover = (tone: HubTone) => (name: string | null) => {
    const index = name === null ? -1 : themeRows(tone).findIndex((r) => r.storyline.name === name);
    pointAt(tone)(index >= 0 ? `theme:${tone}:${index}` : null);
  };
  const hoveredTheme = (tone: HubTone) =>
    preview?.side === tone && preview.focus.kind === "theme"
      ? (themeRows(tone)[preview.focus.index]?.storyline.name ?? null)
      : null;

  return (
    <div className="brief-hub" data-testid="brief-hub" ref={root}>
      <div className="brief-hub-stage">
        {stageTitle && (
          // The picture is drawn for the eye only (aria-hidden), and so is its title.
          <p className="brief-hub-title" aria-hidden="true">
            {stageTitle}
          </p>
        )}
        <HubCanvas
          data={data}
          stage={stage}
          labelFor={labelFor}
          tipFor={tipFor}
          clickable={clickable}
          onSelect={onSelect}
          highlight={hovered && !hovered.includes(":") ? hovered : null}
          outlined={outlined}
          onHover={setHovered}
          center={center}
          markLabel={markLabel}
          selected={lead === "map" && !preview ? chosenPair : null}
          chosen={lead === "map" && !preview ? chosenDocs : undefined}
        />
      </div>
      <div className="brief-hub-steps">
        {steps.includes("overview") && (
          <section className="brief-hub-step" data-step="overview" data-tour="brief-overall">
            <h2 className="brief-hub-headline" tabIndex={-1}>
              {overall}
            </h2>
            {hasPairs && (
              <ul className="brief-dots-legend brief-hub-legend">
                {DOT_ORDER.filter((tone) => c[tone] > 0).map((tone) => {
                  const label = (
                    <>
                      <span className="brief-dots-key" style={{ background: DOT_COLORS[tone] }} aria-hidden="true" />
                      <span className="brief-dots-pct">{pct(share(c[tone]))}</span>{" "}
                      <span className="brief-dots-tone">{tb(`tone.${tone}`)}</span>
                    </>
                  );
                  return (
                    <li key={tone}>
                      {tone === "reinforce" || tone === "apart" ? (
                        <button type="button" className="brief-dots-link" onClick={() => showTone(tone)}>
                          {label}
                          <span className="brief-dots-arrow" aria-hidden="true">
                            ↓
                          </span>
                        </button>
                      ) : (
                        label
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {hasPairs && (
          <>
            {steps.includes("map") && (
              <section className="brief-hub-step" data-step="map" data-tour="brief-map">
                <h2 className="brief-hub-headline" tabIndex={-1}>
                  {mapLead}
                </h2>
                {data.leading.apart && !onlyPair && !leadsBoth && (
                  <p className="brief-hub-second" data-testid="hub-map-apart">
                    {leadLine("apart")}
                  </p>
                )}
                {/* Any two documents side by side; with only two, the
                    headline already describes them. */}
                {onCompare && onOpenDocPair && !onlyPair && (
                  <CompareLine data={data} compare={compare} onCompare={onCompare} onOpen={openBlock} />
                )}
              </section>
            )}

            {steps.includes("reinforce") && (
              <section className="brief-hub-step brief-hub-side" data-step="reinforce">
                <h2 className="brief-hub-kicker" tabIndex={-1}>
                  {th("kickerReinforce")}
                </h2>
                {data.strongConcentration.total === 0 && <p className="brief-hub-none">{tb("aligned.headlineEmpty")}</p>}
                {keeps("aligned") && hasStrong && (
                  <>
                    {/* As the other side: where few targets carry half of the
                        strong alignments, the list opens on that figure, while
                        it (and the map) can show every target it counts. */}
                    <h3 className="brief-hub-sub">
                      {namesConcentration(strong)
                        ? tb("aligned.headlineConcentrated", {
                            pct: pct(strong.share),
                            total: strong.total,
                            top: strong.top.length,
                            targets: data.scope.commitments.length,
                          })
                        : ts("aligned")}
                    </h3>
                    <StrongestList
                      data={data}
                      limit={strongLimit}
                      testId="hub-strong-row"
                      tour="brief-aligned"
                      onOpen={openTarget}
                      selected={pickedOn("reinforce")}
                      onSelect={pick("reinforce")}
                      openLabel={openLabel}
                      onHover={hoverTarget("reinforce")}
                      hovered={hoveredTarget("reinforce")}
                    />
                  </>
                )}
                {keeps("together") && (
                  <ThemeList
                    data={data}
                    tone="reinforce"
                    hovered={hoveredTheme("reinforce")}
                    onHover={themeHover("reinforce")}
                    onSelect={(name) => onOpenTheme?.("reinforcement", name)}
                    tour="brief-themes"
                  />
                )}
              </section>
            )}

            {steps.includes("apart") && (
              <section className="brief-hub-step brief-hub-side" data-step="apart">
                <h2 className="brief-hub-kicker" tabIndex={-1}>
                  {th("kickerApart")}
                </h2>
                {concentration.total === 0 && <p className="brief-hub-none">{tb("commitments.headlineEmpty")}</p>}
                {keeps("commitments") && hasApart && (
                  <>
                    {/* Where few targets carry most of the potential
                        misalignments, the list opens on that figure: it is
                        why these targets come first. Only while the list (and
                        the map) can show every target it counts. */}
                    <h3 className="brief-hub-sub" data-testid="hub-apart-title">
                      {namesConcentration(concentration)
                        ? tb("commitments.headlineConcentrated", {
                            pct: pct(concentration.share),
                            total: concentration.total,
                            top: concentration.top.length,
                            targets: data.scope.commitments.length,
                          })
                        : ts("commitments")}
                    </h3>
                    <ReviewList
                      data={data}
                      limit={reviewLimit}
                      testId="hub-apart-row"
                      tour="brief-commitments"
                      onOpen={openTarget}
                      selected={pickedOn("apart")}
                      onSelect={pick("apart")}
                      openLabel={openLabel}
                      onHover={hoverTarget("apart")}
                      hovered={hoveredTarget("apart")}
                    />
                  </>
                )}
                {keeps("apart") && (
                  <ThemeList
                    data={data}
                    tone="apart"
                    hovered={hoveredTheme("apart")}
                    onHover={themeHover("apart")}
                    onSelect={(name) => onOpenTheme?.("friction", name)}
                  />
                )}
                {keeps("apart") && data.mix.length > 0 && (
                  <>
                    <h3 className="brief-hub-sub brief-hub-sub-inline">{th("kinds")}</h3>
                    <ul className="brief-hub-kinds">
                      {data.mix.map((m) => (
                        <li
                          key={m.mechanism}
                          className="brief-hub-kind"
                          tabIndex={0}
                          data-hovered={hovered === `kind:${m.mechanism}` ? "true" : undefined}
                          onPointerEnter={() => pointAt("apart")(`kind:${m.mechanism}`)}
                          onPointerLeave={() => pointAt("apart")(null)}
                          onFocus={() => pointAt("apart")(`kind:${m.mechanism}`)}
                          onBlur={() => pointAt("apart")(null)}
                        >
                          <span className="brief-hub-kind-main">
                            <span className="brief-hub-kind-name">{tm(m.mechanism)}</span>
                            <span className="brief-hub-kind-desc">{td(m.mechanism)}</span>
                          </span>
                          <span className="brief-hub-kind-bar brief-screen-apart" aria-hidden="true">
                            <span style={{ width: `${((m.count / mixTotal) * 100).toFixed(1)}%` }} />
                          </span>
                          <span className="brief-hub-kind-value">{pct(m.count / mixTotal)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}

            {steps.includes("documents") && (
              <section className="brief-hub-step" data-step="documents">
                <h2 className="brief-hub-kicker" tabIndex={-1}>
                  {ts("documents")}
                </h2>
                {takeaway && (
                  <p className="brief-hub-focus" data-testid="hub-focus">
                    {takeaway}
                  </p>
                )}
                <DocList
                  data={data}
                  open={openDoc}
                  onToggle={toggleDoc}
                  onOpenDocPair={onOpenDocPair}
                  onHoverPartner={pointAt("documents")}
                  tour="brief-documents"
                />
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
