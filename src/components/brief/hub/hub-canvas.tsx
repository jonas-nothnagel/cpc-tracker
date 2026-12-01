"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { BriefData } from "@/lib/brief/data";
import {
  cardPlace,
  HUB_INK,
  hubParticles,
  layoutHub,
  pairGuides,
  stripCounts,
  type HubAxis,
  type HubGroup,
  type HubLayout,
  type HubMark,
  type HubSegment,
  type HubStage,
} from "@/lib/brief/hub";

/** How long the dots take to re-form between steps, in milliseconds. */
const MOVE_MS = 950;
/** How long a change of emphasis takes when no dot moves. */
const FADE_MS = 260;
/** Opacity of the groups the reader is not pointing at. */
const DIM = 0.22;
/** The map's squares of documents, under their pairs. */
const PAPER = "#f0f0ee";

export function stageKey(stage: HubStage): string {
  if (stage.kind === "doc") return `doc:${stage.doc}`;
  if (stage.kind === "map") {
    const f = stage.focus;
    const focus = !f
      ? ""
      : f.kind === "theme"
        ? `:theme:${f.index}`
        : f.kind === "mechanism"
          ? `:kind:${f.mechanism}`
          : f.kind === "doc"
            ? `:doc:${f.doc}`
            : f.kind === "pair"
              ? `:pair:${f.a}~${f.b}`
              : f.kind === "target"
              ? `:target:${f.id}`
              : ":top";
    if (stage.side) return `map:${stage.side}${focus}`;
    return `map${stage.tone ? `:tone:${stage.tone}` : ""}${focus}`;
  }
  return stage.kind;
}

/** A map cell on the device's pixel grid: both its edges snapped, so
 *  neighbours share an edge and keep one device pixel between them (when a
 *  cell has three or more), whatever fraction of a pixel a cell is. */
export function cellRect(cx: number, cy: number, pitch: number, dpr: number): { x: number; y: number; w: number; h: number } {
  const half = pitch / 2;
  // A shared edge is computed from both of its cells; the bias keeps the two
  // (equal but for floating point) on the same side of a half pixel.
  const snap = (v: number) => Math.round(v * dpr + 1e-6);
  const x0 = snap(cx - half);
  const x1 = snap(cx + half);
  const y0 = snap(cy - half);
  const y1 = snap(cy + half);
  const gap = Math.round(pitch * dpr) >= 3 ? 1 : 0;
  return {
    x: x0 / dpr,
    y: y0 / dpr,
    w: Math.max(1, x1 - x0 - gap) / dpr,
    h: Math.max(1, y1 - y0 - gap) / dpr,
  };
}

function rgbOf(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)) as [number, number, number];
}

/** An ink as far forward as `alpha`, mixed toward the paper instead of made
 *  transparent, so a pale square stays as sharp as a full one. */
export function mixInk(ink: string, paper: string, alpha: number): string {
  const a = rgbOf(ink);
  const b = rgbOf(paper);
  const mix = a.map((v, k) => Math.round(v * alpha + b[k] * (1 - alpha)));
  return `rgb(${mix.join(",")})`;
}

/** What is under the pointer: a group (a rating, a block of the map, a
 *  document around the centre), a document's name on the map's edge, or a
 *  target the map names. A single pair is read as its block. */
export type HubTarget =
  | { kind: "group"; group: HubGroup }
  | { kind: "axis"; axis: HubAxis }
  | { kind: "mark"; mark: HubMark };

interface DotState {
  x: Float32Array;
  y: Float32Array;
  r: Float32Array;
  a: Float32Array;
}

function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Before the first build the dots wait just above the field, so they flow
 *  down into it from the landing's moving text. */
function waiting(n: number, w: number, h: number): DotState {
  const rand = seeded(n * 7919 + 17);
  const state = { x: new Float32Array(n), y: new Float32Array(n), r: new Float32Array(n), a: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    state.x[i] = rand() * w;
    state.y[i] = -rand() * h * 0.35;
    state.r[i] = 1;
  }
  return state;
}

function inside(x: number, y: number, b: { x0: number; y0: number; x1: number; y1: number }, pad = 0) {
  return x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad;
}

/** The box of a document's name on the map: a row's right-aligned at its
 *  x and centred on its y, a column's centred on its x below its y. */
function axisBox(a: HubAxis) {
  return a.edge === "row"
    ? { x0: a.labelX - a.labelWidth, x1: a.labelX + 8, y0: a.labelY - a.labelHeight / 2, y1: a.labelY + a.labelHeight / 2 }
    : { x0: a.labelX - a.labelWidth / 2, x1: a.labelX + a.labelWidth / 2, y0: a.labelY - 2, y1: a.labelY + a.labelHeight };
}

/** A document's colour bar on the map's edge, with a little room to point at. */
function barBox(a: HubAxis) {
  return {
    x0: Math.min(a.bar.x0, a.bar.x1) - 3,
    x1: Math.max(a.bar.x0, a.bar.x1) + 3,
    y0: Math.min(a.bar.y0, a.bar.y1) - 3,
    y1: Math.max(a.bar.y0, a.bar.y1) + 3,
  };
}

/** The room a named target's label may take, when its drawn box is unknown. */
function markBox(m: HubMark) {
  const half = m.labelHeight / 2;
  return m.align === "left"
    ? { x0: m.labelX - 4, x1: m.labelX + m.labelWidth, y0: m.labelY - half, y1: m.labelY + half }
    : { x0: m.labelX - m.labelWidth, x1: m.labelX + 4, y0: m.labelY - half, y1: m.labelY + half };
}

/** The group each shown dot belongs to in a layout (-1 when none). */
function membership(layout: HubLayout): Int16Array {
  const group = new Int16Array(layout.x.length).fill(-1);
  for (let i = 0; i < layout.x.length; i++) {
    if (!layout.visible[i]) continue;
    group[i] = layout.groups.findIndex((gg) => inside(layout.x[i], layout.y[i], gg, 1));
  }
  return group;
}

function draw(
  canvas: HTMLCanvasElement,
  state: DotState,
  layout: HubLayout,
  w: number,
  h: number,
  progress: number,
  member: Int16Array,
  bright: number,
  extras: { colors: Map<string, string>; outlined: string[]; axisFocus: string | null; markFocus: string | null },
  guides: HubSegment[] = [],
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  // The map sits on the screen's own pixel grid (a 125% screen as sharp as
  // a Retina one); dots elsewhere are drawn at least at twice the size.
  const screen = window.devicePixelRatio || 1;
  const dpr = layout.pitch > 0 ? Math.max(1, screen) : Math.max(2, screen);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const settledIn = Math.min(1, progress * 1.4);
  // A document in focus: a curved spoke from its name to each cluster.
  if (layout.center && progress > 0) {
    const { x: cx, y: cy, half } = layout.center;
    ctx.globalAlpha = settledIn;
    ctx.strokeStyle = "#b9bfc7";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    layout.groups.forEach((g, k) => {
      if (bright >= 0 && k !== bright) return;
      const left = g.side === "left";
      const x0 = left ? cx - half + 10 : cx + half - 10;
      const x1 = left ? g.x1 + 4 : g.x0 - 4;
      const y1 = (g.y0 + g.y1) / 2;
      const bend = (x1 - x0) * 0.55;
      ctx.moveTo(x0, cy);
      ctx.bezierCurveTo(x0 + bend, cy, x1 - bend, y1, x1, y1);
    });
    ctx.stroke();
  }
  const map = layout.pitch > 0;
  // The map: a pale square for every pair of documents, under its pairs.
  if (map && progress > 0) {
    ctx.globalAlpha = settledIn;
    ctx.fillStyle = PAPER;
    const snap = (v: number) => Math.round(v * dpr + 1e-6) / dpr;
    for (const g of layout.groups) {
      const x = snap(g.x0);
      const y = snap(g.y0);
      ctx.fillRect(x, y, snap(g.x1) - x, snap(g.y1) - y);
    }
  }
  // The map's documents: each one's colour bar along its edge (a row's at
  // the left, a column's under the map), with a thin line from a name that
  // moved away from it; and a lead from each named target to its row or column.
  if (layout.axis.length > 0 && progress > 0) {
    for (const a of layout.axis) {
      const dim = extras.axisFocus !== null && extras.axisFocus !== a.key;
      ctx.globalAlpha = settledIn * (dim ? 0.3 : 1);
      ctx.strokeStyle = extras.colors.get(a.key) ?? "#94a3b8";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(a.bar.x0, a.bar.y0);
      ctx.lineTo(a.bar.x1, a.bar.y1);
      ctx.stroke();
      if (a.lead) {
        ctx.strokeStyle = "#c3c8cf";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.lead.x0, a.lead.y0);
        ctx.lineTo(a.lead.x1, a.lead.y1);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = "#b9bfc7";
    ctx.lineWidth = 1;
    for (const m of layout.marks) {
      const dim = extras.markFocus !== null && extras.markFocus !== m.id;
      ctx.globalAlpha = settledIn * (dim ? 0.35 : 1);
      ctx.beginPath();
      ctx.moveTo(m.align === "left" ? m.labelX - 3 : m.labelX + 3, m.labelY);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    }
  }
  // One path per ink and step of emphasis keeps 13,000+ dots cheap. On the
  // map each pair is a square on the pixel grid in an opaque, lighter ink;
  // a pair leaving the map fades out as a dot.
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < state.x.length; i++) {
    let a = state.a[i];
    if (bright >= 0 && member[i] !== bright) a *= DIM;
    if (a < 0.03) continue;
    const square = map && layout.visible[i] === 1;
    const key = square ? `s:${layout.ink[i]}:${Math.round(a * 20)}` : `d:${layout.ink[i]}:${Math.round(a * 10)}`;
    const list = buckets.get(key);
    if (list) list.push(i);
    else buckets.set(key, [i]);
  }
  for (const [key, ids] of buckets) {
    const [kind, inkKey, step] = key.split(":");
    const ink = HUB_INK[Number(inkKey)] ?? HUB_INK[1];
    ctx.beginPath();
    if (kind === "s") {
      ctx.globalAlpha = 1;
      ctx.fillStyle = mixInk(ink, PAPER, Number(step) / 20);
      for (const i of ids) {
        const c = cellRect(state.x[i], state.y[i], 2 * state.r[i], dpr);
        ctx.rect(c.x, c.y, c.w, c.h);
      }
    } else {
      ctx.fillStyle = ink;
      ctx.globalAlpha = Number(step) / 10;
      for (const i of ids) {
        const r = layout.small[i] ? state.r[i] * 0.45 : state.r[i];
        if (r >= 1.1) {
          ctx.moveTo(state.x[i] + r, state.y[i]);
          ctx.arc(state.x[i], state.y[i], r, 0, Math.PI * 2);
        } else {
          ctx.rect(state.x[i] - r, state.y[i] - r, 2 * r, 2 * r);
        }
      }
    }
    ctx.fill();
  }
  // A pointed block traced to its two documents along the white gaps.
  if (guides.length > 0 && progress >= 1) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#232e3d";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const g of guides) {
      ctx.moveTo(g.x0, g.y0);
      ctx.lineTo(g.x1, g.y1);
    }
    ctx.stroke();
  }
  // Blocks a finding names, outlined.
  if (extras.outlined.length > 0 && progress >= 1) {
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = "#232e3d";
    ctx.lineWidth = 1.25;
    for (const g of layout.groups) {
      if (!extras.outlined.includes(g.key)) continue;
      ctx.strokeRect(g.x0 - 2.5, g.y0 - 2.5, g.x1 - g.x0 + 5, g.y1 - g.y0 + 5);
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * The overview's field: one dot per target pair, re-forming for each step.
 * Dots that belong to the new step fly to their place (or only change how
 * far forward they are); the others fade where they are. Labels sit beside
 * the groups, on the map's edges and at the targets a side names;
 * pointing at a group, a document or a named target names it (a pair's
 * square is read as its block), selecting it opens it, and the name at the
 * centre opens what is in focus.
 */
export function HubCanvas({
  data,
  stage,
  labelFor,
  tipFor,
  clickable,
  onSelect,
  onCenter,
  highlight = null,
  outlined = [],
  onHover,
  center,
  markLabel,
  selected = null,
  chosen = [],
}: {
  data: BriefData;
  stage: HubStage;
  labelFor: (group: HubGroup) => ReactNode;
  tipFor?: (target: HubTarget) => ReactNode;
  clickable?: (target: HubTarget) => boolean;
  onSelect?: (target: HubTarget) => void;
  /** Selecting the name at the centre. */
  onCenter?: () => void;
  /** Key of the group to bring forward. */
  highlight?: string | null;
  /** Keys of groups to outline (blocks a finding names). */
  outlined?: string[];
  /** A group's key, `axis:<document>` or `target:<side>:<id>` under the
   *  pointer (null when none). */
  onHover?: (key: string | null) => void;
  /** Shown at the centre of a document in focus. */
  center?: ReactNode;
  /** A named target's label on the map. */
  markLabel?: (mark: HubMark) => ReactNode;
  /** Key of a block the reader chose: traced to its documents like a
   *  pointed one, while nothing else is pointed at. */
  selected?: string | null;
  /** Documents the reader chose, their names marked on the map's edges. */
  chosen?: readonly string[];
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  // Drawn names that are ways in: named targets, documents around the centre.
  const markRefs = useRef(new Map<string, HTMLDivElement>());
  const partnerRefs = useRef(new Map<string, HTMLDivElement>());
  const state = useRef<DotState | null>(null);
  const seen = useRef(false);
  const settled = useRef(false);
  const brightRef = useRef(-1);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // The tip belongs to the arrangement it was pointed at in: when the dots
  // re-form under a still pointer, an old name must not be read against new
  // groups. Within the map, or one side of it, only the emphasis changes,
  // so a name stays.
  const key = stageKey(stage);
  const side = stage.kind === "map" ? (stage.side ?? null) : null;
  const placeKey = stage.kind === "map" ? `map${side ? `:${side}` : ""}` : key;
  const [pointed, setTip] = useState<{ target: HubTarget; x: number; y: number; stage: string } | null>(null);
  const [overCenter, setOverCenter] = useState(false);
  const tip = pointed && pointed.stage === placeKey ? pointed : null;
  const particles = useMemo(() => hubParticles(data), [data]);
  const layout = useMemo(
    () => layoutHub(stage, particles, data, size.w, size.h),
    [stage, particles, data, size.w, size.h],
  );
  const member = useMemo(() => membership(layout), [layout]);
  const colors = useMemo(() => new Map(data.scope.docs.map((d) => [d.id, d.color])), [data]);
  const axisFocus = stage.kind === "map" && stage.focus?.kind === "doc" ? stage.focus.doc : null;
  const markFocus = stage.kind === "map" && stage.focus?.kind === "target" ? stage.focus.id : null;
  // The target in focus: its count in each block its row and column cross.
  const counts = useMemo(
    () => (markFocus ? stripCounts(layout, particles, markFocus) : []),
    [markFocus, layout, particles],
  );
  const outlineKey = outlined.join("|");
  const extras = useMemo(
    () => ({ colors, outlined: outlineKey ? outlineKey.split("|") : [], axisFocus, markFocus }),
    [colors, outlineKey, axisFocus, markFocus],
  );
  // The pointer's group wins over a list row's.
  const tipKey = tip?.target.kind === "group" ? tip.target.group.key : undefined;
  const tipGroup = tipKey === undefined ? -1 : layout.groups.findIndex((g) => g.key === tipKey);
  const listed = highlight === null ? -1 : layout.groups.findIndex((g) => g.key === highlight);
  const bright = tipGroup >= 0 ? tipGroup : listed;
  // The pointed block (else the chosen one), traced to its two documents;
  // its row's and its column's names are marked.
  const selectedGroup = selected === null ? null : (layout.groups.find((g) => g.key === selected) ?? null);
  const pointedGroup = tipGroup >= 0 ? layout.groups[tipGroup] : tip ? null : selectedGroup;
  const guides = useMemo(() => (pointedGroup ? pairGuides(layout, pointedGroup) : []), [layout, pointedGroup]);
  const guidesRef = useRef<HubSegment[]>([]);
  // A block of the map is named in a card set by the block, not the
  // pointer, so it stays while the pointer moves within the block. The card
  // is measured before it shows, once per block.
  const tipRef = useRef<HTMLDivElement>(null);
  const anchor = layout.pitch > 0 && tip?.target.kind === "group" ? tip.target.group : null;
  const anchorKey = anchor ? `${placeKey}:${anchor.key}` : null;
  const [measured, setMeasured] = useState<{ key: string; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el || !anchorKey) return;
    const next = { key: anchorKey, w: el.offsetWidth, h: el.offsetHeight };
    setMeasured((prev) => (prev && prev.key === next.key && prev.w === next.w && prev.h === next.h ? prev : next));
  }, [anchorKey, size.w, size.h]);
  const card = anchor && measured?.key === anchorKey ? cardPlace(anchor, measured, size) : null;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () =>
      setSize((prev) =>
        prev.w === el.clientWidth && prev.h === el.clientHeight ? prev : { w: el.clientWidth, h: el.clientHeight },
      );
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.w === 0 || size.h === 0) return;
    const n = particles.length;
    if (!state.current || state.current.x.length !== n) state.current = waiting(n, size.w, size.h);
    const cur = state.current;
    const from = { x: cur.x.slice(), y: cur.y.slice(), r: cur.r.slice(), a: cur.a.slice() };
    // Where each dot goes: shown dots to their place and emphasis; hidden
    // ones fade where they are.
    const to = { x: new Float32Array(n), y: new Float32Array(n), r: new Float32Array(n), a: new Float32Array(n) };
    let moved = false;
    for (let i = 0; i < n; i++) {
      if (layout.visible[i]) {
        to.x[i] = layout.x[i];
        to.y[i] = layout.y[i];
        to.r[i] = layout.r[i];
        to.a[i] = layout.alpha[i];
        if (Math.abs(to.x[i] - from.x[i]) > 0.5 || Math.abs(to.y[i] - from.y[i]) > 0.5) moved = true;
      } else {
        to.x[i] = from.x[i];
        to.y[i] = from.y[i];
        to.r[i] = from.r[i];
        to.a[i] = 0;
      }
    }
    const duration = moved ? MOVE_MS : FADE_MS;
    const showLabels = (p: number) => {
      if (labelsRef.current) labelsRef.current.style.opacity = String(Math.max(0, Math.min(1, (p - 0.55) / 0.45)));
    };
    const settle = (p: number) => {
      const e = 1 - Math.pow(1 - p, 3);
      for (let i = 0; i < n; i++) {
        cur.x[i] = from.x[i] + (to.x[i] - from.x[i]) * e;
        cur.y[i] = from.y[i] + (to.y[i] - from.y[i]) * e;
        cur.r[i] = from.r[i] + (to.r[i] - from.r[i]) * e;
        cur.a[i] = from.a[i] + (to.a[i] - from.a[i]) * e;
      }
      draw(
        canvas,
        cur,
        layout,
        size.w,
        size.h,
        moved ? e : 1,
        member,
        p < 1 ? -1 : brightRef.current,
        extras,
        p < 1 ? [] : guidesRef.current,
      );
      // Names wait for moving dots; where none moves they show at once, also
      // after a move cut short while they were still waiting.
      showLabels(moved ? p : 1);
      settled.current = p >= 1;
    };
    settled.current = false;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof requestAnimationFrame === "undefined") {
      seen.current = true;
      settle(1);
      showLabels(1);
      return;
    }
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const p = Math.min(1, (now - start) / duration);
      settle(p);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    // The first build waits until the field is in view.
    if (!seen.current && typeof IntersectionObserver !== "undefined") {
      showLabels(0);
      const io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io.disconnect();
          seen.current = true;
          frame = requestAnimationFrame(tick);
        },
        { threshold: 0.3 },
      );
      io.observe(canvas);
      return () => {
        io.disconnect();
        cancelAnimationFrame(frame);
      };
    }
    seen.current = true;
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [layout, size, particles, member, extras]);

  // Bringing a group forward redraws a settled field; it never restarts a move.
  useEffect(() => {
    brightRef.current = bright;
    guidesRef.current = guides;
    const canvas = canvasRef.current;
    if (!canvas || !settled.current || !state.current || size.w === 0) return;
    draw(canvas, state.current, layout, size.w, size.h, 1, member, bright, extras, guides);
  }, [bright, guides, layout, member, size, extras]);

  const inCenter = (x: number, y: number) => {
    if (layout.center === null || center === undefined) return false;
    // The name's own box as laid out: a long target takes several lines.
    const box = centerRef.current?.getBoundingClientRect();
    const wrap = wrapRef.current?.getBoundingClientRect();
    if (box && wrap && box.bottom > box.top) {
      const left = box.left - wrap.left;
      const top = box.top - wrap.top;
      return x >= left && x <= left + (box.right - box.left) && y >= top && y <= top + (box.bottom - box.top);
    }
    return (
      Math.abs(x - layout.center.x) <= layout.center.half && Math.abs(y - layout.center.y) <= layout.center.half * 0.75
    );
  };

  /** An element's drawn box within the field, when it has one. */
  const drawn = (el: HTMLElement | undefined) => {
    const box = el?.getBoundingClientRect();
    const wrap = wrapRef.current?.getBoundingClientRect();
    if (!box || !wrap || box.bottom <= box.top || box.right <= box.left) return null;
    return { x0: box.left - wrap.left, x1: box.right - wrap.left, y0: box.top - wrap.top, y1: box.bottom - wrap.top };
  };

  const targetAt = (x: number, y: number): HubTarget | null => {
    const mark = layout.marks.find((m) => inside(x, y, drawn(markRefs.current.get(m.id)) ?? markBox(m)));
    if (mark) return { kind: "mark", mark };
    const axis = layout.axis.find((a) => inside(x, y, barBox(a)) || inside(x, y, axisBox(a)));
    if (axis) return { kind: "axis", axis };
    if (stage.kind === "doc") {
      // Around a document, another document is its name and figures as well
      // as its dots.
      const group = layout.groups.find((g) => {
        const label = drawn(partnerRefs.current.get(g.key));
        if (label && inside(x, y, label, 2)) return true;
        return inside(x, y, { x0: g.x0, x1: g.x1, y0: g.y0 - layout.focusLabel, y1: g.y1 }, 6);
      });
      return group ? { kind: "group", group } : null;
    }
    const group = layout.groups.find((g) => inside(x, y, g, layout.axis.length > 0 ? 0 : 6));
    return group ? { kind: "group", group } : null;
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    const centre = inCenter(x, y);
    if (centre !== overCenter) setOverCenter(centre);
    const hit = centre ? null : targetAt(x, y);
    setTip(hit && tipFor ? { target: hit, x: Math.min(Math.max(x, 140), size.w - 140), y, stage: placeKey } : null);
    onHover?.(
      !hit
        ? null
        : hit.kind === "axis"
          ? `axis:${hit.axis.key}`
          : hit.kind === "mark"
            ? `target:${side ?? ""}:${hit.mark.id}`
            : hit.kind === "group"
              ? hit.group.key
              : null,
    );
  };
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    if (inCenter(x, y)) {
      onCenter?.();
      return;
    }
    const hit = targetAt(x, y);
    if (hit && (clickable?.(hit) ?? true)) onSelect?.(hit);
  };
  const focus = stage.kind === "doc";
  const pointable = tip && onSelect && (clickable?.(tip.target) ?? true);
  const docName = (id: string) => data.scope.docs.find((d) => d.id === id)?.name ?? id;

  return (
    <div
      ref={wrapRef}
      className="brief-hub-canvas"
      data-hub-stage={key}
      data-clickable={pointable ? "true" : undefined}
      data-center={overCenter && onCenter ? "true" : undefined}
      onPointerMove={onMove}
      onPointerLeave={() => {
        setTip(null);
        setOverCenter(false);
        onHover?.(null);
      }}
      onClick={onClick}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
      <div ref={labelsRef} className="brief-hub-labels" aria-hidden="true">
        {layout.axis.map((a) => {
          // A row is named in full; a column by its short name over a line of context.
          const doc = data.scope.docs.find((d) => d.id === a.key);
          const [name, context] = doc?.mapLabel ?? [doc?.code ?? a.key, ""];
          const on =
            tip?.target.kind === "axis"
              ? tip.target.axis.key === a.key
              : pointedGroup?.row !== undefined
                ? (a.edge === "row" ? pointedGroup.row : pointedGroup.column) === a.key
                : chosen.includes(a.key);
          return (
            <div
              key={`${a.edge}:${a.key}`}
              className="brief-hub-axis"
              data-axis={a.key}
              data-edge={a.edge}
              data-on={on ? "true" : undefined}
              data-dim={axisFocus !== null && axisFocus !== a.key ? "true" : undefined}
              data-compact={size.w < 480 ? "true" : undefined}
              // A row's name keeps to the whole lines the map gave it.
              data-lines={a.edge === "row" ? Math.max(1, Math.floor(a.labelHeight / 16 + 0.01)) : undefined}
              style={{
                left: a.labelX,
                top: a.labelY,
                width: a.labelWidth,
                maxHeight: a.edge === "row" ? a.labelHeight : undefined,
              }}
            >
              {a.edge === "row" ? (
                <span className="brief-hub-axis-name">{docName(a.key)}</span>
              ) : (
                <>
                  <span className="brief-hub-axis-name">{name}</span>
                  {context && <span className="brief-hub-axis-context">{context}</span>}
                </>
              )}
            </div>
          );
        })}
        {markLabel &&
          layout.marks.map((m) => (
            <div
              key={m.id}
              ref={(el) => {
                if (el) markRefs.current.set(m.id, el);
                else markRefs.current.delete(m.id);
              }}
              className="brief-hub-mark"
              data-mark={m.id}
              data-side={side ?? undefined}
              data-align={m.align}
              data-lines={m.lines}
              data-dim={markFocus !== null && markFocus !== m.id ? "true" : undefined}
              data-on={markFocus === m.id ? "true" : undefined}
              style={{ left: m.labelX, top: m.labelY, maxWidth: m.labelWidth }}
            >
              {markLabel(m)}
            </div>
          ))}
        {counts.map((c) => (
          <div
            // A new target in focus writes its counts anew.
            key={`${markFocus}:${c.key}`}
            className="brief-hub-count"
            data-count={c.key}
            data-align={c.align}
            style={{ left: c.x, top: c.y }}
          >
            {c.count}
          </div>
        ))}
        {layout.groups.map((g, k) => {
          if (g.labelAt === "none") return null;
          const dim = bright >= 0 && k !== bright ? "true" : undefined;
          if (focus && layout.center) {
            const left = g.side === "left";
            return (
              <div
                key={g.key}
                ref={(el) => {
                  if (el) partnerRefs.current.set(g.key, el);
                  else partnerRefs.current.delete(g.key);
                }}
                className="brief-hub-label brief-hub-label-partner"
                data-side={left ? "left" : "right"}
                data-dim={dim}
                data-compact={layout.focusLabel < 50 ? "true" : layout.focusLabel < 72 ? "two" : undefined}
                style={{
                  left: left ? g.x1 : g.x0,
                  top: g.y0 - 6,
                  // A name keeps to its own side of the field.
                  maxWidth: Math.max(64, left ? g.x1 - 4 : size.w - g.x0 - 4),
                }}
              >
                {labelFor(g)}
              </div>
            );
          }
          // A column's name may use the column and the gap to the next one.
          const next = layout.groups[k + 1]?.x0 ?? size.w;
          return (
            <div
              key={g.key}
              className="brief-hub-label"
              data-dim={dim}
              style={{ left: g.x0, top: g.y0 - 8, maxWidth: Math.max(40, Math.min(260, next - g.x0 - 10)) }}
            >
              {labelFor(g)}
            </div>
          );
        })}
        {focus && layout.center && center && (
          <div
            ref={centerRef}
            className="brief-hub-center"
            data-clickable={onCenter ? "true" : undefined}
            style={{ left: layout.center.x, top: layout.center.y, width: layout.center.half * 2 - 8 }}
          >
            {center}
          </div>
        )}
      </div>
      {tip && tipFor && (
        <div
          ref={tipRef}
          className="brief-tip brief-hub-tip"
          data-place={anchor ? (card?.place ?? "measuring") : undefined}
          style={
            !anchor
              ? { left: tip.x, top: Math.max(4, tip.y - 64) }
              : card
                ? { left: card.left, top: card.top }
                : { left: 0, top: 0, visibility: "hidden" }
          }
          role="presentation"
        >
          {tipFor(tip.target)}
        </div>
      )}
    </div>
  );
}
