"""Evidence for policy intervention options (experimental workstream).

Two deterministic steps, no model call:

1. ``build_evidence_index`` gathers what a country's analysis already holds
   into one file, ``intervention_evidence.json``, beside ``alignment.json``.
2. ``select_pack`` cuts that index down to a prompt-sized pack for a document
   selection and an optional focus, by the rules below. ``render_pack`` is the
   text a model reads; ``allowed_ids`` are the ids it may cite.

Selection rules (each has a test in tests/test_intervention_evidence.py):

R0  Scope. Targets of the selected documents (default: every document the
    brief shows by default) and the scored pairs between them. A focus narrows
    the pairs: between two documents, touching one thematic area, or of one target.
R1  Seed targets. The smallest set of targets that together take part in at
    least COVER_SHARE of the potential misalignments in scope: the brief's own
    headline rule (table D of synthesize_corpus.build_evidence_tables), widened
    from half to 80% on 2026-12-01.
R2  Seed document pairs and thematic areas. Those with at least MIN_COMPARISONS
    scored pairs whose share of potential misalignment is above the scope's
    overall share, ordered by share. Never by raw count.
R3  Pairs shown in full. Per seed, one potential misalignment per partner
    document and kind (per kind for a document pair or an area): highest AI
    confidence first, then design-level before coordination-level, then id.
R4  Other layers. For each target shown: reported actions and budget lines
    read as potential misalignment (in full) or strongly matching (by name,
    citable), each limited to the first NAMES_PER_LAYER by id with the full
    count stated; public contracts serving both targets of a pair; and its national
    report row when rated limited or no progress. Rows rated so for targets in
    scope but not shown follow.
R5  Size. Blocks are added in order (seed targets, document pairs, areas,
    report rows, background) until the next would pass the character budget;
    the rest are listed in ``truncated``. No text is ever cut. The budget is a
    safety bound: on 2026-11-16 the five countries' full packs measured 27,000
    to 229,000 characters, so nothing is left out for them.

Budget amounts are left out on purpose: the budget readings themselves ignore
amounts, and the reviews cover biodiversity-relevant lines only.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable

from .config import DATA_DIR, resolve_out_dir

SCHEMA = 1
INDEX_FILE = "intervention_evidence.json"
FLAGGED = "flagged"

# The seed targets (R1) take part in at least this share of the potential
# misalignments in scope. The brief's headline rule uses half
# (synthesize_corpus.GREEDY_COVER_SHARE); the project lead widened the draft's
# seed to 80% on 2026-12-01 ("yeah expand"), after a sweep showed Panama's seed
# was two targets of one plan and seven of its ten recommendations involved it.
COVER_SHARE = 0.8

# Mirrors of the brief's own rules (tests pin them to their sources).
MIN_COMPARISONS = 30  # MIN_PAIR_COMPARISONS / MIN_AREA_COMPARISONS in src/lib/brief/compute.ts

# Project-defined bounds on the pack, not derived from the data.
PACK_CHAR_BUDGET = 400_000  # about 100,000 tokens
NAMES_PER_LAYER = 5

# Global lenses in the brief's menu order (LENS_SPECS in src/lib/brief/source.ts)
# and where categories.json names their categories.
LENS_ORDER = ("globe", "sector", "gga", "hr")
LENS_CATEGORY_KEYS = {
    "globe": "globe_categories",
    "sector": "ipcc_sectors",
    "gga": "gga_categories",
    "hr": "hr_categories",
}

BEHIND_RATINGS = ("limited", "no_progress")
KEPT_READING_LEVELS = ("high", FLAGGED)
CONFIDENCE_ORDER = {"high": 0, "medium": 1, "low": 2}
MANAGEABILITY_ORDER = {"fundamental": 0, "manageable": 1}

# The interface's own wording for the reading's two dimensions (messages/en.json).
MECHANISM_LABELS = {
    "goal_conflict": "Conflicting goals",
    "resource_competition": "Competing for resources",
    "delivery_friction": "Delivery & coordination",
}
MANAGEABILITY_LABELS = {"manageable": "Coordination-level", "fundamental": "Design-level"}

SYNTHESIS = "synthesis"  # textCleanup value in a country's targets file
WORDING_NOTE = "wording note: an AI synthesis of the document, not its own text"

# The last two are the blocks of intervention_blocks.py (spending table, human
# rights themes), added to a pack by its with_blocks.
ID_TYPES = ("target", "pair", "docPair", "area", "nationalTarget", "areaSpending", "lensCoverage")
BLOCK_TYPES = ("areaSpending", "lensCoverage")
LAYER_TITLES = {"action": "Reported actions", "budget": "Budget lines"}
LAYER_ITEM = {"action": "Reported action", "budget": "Budget line"}
THEME_TONES = {"friction": "potential misalignment", "reinforcement": "alignment"}


def pair_id(a: str, b: str) -> str:
    """Sorted ids joined by two underscores: the feedback ledger's anchor key."""
    return "__".join(sorted((a, b)))


def doc_pair_id(a: str, b: str) -> str:
    return "<->".join(sorted((a, b)))


def default_hidden(config: dict[str, Any]) -> set[str]:
    """Documents the brief leaves off by default (buildBriefSource's offByDefault)."""
    return set(config.get("defaultHiddenDocTypes") or []) | set(config.get("secondaryDocTypes") or [])


def _load(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


# ---------------------------------------------------------------------------
# Index
# ---------------------------------------------------------------------------


def _layer(out: Path, readings_file: str, items_file: str, targets: dict[str, Any]) -> dict[str, Any]:
    items: dict[str, dict[str, Any]] = {}
    for raw in _load(out / items_file) or []:
        item = {"label": raw.get("sourceLabel") or raw["id"]}
        if raw.get("measureStatus"):
            item["status"] = raw["measureStatus"]
        if raw.get("lineKind"):
            item["kind"] = raw["lineKind"]
        items[raw["id"]] = item
    readings = []
    for row in _load(out / readings_file) or []:
        level = row.get("alignment")
        a, b = row.get("targetAId"), row.get("targetBId")
        if a in items and b in targets:
            a, b = b, a
        if level not in KEPT_READING_LEVELS or a not in targets or b not in items:
            continue
        reading = {"target": a, "item": b, "level": level}
        if level == FLAGGED:
            reading["description"] = row.get("description", "")
        readings.append(reading)
    return {"items": items, "readings": readings}


# briefDocName in src/lib/brief/source.ts: the name the brief writes in running
# text, so an option names a document as the page beside it does.
MAX_NAME_LENGTH = 60


def brief_doc_name(entry: dict[str, Any], label: str) -> str:
    full = re.sub(r"\s*\([^)]*\)\s*$", "", entry.get("fullLabel") or "").strip()
    if full and len(full) <= MAX_NAME_LENGTH:
        return full
    return entry.get("mediumLabel") or full or label


def _national_report(data_dir: Path, stem: str, targets: dict[str, Any]) -> dict[str, Any]:
    for path in sorted((data_dir / "external").glob("nr7_*.json")):
        if not re.fullmatch(r"nr7_[a-z]{3}\.json", path.name):
            continue  # nr7_mng.mn.json and the like are display overlays
        report = _load(path) or {}
        if _slug(str(report.get("country", ""))) != stem:
            continue
        # A report written in another language has an English overlay for
        # display, a machine translation (nr7_pan.en.json); its key challenges
        # travel with the row so a quote can be shown in English beside the
        # report's own words.
        english = ((_load(path.with_suffix(".en.json")) or {}).get("targets")) or {}
        rows = []
        for item in report.get("progressItems") or []:
            row = {
                "id": item["targetId"],
                "text": item.get("targetText", ""),
                "rating": item.get("progressStatus"),
                "level": item.get("levelOfProgress", ""),
                "challenges": item.get("keyChallengesSummary") or "",
                "target": item.get("nbsapTargetId") if item.get("nbsapTargetId") in targets else None,
            }
            translated = " ".join(str((english.get(item["targetId"]) or {}).get("challenges") or "").split())
            if translated:
                row["challengesEn"] = translated
            rows.append(row)
        return {"source": (report.get("source") or {}).get("name"), "rows": rows}
    return {"source": None, "rows": []}


def build_evidence_index(
    stem: str, *, data_dir: Path | None = None, out_dir: Path | None = None
) -> dict[str, Any]:
    """Everything the options may rest on, from files already on disk."""
    data = Path(data_dir or DATA_DIR)
    out = Path(out_dir) if out_dir else resolve_out_dir(stem)
    raw_targets = _load(data / f"{stem}-targets.json")
    alignment = _load(out / "alignment.json") if out else None
    if raw_targets is None or alignment is None:
        raise FileNotFoundError(f"{stem}: targets or alignment.json not found")
    config = _load(data / f"{stem}-country-config.json") or {}

    # A document the country's config excludes is stripped from the app
    # altogether (excludedDocTypes; Panama's REDD+ concept note). Its targets
    # stay out of the index, and with them every pair, reading and report row
    # that rests on them: nothing of it reaches a pack or a model.
    excluded = set(config.get("excludedDocTypes") or [])
    # A target whose text the corpus records as a synthesis is not the document's
    # own wording (Mongolia's Vision 2050 targets): the pack says so beside it.
    targets = {
        t["id"]: {
            "doc": t.get("sourceDocument", ""),
            "text": t.get("text", ""),
            **({"wording": SYNTHESIS} if t.get("textCleanup") == SYNTHESIS else {}),
        }
        for t in raw_targets
        if t.get("sourceDocument") not in excluded
    }
    with_targets = {t["doc"] for t in targets.values()}
    entries = {d["id"]: d for d in config.get("documentTypes") or []}
    labels = {d: e.get("shortLabel") or d for d, e in entries.items()}
    ordered = [d for d in labels if d in with_targets] + sorted(with_targets - set(labels))
    documents = [
        {"id": d, "label": labels.get(d, d), "name": brief_doc_name(entries.get(d, {}), labels.get(d, d))}
        for d in ordered
    ]

    pairs: list[list[str]] = []
    flagged: dict[str, dict[str, Any]] = {}
    seen: set[str] = set()
    for row in alignment:
        a, b = row.get("targetAId"), row.get("targetBId")
        if a not in targets or b not in targets or targets[a]["doc"] == targets[b]["doc"]:
            continue
        pid = pair_id(a, b)
        if pid in seen:
            continue
        seen.add(pid)
        a, b = sorted((a, b))
        level = row.get("alignment")
        pairs.append([a, b, level])
        if level == FLAGGED:
            flagged[pid] = {
                "a": a,
                "b": b,
                "mechanism": row.get("mechanism"),
                "manageability": row.get("manageability"),
                "confidence": row.get("confidence"),
                "description": row.get("description", ""),
                "contestedResources": row.get("contestedResources") or [],
            }

    lenses: dict[str, dict[str, Any]] = {}
    classifications = _load(out / "classifications.json") or []
    categories = _load(data / "categories.json") or {}
    for lens in LENS_ORDER:
        names = {str(c["id"]): str(c["name"]) for c in categories.get(LENS_CATEGORY_KEYS[lens]) or []}
        primary = {
            c["targetId"]: c["categoryId"]
            for c in classifications
            if c.get("isPrimary") and c.get("taxonomyType") == lens
            and c.get("targetId") in targets and c.get("categoryId") in names
        }
        if primary:
            lenses[lens] = {"names": names, "primary": primary}

    contracts_both: dict[str, int] = {}
    contracts_path = out / "contracts.json.gz"
    if contracts_path.exists():
        with gzip.open(contracts_path, "rt", encoding="utf-8") as fh:
            serving: dict[str, set[str]] = defaultdict(set)
            for entry in json.load(fh).get("faultline") or []:
                for a, b in entry.get("pairs") or []:
                    serving[pair_id(a, b)].add(str(entry.get("contract")))
        contracts_both = {pid: len(ids) for pid, ids in sorted(serving.items())}

    doc_pair_notes = [
        {
            "a": rec["doc_a"],
            "b": rec["doc_b"],
            "storyline": rec["synthesis"].get("storyline_name", ""),
            "reinforce": rec["synthesis"].get("reinforce", ""),
            "clash": rec["synthesis"].get("clash", ""),
            "hint": rec["synthesis"].get("coordination_hint", ""),
        }
        for rec in _load(out / "doc_pair_synthesis.json") or []
        if rec.get("synthesis")
    ]
    themes = [
        {"name": s.get("name", ""), "type": s.get("type", ""), "description": s.get("description", "")}
        for s in (_load(out / "corpus_themes.json") or {}).get("storylines") or []
    ]

    index: dict[str, Any] = {
        "schema": SCHEMA,
        "country": stem,
        "countryName": config.get("name") or stem.replace("-", " ").title(),
        "documents": documents,
        "defaultHidden": sorted(default_hidden(config) & with_targets),
        "targets": targets,
        "pairs": pairs,
        "flagged": flagged,
        "lenses": lenses,
        "layers": {
            "action": _layer(out, "measure_alignment.json", "measure_pseudo_targets.json", targets),
            "budget": _layer(out, "budget_alignment.json", "budget_pseudo_targets.json", targets),
        },
        "nationalReport": _national_report(data, stem, targets),
        "contractsBoth": contracts_both,
        "context": {"docPairs": doc_pair_notes, "themes": themes},
    }
    canonical = json.dumps(index, sort_keys=True, ensure_ascii=False).encode("utf-8")
    index["evidenceHash"] = hashlib.sha256(canonical).hexdigest()[:16]
    return index


def write_evidence_index(
    stem: str, *, data_dir: Path | None = None, out_dir: Path | None = None
) -> Path:
    out = Path(out_dir) if out_dir else resolve_out_dir(stem)
    index = build_evidence_index(stem, data_dir=data_dir, out_dir=out)
    path = out / INDEX_FILE
    path.write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return path


# ---------------------------------------------------------------------------
# Selection
# ---------------------------------------------------------------------------


def _pct(share: float) -> str:
    return f"{share * 100:.1f}%"


def _n(count: int, noun: str) -> str:
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def _quote(text: Any) -> str:
    return '"' + " ".join(str(text).split()) + '"'


def _target_line(tid: str, targets: dict[str, Any], doc_label: dict[str, str]) -> str:
    """A target in full: id, document, its text, and the note on AI wording."""
    note = f" ({WORDING_NOTE})" if targets[tid].get("wording") == SYNTHESIS else ""
    return f"[{tid}] ({doc_label[targets[tid]['doc']]}): {_quote(targets[tid]['text'])}{note}"


def _pair_facts(row: dict[str, Any]) -> str:
    facts = [
        f"Kind: {MECHANISM_LABELS.get(row['mechanism'], row['mechanism'] or 'not stated')}",
        f"Level: {MANAGEABILITY_LABELS.get(row['manageability'], row['manageability'] or 'not stated')}",
        f"AI confidence: {row['confidence'] or 'not stated'}",
    ]
    if row["contestedResources"]:
        facts.append(f"Contested: {', '.join(row['contestedResources'])}")
    return ". ".join(facts) + "."


def _report_line(row: dict[str, Any]) -> str:
    return (
        f"National report [{row['id']}] for [{row['target']}]: rated {str(row['rating']).replace('_', ' ')} "
        f"({_quote(row['level'])}). Target as reported: {_quote(row['text'])}. "
        f"Key challenges as reported: {' '.join(str(row['challenges']).split())}"
        + (f" Key challenges in English (machine translation): {row['challengesEn']}" if row.get("challengesEn") else "")
    )


def _seed_counts(seed: dict[str, Any]) -> str:
    return f"Potential misalignments: {seed['flagged']} of {_n(seed['scored'], 'scored pair')} ({_pct(seed['share'])})."


def _seed_target_counts(seed: dict[str, Any]) -> str:
    return f"{_seed_counts(seed)} By partner document: {seed['spread']}."


def _rank(row: dict[str, Any], pid: str) -> tuple[int, int, str]:
    return (
        CONFIDENCE_ORDER.get(row.get("confidence"), len(CONFIDENCE_ORDER)),
        MANAGEABILITY_ORDER.get(row.get("manageability"), len(MANAGEABILITY_ORDER)),
        pid,
    )


def select_pack(
    index: dict[str, Any],
    *,
    docs: Iterable[str] | None = None,
    focus: dict[str, str] | None = None,
    lens: str | None = None,
    char_budget: int = PACK_CHAR_BUDGET,
) -> dict[str, Any]:
    """The evidence for one request, cut by rules R0 to R5 (module docstring)."""
    targets = index["targets"]
    flagged = index["flagged"]
    doc_label = {d["id"]: d["label"] for d in index["documents"]}
    doc_name = {d["id"]: d.get("name") for d in index["documents"]}
    all_docs = list(doc_label)

    # R0: scope.
    if docs is None:
        chosen = [d for d in all_docs if d not in set(index["defaultHidden"])]
    else:
        wanted = set(docs)
        unknown = sorted(wanted - set(all_docs))
        if unknown:
            raise ValueError(f"documents not in this country's analysis: {', '.join(unknown)}")
        chosen = [d for d in all_docs if d in wanted]
    in_scope = {tid for tid, t in targets.items() if t["doc"] in chosen}

    if lens is not None and lens not in index["lenses"]:
        raise ValueError(f"lens {lens!r} has no primary areas for this country")
    lens_id = lens or next((name for name in LENS_ORDER if name in index["lenses"]), None)
    primary: dict[str, str] = index["lenses"][lens_id]["primary"] if lens_id else {}
    area_names: dict[str, str] = index["lenses"][lens_id]["names"] if lens_id else {}

    pairs = [(a, b, level) for a, b, level in index["pairs"] if a in in_scope and b in in_scope]
    kind = (focus or {}).get("type")
    if kind == "docPair":
        wanted_docs = {focus["a"], focus["b"]}
        missing = sorted(wanted_docs - set(chosen))
        if missing or len(wanted_docs) != 2:
            raise ValueError(f"focus documents not in the selection: {', '.join(missing) or focus['a']}")
        pairs = [p for p in pairs if {targets[p[0]]["doc"], targets[p[1]]["doc"]} == wanted_docs]
    elif kind == "area":
        if focus["id"] not in area_names:
            raise ValueError(f"focus area {focus['id']!r} is not in the lens {lens_id!r}")
        pairs = [p for p in pairs if focus["id"] in (primary.get(p[0]), primary.get(p[1]))]
    elif kind == "target":
        if focus["id"] not in in_scope:
            raise ValueError(f"focus target {focus['id']!r} is not in the selection")
        pairs = [p for p in pairs if focus["id"] in (p[0], p[1])]
    elif kind is not None:
        raise ValueError(f"unknown focus type {kind!r}")

    scored = len(pairs)
    flagged_ids = [pair_id(a, b) for a, b, level in pairs if level == FLAGGED]
    share = len(flagged_ids) / scored if scored else 0.0
    narrowed_targets = {t for a, b, _ in pairs for t in (a, b)} if focus else in_scope

    scored_by_target: dict[str, int] = defaultdict(int)
    flagged_by_target: dict[str, list[str]] = defaultdict(list)
    stats_doc: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    stats_area: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for a, b, level in pairs:
        is_flagged = level == FLAGGED
        for tid in (a, b):
            scored_by_target[tid] += 1
            if is_flagged:
                flagged_by_target[tid].append(pair_id(a, b))
        groups = [(stats_doc, doc_pair_id(targets[a]["doc"], targets[b]["doc"]))]
        groups += [(stats_area, area) for area in {primary.get(a), primary.get(b)} - {None}]
        for stats, key in groups:
            stats[key][0] += 1
            stats[key][1] += int(is_flagged)

    # R1 and R2: seeds.
    seeds: list[dict[str, Any]] = []

    def target_seed(tid: str, rule: str) -> dict[str, Any]:
        n, total = len(flagged_by_target[tid]), scored_by_target[tid]
        return {"type": "target", "id": tid, "flagged": n, "scored": total, "share": n / total if total else 0.0, "rule": rule}

    if kind == "target":
        if flagged_by_target[focus["id"]]:
            seeds.append(target_seed(focus["id"], "focus"))
    elif flagged_ids:
        covered: set[str] = set()
        for tid, pids in sorted(flagged_by_target.items(), key=lambda kv: (-len(kv[1]), kv[0])):
            if len(covered) / len(flagged_ids) >= COVER_SHARE:
                break
            covered.update(pids)
            seeds.append(target_seed(tid, "R1"))

    def share_seeds(stats: dict[str, list[int]], seed_type: str, prefix: str = "") -> list[dict[str, Any]]:
        rows = [
            {"type": seed_type, "id": prefix + key, "flagged": hit, "scored": total, "share": hit / total, "rule": "R2"}
            for key, (total, hit) in stats.items()
            if total >= MIN_COMPARISONS and hit / total > share
        ]
        return sorted(rows, key=lambda r: (-r["share"], -r["scored"], r["id"]))

    if kind not in ("docPair", "target"):
        seeds += share_seeds(stats_doc, "docPair")
    if kind not in ("area", "target") and lens_id:
        seeds += share_seeds(stats_area, "area", f"{lens_id}:")

    # R3 and R4: one block per seed.
    in_narrowed = set(flagged_ids)
    shown_pairs: set[str] = set()
    text_shown: set[str] = set()
    layers_shown: set[str] = set()
    report_rows = [r for r in index["nationalReport"]["rows"] if r["rating"] in BEHIND_RATINGS and r["target"]]

    def cite(cites: dict[str, list[str]], id_type: str, value: str) -> None:
        if value not in cites[id_type]:
            cites[id_type].append(value)

    def target_ref(tid: str, cites: dict[str, list[str]]) -> str:
        cite(cites, "target", tid)
        ref = f"[{tid}] ({doc_label[targets[tid]['doc']]})"
        if tid in text_shown:
            return ref
        text_shown.add(tid)
        return _target_line(tid, targets, doc_label)

    def report_text(row: dict[str, Any], cites: dict[str, list[str]]) -> str:
        cite(cites, "nationalTarget", row["id"])
        cite(cites, "target", row["target"])
        return _report_line(row)

    def layer_lines(tid: str, cites: dict[str, list[str]]) -> list[str]:
        if tid in layers_shown:
            return []
        layers_shown.add(tid)
        lines: list[str] = []
        for layer, title in LAYER_TITLES.items():
            items = index["layers"][layer]["items"]
            mine = [r for r in index["layers"][layer]["readings"] if r["target"] == tid]
            if not mine:
                continue
            apart = sorted((r for r in mine if r["level"] == FLAGGED), key=lambda r: r["item"])
            strong = sorted(r["item"] for r in mine if r["level"] == "high")
            for i in strong[:NAMES_PER_LAYER]:
                cite(cites, "pair", pair_id(tid, i))
            names = ", ".join(
                f"[{pair_id(tid, i)}] {_quote(items[i]['label'])}" for i in strong[:NAMES_PER_LAYER]
            )
            if len(strong) > NAMES_PER_LAYER:
                names = f"first {NAMES_PER_LAYER} by id: {names}"
            in_full = f" (first {NAMES_PER_LAYER} by id shown in full)" if len(apart) > NAMES_PER_LAYER else ""
            lines.append(
                f"{title} read against [{tid}]: {_n(len(apart), 'potential misalignment')}{in_full}, "
                f"{len(strong)} strongly matching" + (f" ({names})." if strong else ".")
            )
            for r in apart[:NAMES_PER_LAYER]:
                pid = pair_id(tid, r["item"])
                cite(cites, "pair", pid)
                lines.append(
                    f"- [{pid}] {r['item']} {_quote(items[r['item']]['label'])}: "
                    f"AI reading: {' '.join(r['description'].split())}"
                )
        for row in report_rows:
            if row["target"] == tid:
                lines.append(report_text(row, cites))
        return lines

    def pair_lines(pid: str, cites: dict[str, list[str]]) -> list[str]:
        row = flagged[pid]
        cite(cites, "pair", pid)
        shown_pairs.add(pid)
        lines = [
            f"- [{pid}] {target_ref(row['a'], cites)} and {target_ref(row['b'], cites)}",
            "  " + _pair_facts(row),
            f"  AI reading: {' '.join(row['description'].split())}",
        ]
        if index["contractsBoth"].get(pid):
            lines.append(f"  Public contracts serving both targets: {index['contractsBoth'][pid]}.")
        return lines

    def seed_block(seed: dict[str, Any]) -> dict[str, Any]:
        cites: dict[str, list[str]] = {t: [] for t in ID_TYPES}
        counts = _seed_counts(seed)
        above =f"at least {MIN_COMPARISONS} scored pairs and a share of potential misalignment above the scope's {_pct(share)}."
        if seed["type"] == "target":
            tid = seed["id"]
            mine = flagged_by_target[tid]
            partner = lambda pid: targets[flagged[pid]["b"] if flagged[pid]["a"] == tid else flagged[pid]["a"]]["doc"]  # noqa: E731
            group = lambda pid: (partner(pid), flagged[pid]["mechanism"] or "")  # noqa: E731
            by_doc: dict[str, int] = defaultdict(int)
            for pid in mine:
                by_doc[partner(pid)] += 1
            seed["spread"] = ", ".join(f"{doc_label[d]} {by_doc[d]}" for d in all_docs if d in by_doc)
            rule = (
                "the target in focus." if seed["rule"] == "focus"
                else f"one of the smallest set of targets that together take part in at least {_pct(COVER_SHARE)} "
                "of the potential misalignments in scope."
            )
            lines = [f"SEED TARGET {target_ref(tid, cites)}", f"Rule: {rule}", _seed_target_counts(seed)]
            each = "one per partner document and kind"
            first_targets = [tid]
        elif seed["type"] == "docPair":
            a, b = seed["id"].split("<->")
            cite(cites, "docPair", seed["id"])
            mine = [p for p in in_narrowed if doc_pair_id(targets[flagged[p]["a"]]["doc"], targets[flagged[p]["b"]]["doc"]) == seed["id"]]
            group = lambda pid: flagged[pid]["mechanism"] or ""  # noqa: E731
            lines = [f"SEED DOCUMENT PAIR [{seed['id']}] {doc_label[a]} and {doc_label[b]}", f"Rule: {above}", counts]
            each = "one per kind"
            first_targets = []
        else:
            area = seed["id"].split(":", 1)[1]
            cite(cites, "area", seed["id"])
            mine = [p for p in in_narrowed if area in (primary.get(flagged[p]["a"]), primary.get(flagged[p]["b"]))]
            group = lambda pid: flagged[pid]["mechanism"] or ""  # noqa: E731
            lines = [f"SEED THEMATIC AREA [{seed['id']}] {area_names[area]}", f"Rule: {above}", counts]
            each = "one per kind"
            first_targets = []

        groups: dict[Any, list[str]] = defaultdict(list)
        for pid in mine:
            groups[group(pid)].append(pid)
        chosen_pairs = sorted(min(members, key=lambda p: _rank(flagged[p], p)) for members in groups.values())
        new = [p for p in chosen_pairs if p not in shown_pairs]
        repeated = [p for p in chosen_pairs if p in shown_pairs]
        for pid in repeated:
            cite(cites, "pair", pid)
        if new:
            lines.append(f"Pairs shown in full ({each}):")
            for pid in new:
                lines += pair_lines(pid, cites)
        if repeated:
            lines.append(f"Shown in full above ({each}): " + ", ".join(f"[{p}]" for p in repeated) + ".")
        rest = len(mine) - len(chosen_pairs)
        if rest:
            lines.append(f"Further potential misalignments here, not shown in full: {rest}.")
        for tid in first_targets + [t for p in new for t in (flagged[p]["a"], flagged[p]["b"])]:
            lines += layer_lines(tid, cites)
        return {"kind": "seed", "id": seed["id"], "text": "\n".join(lines), "pairs": new, "cites": cites}

    blocks = [seed_block(seed) for seed in seeds]

    for row in report_rows:
        if row["target"] in narrowed_targets and row["target"] not in layers_shown:
            cites = {t: [] for t in ID_TYPES}
            head = f"NATIONAL REPORT ROW, policy target {target_ref(row['target'], cites)}"
            blocks.append({"kind": "nationalTarget", "id": row["id"], "text": head + "\n" + report_text(row, cites), "pairs": [], "cites": cites})

    touched = {s["id"] for s in seeds if s["type"] == "docPair"} | {
        doc_pair_id(targets[flagged[p]["a"]]["doc"], targets[flagged[p]["b"]]["doc"]) for p in shown_pairs
    }
    notes = [n for n in index["context"]["docPairs"] if doc_pair_id(n["a"], n["b"]) in touched and n["a"] in doc_label and n["b"] in doc_label]
    themes = index["context"]["themes"]
    if blocks and (notes or themes):
        lines = ["BACKGROUND (AI-written summaries from earlier steps of the analysis; background only, not citable)"]
        for n in notes:
            lines.append(
                f"{doc_label[n['a']]} and {doc_label[n['b']]}: {_quote(n['storyline'])}. Aligned: {n['reinforce']} "
                f"Possible misalignment: {n['clash']} Coordination pointer: {n['hint']}"
            )
        for t in themes:
            lines.append(f"Recurring theme ({THEME_TONES.get(t['type'], t['type'])}): {_quote(t['name'])}. {t['description']}")
        blocks.append({"kind": "context", "id": "context", "text": "\n".join(lines), "pairs": [], "cites": {t: [] for t in ID_TYPES}})

    pack: dict[str, Any] = {
        "schema": SCHEMA,
        "country": index["country"],
        "countryName": index["countryName"],
        "evidenceHash": index["evidenceHash"],
        "scope": {
            "docs": chosen,
            "docLabels": [doc_label[d] for d in chosen],
            # An index written before documents carried names falls back to the code.
            "docNames": [doc_name.get(d) or doc_label[d] for d in chosen],
            "focus": focus,
            "lens": lens_id,
        },
        "totals": {"targets": len(narrowed_targets), "scored": scored, "flagged": len(flagged_ids), "share": share},
        "status": "ok" if flagged_ids else "empty",
        "blocks": [],
    }
    if kind == "area":
        pack["scope"]["focusLabel"] = area_names[focus["id"]]

    # R5: whole blocks until the budget is reached.
    used = len(render_pack(pack))
    kept: list[dict[str, Any]] = []
    for position, block in enumerate(blocks):
        if used + 2 + len(block["text"]) > char_budget:
            pack["truncated"] = [b["id"] for b in blocks[position:]]
            break
        used += 2 + len(block["text"])
        kept.append(block)
    pack.setdefault("truncated", [])
    pack["blocks"] = kept
    kept_ids = {b["id"] for b in kept if b["kind"] == "seed"}
    pack["seeds"] = [s for s in seeds if s["id"] in kept_ids]
    citable: dict[str, list[str]] = {t: [] for t in ID_TYPES}
    for block in kept:
        for id_type, values in block["cites"].items():
            for value in values:
                cite(citable, id_type, value)
    pack["citable"] = citable
    pack["chars"] = len(render_pack(pack))
    return pack


def allowed_ids(pack: dict[str, Any]) -> dict[str, set[str]]:
    """The ids an option may cite, by type: exactly those printed in brackets."""
    return {id_type: set(pack.get("citable", {}).get(id_type, [])) for id_type in ID_TYPES}


def cited_targets(index: dict[str, Any], evidence: dict[str, Iterable[str]]) -> list[str]:
    """Every target an option's evidence touches: cited by id, a member of a
    cited pair, read against a cited budget line or action, or the policy
    target of a cited national report row."""
    rows = {r["id"]: r["target"] for r in index["nationalReport"]["rows"]}
    read_against = {
        pair_id(r["target"], r["item"]): r["target"]
        for layer in LAYER_TITLES
        for r in index["layers"][layer]["readings"]
    }
    found = list(evidence.get("target") or [])
    for pid in evidence.get("pair") or []:
        if pid in index["flagged"]:
            found += [index["flagged"][pid]["a"], index["flagged"][pid]["b"]]
        elif pid in read_against:
            found.append(read_against[pid])
    found += [rows[i] for i in evidence.get("nationalTarget") or [] if rows.get(i)]
    return [t for t in dict.fromkeys(found) if t in index["targets"]]


def render_cited(index: dict[str, Any], pack: dict[str, Any], evidence: dict[str, Iterable[str]]) -> str:
    """The evidence one option cites, in full, as the check call reads it.

    The scope lines of the pack, then every cited id with its text: both
    targets of a pair and its reading, a budget line or reported action with
    its reading, a document pair or thematic area with its counts, a national
    report row. Ids the pack did not print are left out, and so is the
    background: the check judges an option against what it cites and nothing
    else.
    """
    allowed = allowed_ids(pack)
    cited = {t: [i for i in dict.fromkeys(evidence.get(t) or []) if i in allowed[t]] for t in ID_TYPES}
    targets, flagged = index["targets"], index["flagged"]
    doc_label = {d["id"]: d["label"] for d in index["documents"]}
    rows = {r["id"]: r for r in index["nationalReport"]["rows"]}
    readings = {
        pair_id(r["target"], r["item"]): (layer, r)
        for layer in LAYER_TITLES
        for r in index["layers"][layer]["readings"]
    }
    seeds = {s["id"]: s for s in pack["seeds"]}
    area_names = index["lenses"].get(pack["scope"].get("lens") or "", {}).get("names", {})

    pair_lines: list[str] = []
    for pid in cited["pair"]:
        if pid in flagged:
            row = flagged[pid]
            pair_lines += [
                f"- [{pid}] [{row['a']}] and [{row['b']}]",
                "  " + _pair_facts(row),
                f"  AI reading: {' '.join(row['description'].split())}",
            ]
            if index["contractsBoth"].get(pid):
                pair_lines.append(f"  Public contracts serving both targets: {index['contractsBoth'][pid]}.")
        elif pid in readings:
            layer, r = readings[pid]
            label =index["layers"][layer]["items"][r["item"]]["label"]
            line = f"- [{pid}] {LAYER_ITEM[layer]} {r['item']} {_quote(label)} read against [{r['target']}]: "
            if r["level"] == FLAGGED:
                line += f"potential misalignment. AI reading: {' '.join(r['description'].split())}"
            else:
                line += "strongly matching."
            pair_lines.append(line)
    report_lines = [_report_line(rows[i]) for i in cited["nationalTarget"] if i in rows]

    parts = [_header(pack)]
    target_lines: list[str] = []
    for tid in cited_targets(index, cited):
        target_lines.append(_target_line(tid, targets, doc_label))
        if seeds.get(tid, {}).get("type") == "target":
            # The counts the pack prints under a seed target.
            target_lines.append(f"  Seed target. {_seed_target_counts(seeds[tid])}")
    if target_lines:
        parts.append("TARGETS\n" + "\n".join(target_lines))
    if pair_lines:
        parts.append("PAIRS\n" + "\n".join(pair_lines))

    # Which of the cited pairs the pack shows under a cited document pair or area.
    primary = index["lenses"].get(pack["scope"].get("lens") or "", {}).get("primary", {})
    cited_flagged = [p for p in cited["pair"] if p in flagged]

    def here(members: list[str]) -> str:
        return f" Cited pairs here: {', '.join(f'[{p}]' for p in members)}." if members else ""

    doc_lines = []
    for pid in cited["docPair"]:
        if pid in seeds:
            a, b = pid.split("<->")
            members = [
                p for p in cited_flagged
                if doc_pair_id(targets[flagged[p]["a"]]["doc"], targets[flagged[p]["b"]]["doc"]) == pid
            ]
            doc_lines.append(f"[{pid}] {doc_label[a]} and {doc_label[b]}. {_seed_counts(seeds[pid])}{here(members)}")
    if doc_lines:
        parts.append("DOCUMENT PAIRS\n" + "\n".join(doc_lines))
    area_lines = []
    for aid in cited["area"]:
        if aid in seeds:
            area = aid.split(":", 1)[1]
            members = [p for p in cited_flagged if area in (primary.get(flagged[p]["a"]), primary.get(flagged[p]["b"]))]
            area_lines.append(f"[{aid}] {area_names.get(area, aid)}. {_seed_counts(seeds[aid])}{here(members)}")
    if area_lines:
        parts.append("THEMATIC AREAS\n" + "\n".join(area_lines))
    if report_lines:
        parts.append("NATIONAL REPORT ROWS\n" + "\n".join(report_lines))
    # A cited evidence block (intervention_blocks), in full, as the pack prints it.
    wanted = {i for t in BLOCK_TYPES for i in cited[t]}
    parts += [b["text"] for b in pack["blocks"] if b["kind"] in BLOCK_TYPES and b["id"] in wanted]
    return "\n\n".join(parts)


def render_pack(pack: dict[str, Any]) -> str:
    """The evidence as the model reads it. Ids in square brackets are citable."""
    return "\n\n".join([_header(pack)] + [block["text"] for block in pack["blocks"]])


def _header(pack: dict[str, Any]) -> str:
    """The scope lines every reader of the evidence gets first."""
    scope, totals = pack["scope"], pack["totals"]
    focus = scope.get("focus")
    if not focus:
        focus_line = "none"
    elif focus["type"] == "docPair":
        focus_line = f"document pair {focus['a']} and {focus['b']}"
    elif focus["type"] == "area":
        focus_line = f"thematic area {_quote(scope.get('focusLabel', focus['id']))}"
    else:
        focus_line = f"target {focus['id']}"
    # The code the lines below print for each document, and the name the brief
    # writes for it (prompt version 3 asks options to use the name).
    names = scope.get("docNames") or scope["docLabels"]
    docs = "\n".join(f"- {label}: {name}" for label, name in zip(scope["docLabels"], names))
    lines = [
        f"COUNTRY: {pack['countryName']}",
        f"DOCUMENTS IN SCOPE (code: name)\n{docs}",
        f"FOCUS: {focus_line}",
    ]
    if scope.get("lens"):
        lines.append(f"THEMATIC AREA LENS: {scope['lens']}")
    lines.append(
        f"SCORED TARGET PAIRS: {totals['scored']}. "
        f"POTENTIAL MISALIGNMENTS: {totals['flagged']} ({_pct(totals['share'])})."
    )
    return "\n".join(lines)
