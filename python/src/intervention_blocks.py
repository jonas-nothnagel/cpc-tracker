"""Two more evidence blocks for policy intervention options, no model call.

Piece 2 of the plan of 2 December 2026 (docs/superpowers/plans, handover,
"Piece 2"): one recommendation per country that rests on the spending table,
one that rests on the human rights themes no target engages. Both blocks are
computed from the files the brief reads, for the brief's default documents,
so their figures are the page's own:

THEMATIC AREA SPENDING. The brief's "Targets and reviewed spending by
    thematic area" (spendingAreas in src/lib/brief/spending.ts) in the
    Biodiversity lens: each area's share of the targets placed in an area,
    beside its share of the reviewed spending. The block names the one area
    with the widest positive difference among areas with at least
    AREA_FEW_TARGETS targets (src/lib/brief/area-shares.ts). A vitest test
    (src/lib/brief/interventions/basis.real.test.ts) holds the stored figures
    equal to the page's.
HUMAN RIGHTS THEMES. The targets that engage each of the nine themes (the
    breadth tag, isRelevant: a score of RELEVANCE_THRESHOLD or more), shown
    only where at least one theme has none. Where the country's review was read
    under the same themes (ber_areas_hr.json, piece 3), the block states how
    many budget lines engage a theme: the brief shows no human rights lens on
    the spending table (the project lead's decision, 2 December 2026), so the
    count is stated as a fact here instead.

The reviews count biodiversity-relevant budget lines only, so the block says
where the reviewed spending sits, never whether an area is funded; and a theme
no target engages is not a finding that the country neglects it.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

from .classify import RELEVANCE_THRESHOLD
from .config import DATA_DIR, OUTPUT_DIR, resolve_out_dir
from .intervention_evidence import ID_TYPES, NAMES_PER_LAYER, render_pack

# src/lib/brief/area-shares.ts: a share drawn from fewer targets says more
# about those targets than about the area.
AREA_FEW_TARGETS = 3
SPENDING_LENS = "globe"
COVERAGE_LENS = "hr"


def _load(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def default_docs(index: dict[str, Any]) -> list[str]:
    """The documents the brief shows by default, in its order."""
    hidden = set(index["defaultHidden"])
    return [d["id"] for d in index["documents"] if d["id"] not in hidden]


# ---------------------------------------------------------------------------
# The spending table, as the brief computes it
# ---------------------------------------------------------------------------


def _counted(line: dict[str, Any], year: str) -> float:
    """countedIn (src/lib/brief/ber-record.ts): every part of the budget together."""
    cells = (line.get("amounts") or {}).get(year) or {}
    total = 0.0
    for cell in cells.values():
        value = cell.get("counted") if isinstance(cell, dict) else None
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            total += value
    return total


def _area_lines(record: dict[str, Any]) -> list[dict[str, Any]]:
    """areaLines (src/lib/brief/ber-record.ts): the kinds of line that take an area."""
    lines = record.get("lines") or []
    kinds = {str(line.get("kind")) for line in lines}
    wanted = ("activity",) if "activity" in kinds else ("project",) if "project" in kinds else ("programme", "purpose")
    return [line for line in lines if str(line.get("kind")) in wanted]


def readings_of(readings_file: Any) -> dict[str, dict[str, Any]] | None:
    """A readings file's lines by code, as parseBerAreas reads them; None for
    a file that holds no list of lines (the brief then falls back to the
    classification, as for a missing file)."""
    lines = readings_file.get("lines") if isinstance(readings_file, dict) else None
    if not isinstance(lines, list):
        return None
    return {r["code"]: r for r in lines if isinstance(r, dict) and isinstance(r.get("code"), str)}


def line_area(
    code: str,
    readings: dict[str, dict[str, Any]] | None,
    calls: dict[str, dict[str, Any]],
    classified: dict[str, str],
) -> str | None:
    """A line's area as the brief reads it (parseBerAreas, fromRecord): a
    person's call first, then the reading of step 2; where the country has no
    readings file, the pipeline's primary classification of BER_{code}. A
    call on a line the file never read is not applied (parseBerAreas walks
    the file's lines only)."""
    if readings is None:
        return classified.get(f"BER_{code}")
    if code not in readings:
        return None
    call = calls.get(code) or {}
    if call.get("call") in ("accept", "change", "none"):
        area = call.get("area")
        return area if call["call"] != "none" and isinstance(area, str) else None
    area = (readings.get(code) or {}).get("area")
    return area if isinstance(area, str) and area else None


def spending_table(
    index: dict[str, Any],
    *,
    data_dir: Path | None = None,
    ber_out_dir: Path | None = None,
    out_dir: Path | None = None,
    docs: list[str] | None = None,
) -> dict[str, Any] | None:
    """Every area with targets or spending, with the lines read into it, in the
    order spendingAreas gives (most targets, then most spending, then name);
    None where the brief shows no spending section."""
    stem = index["country"]
    data = Path(data_dir or DATA_DIR)
    ber = _load(data / f"{stem}-ber.json")
    lens = index["lenses"].get(SPENDING_LENS)
    if not ber or not lens:
        return None
    names: dict[str, str] = lens["names"]
    ber_out = Path(ber_out_dir) if ber_out_dir else OUTPUT_DIR / stem
    out = Path(out_dir) if out_dir else resolve_out_dir(stem)
    classified = {
        str(c["targetId"]): str(c["categoryId"])
        for c in (_load(out / "classifications.json") if out else None) or []
        if c.get("taxonomyType") == SPENDING_LENS and c.get("isPrimary")
    }
    english = ((_load(data / f"{stem}-ber-names.json") or {}).get("names")) or {}

    lines: list[dict[str, Any]] = []
    record = ber.get("record")
    if isinstance(record, dict):
        complete = [str(y["year"]) for y in record.get("years") or [] if y.get("complete") is True]
        readings = readings_of(_load(ber_out / f"ber_areas_{SPENDING_LENS}.json"))
        calls = ((_load(data / f"{stem}-ber-areas.json") or {}).get(SPENDING_LENS)) or {}
        for raw in _area_lines(record):
            code = str(raw["code"])
            total = sum(_counted(raw, year) for year in complete)
            if not total > 0:
                continue
            lines.append({"code": code, "name": raw.get("name") or code, "total": total,
                          "area": line_area(code, readings, calls, classified)})
        years = [int(y) for y in complete]
    else:
        # Country X's illustrative file (fromLegacy): programmes over the period.
        period = ber.get("period") or {}
        public = (ber.get("scope") or {}).get("publicSpending") or {}
        try:
            span = [str(y) for y in range(int(period["start"]), int(period["end"]) + 1)]
        except (KeyError, TypeError, ValueError):
            return None
        if not span or any(not (isinstance(public.get(y), (int, float)) and public[y] > 0) for y in span):
            return None
        spent = {str(e.get("code")): e.get("values") or {} for e in ber.get("expenditure") or []}
        for programme in ber.get("programs") or []:
            code = str(programme.get("code"))
            values = spent.get(code, {})
            total = sum(values[y] for y in span if isinstance(values.get(y), (int, float)))
            if not total > 0:
                continue
            lines.append({"code": code, "name": programme.get("name") or code, "total": total,
                          "area": classified.get(f"BER_{code}")})
        years = [int(y) for y in span]
    if not lines:
        return None
    for line in lines:
        if line["area"] not in names:
            line["area"] = None  # linesIn: an area the lens does not list is kept apart
        line["name"] = (english.get(line["code"]) or {}).get("en") or line["name"]

    chosen = set(docs if docs is not None else default_docs(index))
    in_scope = [t for t, v in index["targets"].items() if v["doc"] in chosen]
    primary: dict[str, str] = lens["primary"]
    targets_of = {area: [t for t in in_scope if primary.get(t) == area] for area in names}
    placed = sum(len(t) for t in targets_of.values())
    reviewed = sum(line["total"] for line in lines)
    areas = []
    for area, name in names.items():
        mine = sorted((ln for ln in lines if ln["area"] == area), key=lambda ln: (-ln["total"], ln["code"]))
        spend = sum(ln["total"] for ln in mine)
        if not targets_of[area] and not spend > 0:
            continue
        areas.append({
            "id": area,
            "name": name,
            "targets": targets_of[area],
            "targetShare": len(targets_of[area]) / placed if placed else 0.0,
            "spend": spend,
            "spendShare": spend / reviewed if reviewed else 0.0,
            "lines": [{"code": ln["code"], "name": ln["name"], "total": ln["total"]} for ln in mine],
        })
    areas.sort(key=lambda a: (-len(a["targets"]), -a["spend"], a["name"]))
    # Every line the table counts, placed or not: the brief's reviewed lines.
    codes = [line["code"] for line in lines]
    return {"years": years, "placed": placed, "reviewed": reviewed, "areas": areas, "codes": codes}


def widest_gap(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The area with the largest positive (share of the targets minus share of
    the reviewed spending) among areas with at least AREA_FEW_TARGETS targets;
    ties go to more targets, then the name. Rows carry `targets` as a count."""
    eligible = [r for r in rows if r["targets"] >= AREA_FEW_TARGETS and r["targetShare"] - r["spendShare"] > 0]
    if not eligible:
        return None
    return min(eligible, key=lambda r: (-(r["targetShare"] - r["spendShare"]), -r["targets"], r["name"]))


def spending_basis(
    index: dict[str, Any],
    *,
    data_dir: Path | None = None,
    ber_out_dir: Path | None = None,
    out_dir: Path | None = None,
) -> dict[str, Any] | None:
    """The figures of the spending block, as the option stores them (`basis`)."""
    table = spending_table(index, data_dir=data_dir, ber_out_dir=ber_out_dir, out_dir=out_dir)
    if table is None:
        return None
    rows = [{**a, "targets": len(a["targets"])} for a in table["areas"]]
    best = widest_gap(rows)
    if best is None:
        return None
    area = next(a for a in table["areas"] if a["id"] == best["id"])
    doc_name = {d["id"]: d.get("name") or d["label"] for d in index["documents"]}
    by_doc: dict[str, int] = {}
    for doc in default_docs(index):
        count = sum(1 for t in area["targets"] if index["targets"][t]["doc"] == doc)
        if count:
            by_doc[doc_name[doc]] = count
    return {
        "type": "spending",
        "lens": SPENDING_LENS,
        "area": area["id"],
        "areaName": area["name"],
        "targets": len(area["targets"]),
        "placed": table["placed"],
        "targetShare": area["targetShare"],
        "spendShare": area["spendShare"],
        "years": table["years"],
        "byDocument": by_doc,
        "lines": [ln["name"] for ln in area["lines"]],
        "areas": [
            {"id": a["id"], "name": a["name"], "targetShare": a["targetShare"], "spendShare": a["spendShare"]}
            for a in table["areas"]
        ],
    }


# ---------------------------------------------------------------------------
# The human rights themes
# ---------------------------------------------------------------------------


def budget_lines_engaging(
    stem: str,
    codes: list[str],
    *,
    data_dir: Path | None = None,
    ber_out_dir: Path | None = None,
) -> dict[str, int] | None:
    """How many of the reviewed lines a theme takes, from the reading of
    piece 3 (a person's call first, as for every lens), over `codes`: the
    lines the brief's spending table counts (spending_table), so the count
    is the page's own. None where the review was not read under the themes."""
    ber_out = Path(ber_out_dir) if ber_out_dir else OUTPUT_DIR / stem
    readings = readings_of(_load(ber_out / f"ber_areas_{COVERAGE_LENS}.json"))
    if not readings:
        return None
    calls = ((_load(Path(data_dir or DATA_DIR) / f"{stem}-ber-areas.json") or {}).get(COVERAGE_LENS)) or {}
    read = [code for code in codes if code in readings]
    if not read:
        return None
    engaging = sum(1 for code in read if line_area(code, readings, calls, {}) is not None)
    return {"engaging": engaging, "read": len(read)}


def coverage_basis(
    index: dict[str, Any],
    classifications: list[dict[str, Any]],
    categories: dict[str, Any],
    docs: list[str] | None = None,
    *,
    budget_lines: dict[str, int] | None = None,
) -> dict[str, Any] | None:
    """Targets engaging each theme (isRelevant), over the default documents;
    None where every theme has a target. `budget_lines`, where the review was
    read under the themes, travels with it."""
    themes = [(str(c["id"]), str(c["name"])) for c in categories.get("hr_categories") or []]
    if not themes:
        return None
    chosen = set(docs if docs is not None else default_docs(index))
    in_scope = {t for t, v in index["targets"].items() if v["doc"] in chosen}
    engaging: dict[str, set[str]] = {tid: set() for tid, _ in themes}
    for c in classifications:
        if c.get("taxonomyType") == COVERAGE_LENS and c.get("isRelevant") and c.get("targetId") in in_scope:
            if str(c.get("categoryId")) in engaging:
                engaging[str(c["categoryId"])].add(c["targetId"])
    if all(engaging.values()):
        return None
    return {
        "type": "coverage",
        "lens": COVERAGE_LENS,
        "themes": [{"id": tid, "name": name, "targets": len(engaging[tid])} for tid, name in themes],
        "engaged": len(set().union(*engaging.values())),
        "total": len(in_scope),
        **({"budgetLines": budget_lines} if budget_lines else {}),
    }


# ---------------------------------------------------------------------------
# Blocks
# ---------------------------------------------------------------------------


def _share(value: float) -> str:
    """A whole percent; a share above 0 that rounds to 0 is "less than 1%"."""
    if 0 < value < 0.005:
        return "less than 1%"
    return f"{round(value * 100)}%"


def _years(years: list[int]) -> str:
    return f"{years[0]}-{years[-1]}" if len(years) > 1 else str(years[0])


def block_id(basis: dict[str, Any]) -> str:
    return f"spend:{basis['area']}" if basis["type"] == "spending" else f"coverage:{basis['lens']}"


def block_from_basis(basis: dict[str, Any], index: dict[str, Any]) -> dict[str, Any]:
    """The block as the pack prints it. Wording: the handover's "Block text,
    as the pack would print it", project-defined (2 December 2026)."""
    bid = block_id(basis)
    if basis["type"] == "spending":
        kind = "areaSpending"
        by_doc = ", ".join(f"{name} {count}" for name, count in basis["byDocument"].items())
        names = basis["lines"][:NAMES_PER_LAYER]
        more = len(basis["lines"]) - len(names)
        lines_text = "; ".join(names) + (f"; and {more} more" if more else "") if names else "none"
        every = "; ".join(
            f"{a['name']} {_share(a['targetShare'])} and {_share(a['spendShare'])}" for a in basis["areas"]
        )
        text = "\n".join([
            f"THEMATIC AREA SPENDING [{bid}] {basis['areaName']}",
            "Rule: the thematic area with the widest difference between its share of the targets and its share "
            f"of the reviewed biodiversity spending, among areas with at least {AREA_FEW_TARGETS} targets.",
            "Lens: Biodiversity (BIOFIN GLOBE 2024 taxonomy).",
            f"Targets: {basis['targets']} of the {basis['placed']} targets placed in an area, "
            f"{_share(basis['targetShare'])}. By document: {by_doc}.",
            f"Reviewed biodiversity spending, {_years(basis['years'])}: {_share(basis['spendShare'])} falls under this area.",
            f"Budget lines read into this area: {lines_text}.",
            f"Every area, share of the targets and share of the reviewed spending: {every}.",
            "Scope of the review: it counts biodiversity-relevant budget lines only. Budgets outside it that may "
            "pay for these targets are not in it.",
        ])
    else:
        kind = "lensCoverage"
        per_theme = "; ".join(f"{t['name']} {t['targets']}" for t in basis["themes"])
        none = "; ".join(t["name"] for t in basis["themes"] if t["targets"] == 0)
        text = "\n".join([
            f"HUMAN RIGHTS THEMES [{bid}]",
            "Rule: shown where at least one theme has no target among the documents in scope.",
            f"Lens: {len(basis['themes'])} human rights themes (UNDP, draft of July 2026, under expert review).",
            f"A target engages a theme where its relevance score is {RELEVANCE_THRESHOLD} or more. "
            f"Targets engaging at least one theme: {basis['engaged']} of {basis['total']}.",
            f"Targets per theme: {per_theme}.",
            *(
                [f"{basis['budgetLines']['engaging']} of the {basis['budgetLines']['read']} reviewed budget lines engage a theme."]
                if basis.get("budgetLines") else []
            ),
            f"Themes with no target: {none}.",
        ])
    cites: dict[str, list[str]] = {t: [] for t in ID_TYPES}
    cites[kind].append(bid)
    return {"kind": kind, "id": bid, "text": text, "pairs": [], "cites": cites, "basis": basis}


def evidence_blocks(
    index: dict[str, Any],
    *,
    data_dir: Path | None = None,
    ber_out_dir: Path | None = None,
    out_dir: Path | None = None,
) -> list[dict[str, Any]]:
    """The country's blocks, spending first; none, one or two."""
    blocks = []
    spending = spending_basis(index, data_dir=data_dir, ber_out_dir=ber_out_dir, out_dir=out_dir)
    if spending:
        blocks.append(block_from_basis(spending, index))
    out = Path(out_dir) if out_dir else resolve_out_dir(index["country"])
    classifications = (_load(out / "classifications.json") if out else None) or []
    categories = _load(Path(data_dir or DATA_DIR) / "categories.json") or {}
    table = spending_table(index, data_dir=data_dir, ber_out_dir=ber_out_dir, out_dir=out_dir)
    lines = (
        budget_lines_engaging(index["country"], table["codes"], data_dir=data_dir, ber_out_dir=ber_out_dir)
        if table else None
    )
    coverage = coverage_basis(index, classifications, categories, budget_lines=lines)
    if coverage:
        blocks.append(block_from_basis(coverage, index))
    return blocks


def with_blocks(pack: dict[str, Any], blocks: list[dict[str, Any]]) -> dict[str, Any]:
    """A copy of the pack with the blocks before its background, their ids citable."""
    out = copy.deepcopy(pack)
    at = next((i for i, b in enumerate(out["blocks"]) if b["kind"] == "context"), len(out["blocks"]))
    out["blocks"][at:at] = copy.deepcopy(blocks)
    citable = out.setdefault("citable", {})
    for id_type in ID_TYPES:
        citable.setdefault(id_type, [])
    for block in blocks:
        for id_type, values in block["cites"].items():
            for value in values:
                if value not in citable[id_type]:
                    citable[id_type].append(value)
    out["chars"] = len(render_pack(out))
    return out
