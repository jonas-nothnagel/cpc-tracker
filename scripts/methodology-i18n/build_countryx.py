"""Build Country X's "How the analysis works" from the English page and its results.

The walkthrough (public/methodology-experience.html with public/methodology-scene.js)
tells the method on Mongolia's analysis. Country X is shared on its own and may name
no other country, so it gets its own copy, told on its own results:

    public/methodology-experience.countryx.html  the English page, through TABLE below
    public/methodology-scene.js                  the `countryx` data set, between its markers

Every figure is computed here from python/output/countryx/ and python/data/countryx-*.json;
target texts, labels, the targets' parts and the AI explanation are copied word for word.
Before writing anything, the build computes Mongolia's data set from Mongolia's files by
the same rules and checks it against the one the scene embeds (the guard): only then are
the order of the target pairs and the rules proven, and Country X's figures trusted. Each
English string must occur exactly as often as stated, so a change to the English page that
the table does not carry fails loudly. The result is scanned for real place names.

Run from the repo root after any change to the English page, the scene's Mongolia data set
or Country X's results:
    python3 scripts/methodology-i18n/build_countryx.py
"""

from __future__ import annotations

import html
import json
import re
import sys
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "python" / "data"
PAGE = ROOT / "public" / "methodology-experience.html"
SCENE = ROOT / "public" / "methodology-scene.js"
OUT_PAGE = ROOT / "public" / "methodology-experience.countryx.html"
BRIEF = "/countryx/brief"

sys.path.insert(0, str(ROOT / "python" / "scripts"))
from place_names import place_names  # noqa: E402

# The results each example is read from, and its worked pair (the first target is
# followed through every step; the second is its partner).
OUTPUTS = {"mongolia": ROOT / "python/output/mongolia/gpt-5-4", "countryx": ROOT / "python/output/countryx"}
PAIRS = {"mongolia": ("NBSAP_1", "NDC_4"), "countryx": ("NBSAP_1", "NDC_76")}
# One real target with a figure and a date, and one with a figure only, shown beside
# the worked pair's two (a date only; neither) in step 6. Chosen for short, whole texts.
MEASURE_EXAMPLES = ("NBSAP_20", "CCS_7")

LETTER = {"high": "h", "medium": "m", "low": "l", "none": "n", "flagged": "f"}
ALIGNED = ("high", "medium")
# Pseudo-documents and the catch-all never enter the brief's documents.
NOT_DOCUMENTS = {"BTR", "BER", "OTHER"}
# Most themes of each kind the brief shows (MAX_THEMES, src/lib/brief/data.ts).
MAX_THEMES = 3
# The brief's ranking of themes (rankStorylines, src/lib/coherence-briefing.ts).
CONFIDENCE_RANK = {"high": 0, "medium": 1, "low": 2}
# A document's name for running text (briefDocName, src/lib/brief/source.ts).
MAX_NAME_LENGTH = 60
# The kinds of potential misalignment as the page names them, in the brief's order
# (MECHANISM_CODES), with the verb its example sentence uses.
MECHANISMS = {
    "delivery_friction": ("Delivery &amp; coordination", "concern delivery and coordination"),
    "resource_competition": ("Competing for resources", "compete for resources"),
    "goal_conflict": ("Conflicting goals", "have conflicting goals"),
}
MECHANISM_ORDER = ["goal_conflict", "resource_competition", "delivery_friction"]

# What the guard checks: Mongolia's figures that its files still reproduce. Two were
# read from files that have changed since (September 2026): the budget lines (the review
# was rebuilt in October) and the aligned themes (the synthesis was re-run); they are
# left out of the guard, and Country X uses the same rules as the figures beside them.
PROVEN = (
    "docCounts", "perTarget.measure", "perTarget.globe", "perTarget.imp", "measure", "globe",
    "tones", "themesApart", "ratings", "exA", "exB", "measures",
)


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def pct(share: float) -> str:
    """A share as the brief prints it: whole percent, half up, "<1%" for a sliver."""
    if 0 < share < 0.005:
        return "&lt;1%"
    return f"{Decimal(repr(share * 100)).quantize(Decimal(1), rounding=ROUND_HALF_UP)}%"


def num(n: int) -> str:
    return f"{n:,}"


def doc_name(entry: dict) -> str:
    full = re.sub(r"\s*\([^)]*\)\s*$", "", entry.get("fullLabel") or "").strip()
    if full and len(full) <= MAX_NAME_LENGTH:
        return full
    return entry.get("mediumLabel") or full or entry["id"]


def first_sentence(text: str) -> str:
    """The first sentence, split as the brief splits AI text (firstSentence, src/lib/brief/text.ts)."""
    abbreviations = {"e.g", "i.e", "etc", "cf", "no", "nos", "res", "art", "vol", "para", "ref", "approx", "incl"}
    for m in re.finditer(r"[.!?](\s+)(?=[A-ZÀ-ÖØ-ÞА-ЯЁӨҮ])", text):
        word = (re.search(r"([A-Za-zÀ-ÿ.]+)$", text[: m.start()]) or [None, ""])[1].lower()
        if word not in abbreviations:
            return text[: m.start() + 1]
    return text


# ---------------------------------------------------------------------------
# The figures
# ---------------------------------------------------------------------------


class Corpus:
    """One country's documents, targets and results, in the brief's order."""

    def __init__(self, country: str):
        self.country = country
        self.out = OUTPUTS[country]
        self.config = load(DATA / f"{country}-country-config.json")
        self.targets = load(DATA / f"{country}-targets.json")
        self.by_id = {t["id"]: t for t in self.targets}
        held: dict[str, list[str]] = {}
        for t in self.targets:
            held.setdefault(t["sourceDocument"], []).append(t["id"])
        self.entries = [d for d in self.config["documentTypes"] if d["id"] in held and d["id"] not in NOT_DOCUMENTS]
        self.docs = [d["id"] for d in self.entries]
        if set(self.docs) != set(held):
            raise SystemExit(f"{country}: targets in documents the config does not list: {set(held) - set(self.docs)}")
        self.held = {d: held[d] for d in self.docs}
        self.order = [i for d in self.docs for i in self.held[d]]
        self.doc_of = {i: t["sourceDocument"] for i, t in self.by_id.items()}
        self.alignment = load(self.out / "alignment.json")
        self.rating = {frozenset((r["targetAId"], r["targetBId"])): r for r in self.alignment}
        self._flags = {f["targetId"]: f for f in load(self.out / "quantitative_flags.json")}

    def place(self, target_id: str) -> list[int]:
        doc = self.doc_of[target_id]
        return [self.docs.index(doc), self.held[doc].index(target_id)]

    def pair(self, a: str, b: str) -> dict:
        return self.rating[frozenset((a, b))]

    def ratings(self) -> str:
        out = []
        for i, a in enumerate(self.docs):
            for b in self.docs[i + 1:]:
                for ta in self.held[a]:
                    for tb in self.held[b]:
                        row = self.rating.get(frozenset((ta, tb)))
                        if row is None:
                            raise SystemExit(f"{self.country}: no rating for {ta} and {tb}")
                        out.append(LETTER[row["alignment"]])
        return "".join(out)

    def flags(self) -> dict[str, dict]:
        return self._flags

    def measure_group(self, target_id: str) -> int:
        f = self.flags()[target_id]
        return {(True, True): 0, (True, False): 1, (False, True): 2, (False, False): 3}[
            (bool(f["isQuantitative"]), bool(f["isTimeBound"]))
        ]

    def globe_groups(self) -> tuple[list[str], dict[str, int]]:
        primary = {
            c["targetId"]: c["categoryId"]
            for c in load(self.out / "classifications.json")
            if c["taxonomyType"] == "globe" and c["isPrimary"] and c["targetId"] in self.by_id
        }
        counts: dict[str, int] = {}
        for t in self.order:
            if t in primary:
                counts[primary[t]] = counts.get(primary[t], 0) + 1
        groups = sorted(counts, key=lambda g: (-counts[g], -int(re.sub(r"\D", "", g) or 0)))
        if len(primary) < len(self.order):
            groups.append("")  # not classified
        return groups, {t: groups.index(primary.get(t, "")) for t in self.order}

    def aligned_with(self, name: str) -> tuple[set[str], int]:
        rows = load(self.out / name)
        return {r["targetAId"] for r in rows if r["alignment"] in ALIGNED}, len({r["targetBId"] for r in rows})

    def themes(self, kind: str) -> list[tuple[str, int]]:
        """The brief's themes of a kind, counted as it counts them (themeDots), then the pairs outside them."""
        levels = ALIGNED if kind == "reinforcement" else ("flagged",)
        stories = [s for s in load(self.out / "corpus_themes.json")["storylines"] if s["type"] == kind]
        live = []
        for s in stories:
            cited = {frozenset(p.split("<->")) for p in s["contributing_doc_pairs"]}
            n = sum(1 for r in self.alignment if r["alignment"] in levels and self._docs(r) in cited)
            if n != s["pair_count"]:
                raise SystemExit(f"{self.country}: theme {s['name']!r} counts {n} pairs, its file says {s['pair_count']}")
            live.append((s, n, cited))
        live.sort(key=lambda x: (CONFIDENCE_RANK.get(x[0]["confidence"], 3), -x[1], x[0]["name"]))
        shown = [x for x in live if x[1] > 0][:MAX_THEMES]
        covered = set().union(*(x[2] for x in shown)) if shown else set()
        other = sum(1 for r in self.alignment if r["alignment"] in levels and self._docs(r) not in covered)
        return [(x[0]["name"], x[1]) for x in shown] + ([("", other)] if other else [])

    def _docs(self, row: dict) -> frozenset:
        return frozenset((self.doc_of[row["targetAId"]], self.doc_of[row["targetBId"]]))


def figures(country: str) -> dict:
    """An example's data set for the scene (EXAMPLES in methodology-scene.js), without its words."""
    c = Corpus(country)
    ratings = c.ratings()
    groups, globe_of = c.globe_groups()
    fin, budget = c.aligned_with("budget_alignment.json")
    imp, measures = c.aligned_with("measure_alignment.json")
    a, b = PAIRS[country]
    per_doc = lambda value: [  # noqa: E731
        "".join(str(value(t)) for t in c.held[d]) for d in c.docs
    ]
    measure = per_doc(c.measure_group)
    count = lambda ch: ratings.count(ch)  # noqa: E731
    return {
        "docCounts": [len(c.held[d]) for d in c.docs],
        "perTarget": {
            "measure": measure,
            "globe": per_doc(lambda t: globe_of[t]),
            "fin": per_doc(lambda t: int(t in fin)),
            "imp": per_doc(lambda t: int(t in imp)),
        },
        "measure": [sum(s.count(str(g)) for s in measure) for g in range(4)],
        "globe": [sum(1 for t in c.order if globe_of[t] == g) for g in range(len(groups))],
        "tones": [count("h") + count("m"), count("l"), count("f"), count("n")],
        "themesAligned": [n for _, n in c.themes("reinforcement")],
        "themesApart": [n for _, n in c.themes("friction")],
        "ratings": ratings,
        "exA": c.place(a),
        "exB": c.place(b),
        "budget": budget,
        "measures": measures,
    }


def pick(data: dict, key: str):
    for part in key.split("."):
        data = data[part]
    return data


# ---------------------------------------------------------------------------
# The scene's data sets
# ---------------------------------------------------------------------------

BEGIN = "    // BEGIN countryx: written by scripts/methodology-i18n/build_countryx.py from Country X's results; do not edit by hand.\n"
END = "    // END countryx\n"


def embedded(scene: str, name: str) -> dict:
    """A data set as the scene embeds it, read back from its literal."""
    start = scene.index(f"\n    {name}: {{\n") + 1
    depth, i = 0, scene.index("{", start)
    for i in range(i, len(scene)):
        depth += {"{": 1, "}": -1}.get(scene[i], 0)
        if depth == 0:
            break
    body = scene[scene.index("{", start): i + 1]
    body = re.sub(r"^\s*//.*$", "", body, flags=re.M)
    body = re.sub(r"^(\s*)(\w+):", r'\1"\2":', body, flags=re.M)
    body = re.sub(r",(\s*[}\]])", r"\1", body)
    return json.loads(body)


def mongolia_guard(scene: str) -> None:
    """Refuse to go on unless Mongolia's files, read by these rules, give the figures its page shows."""
    shown, got = embedded(scene, "mongolia"), figures("mongolia")
    for key in PROVEN:
        if pick(shown, key) != pick(got, key):
            raise SystemExit(f"Guard: Mongolia's {key} on the page differs from Mongolia's files read by these rules")


def scene_block(data: dict) -> str:
    lines = [BEGIN, "    countryx: {\n"]
    for key, value in data.items():
        if key == "words":
            lines.append("      words: {\n")
            for wk, wv in value.items():
                lines.append(f"        {wk}: {json.dumps(wv, ensure_ascii=False)},\n")
            lines.append("      },\n")
        elif key == "perTarget":
            lines.append("      perTarget: {\n")
            for pk, pv in value.items():
                lines.append(f"        {pk}: {json.dumps(pv)},\n")
            lines.append("      },\n")
        else:
            lines.append(f"      {key}: {json.dumps(value, ensure_ascii=False)},\n")
    lines += ["    },\n", END]
    return "".join(lines)


def with_block(scene: str, block: str) -> str:
    if scene.count(BEGIN) != 1 or scene.count(END) != 1:
        raise SystemExit("The scene needs exactly one countryx block between its markers")
    return scene[: scene.index(BEGIN)] + block + scene[scene.index(END) + len(END):]


def english_words(scene: str) -> str:
    return scene[scene.index("\n    en: {\n"): scene.index("\n    es: {\n")]


# ---------------------------------------------------------------------------
# Country X: words and page
# ---------------------------------------------------------------------------


def swap(text: str, table: list[tuple[str, str]], what: str) -> str:
    for old, new in table:
        if text.count(old) != 1:
            raise SystemExit(f"{what}: expected {old!r} once, found it {text.count(old)} times")
        text = text.replace(old, new)
    return text


def build(root: Path = ROOT) -> tuple[str, str]:
    """Country X's page and the scene with its data set, as text; nothing is written."""
    scene = (root / "public" / "methodology-scene.js").read_text(encoding="utf-8")
    page = (root / "public" / "methodology-experience.html").read_text(encoding="utf-8")
    mongolia_guard(scene)

    c = Corpus("countryx")
    data = figures("countryx")
    a_id, b_id = PAIRS["countryx"]
    a, b = c.by_id[a_id], c.by_id[b_id]
    entry = {d["id"]: d for d in c.entries}
    ea, eb = entry[a["sourceDocument"]], entry[b["sourceDocument"]]
    pair = c.pair(a_id, b_id)
    flags = c.flags()
    if pair["alignment"] != "flagged" or pair["manageability"] != "manageable":
        raise SystemExit("The page tells the worked pair as a manageable potential misalignment; the data no longer say so")
    if c.measure_group(a_id) != 2 or c.measure_group(b_id) != 3:
        raise SystemExit("Step 6 shows the worked pair as a date only and as neither; the data no longer say so")
    n_targets, n_docs, n_pairs = len(c.order), len(c.docs), len(data["ratings"])
    tones = data["tones"]
    summary = load(c.out / "status.json")["summary"]
    levels = summary["alignmentLevels"]
    if (summary["totalTargets"], summary["totalPairs"]) != (n_targets, n_pairs) or tones != [
        levels["high"] + levels["medium"], levels["low"], levels["flagged"], levels["none"]
    ]:
        raise SystemExit("Country X's ratings disagree with its run summary (status.json)")

    # The worked pair's two documents, their block, and the kinds of potential misalignment.
    block = [r for r in c.alignment if c._docs(r) == frozenset((a["sourceDocument"], b["sourceDocument"]))]
    block_aligned = sum(1 for r in block if r["alignment"] in ALIGNED) / len(block)
    block_flagged = [r for r in block if r["alignment"] == "flagged"]
    mech_block = {m: sum(1 for r in block_flagged if r.get("mechanism") == m) for m in MECHANISMS}
    mech_all = {m: sum(1 for r in c.alignment if r["alignment"] == "flagged" and r.get("mechanism") == m) for m in MECHANISMS}
    ranked = lambda counts: sorted(  # noqa: E731
        (m for m in counts if counts[m]), key=lambda m: (-counts[m], MECHANISM_ORDER.index(m))
    )
    flagged_total = tones[2]
    conc = concentration(c)

    # Words the scene shows for Country X (laid over the English words).
    en = english_words(scene)
    start = en.index("captions: [")
    caps = re.findall(r'\["([^"]*)", "([^"]*)"\]', en[start: en.index("\n      ],", start)])
    if len(caps) != 15:
        raise SystemExit("Expected the scene's 15 English captions")
    measured = sum(data["measure"][:3])
    caption_table = {
        "Mongolia: 8 policy documents, read in full.": f"Country X: {n_docs} policy documents, read in full.",
        "178 targets from Mongolia's documents, word for word.": f"{num(n_targets)} targets from Country X's documents, word for word.",
        "48 of Mongolia's 178 targets carry a number or a date.": f"{measured} of Country X's {num(n_targets)} targets carry a number or a date.",
        "13,404 target pairs: every target against every target in the other documents.": f"{num(n_pairs)} target pairs: every target against every target in the other documents.",
        "Across Mongolia's policies, 66% of target pairs are aligned; 5% show potential misalignment.": f"Across Country X's policies, {pct(tones[0] / n_pairs)} of target pairs are aligned; {pct(flagged_total / n_pairs)} show potential misalignment.",
        "157 of Mongolia's 178 targets align with at least one of 28 reviewed budget programmes.": f"{sum(s.count('1') for s in data['perTarget']['fin'])} of Country X's {num(n_targets)} targets align with at least one of {data['budget']} reviewed budget programmes.",
        "173 of Mongolia's 178 targets align with at least one of 39 reported measures.": f"{sum(s.count('1') for s in data['perTarget']['imp'])} of Country X's {num(n_targets)} targets align with at least one of {data['measures']} reported measures.",
    }
    used = [t for _, t in caps if t in caption_table]
    if len(used) != len(caption_table) or any("Mongolia" in t for _, t in caps if t not in caption_table):
        raise SystemExit("The scene's English captions changed; update caption_table")
    captions = [[p.replace("Mongolia", "Country X"), caption_table.get(t, t)] for p, t in caps]

    groups, _ = c.globe_groups()
    globe_names = {g["id"]: g["name"] for g in load(DATA / "categories.json")["globe_categories"]}
    decomposition = load(c.out / "decompositions.json")

    def parts(target_id: str) -> dict:
        return json.loads("{" + decomposition[target_id] + "}")

    pa, pb = parts(a_id), parts(b_id)
    part_keys = [("Goal", "Goal/Purpose"), ("Action", "Action/Intervention"), ("Ecosystem", "Ecosystem/Area"),
                 ("Audience", "Target Audience"), ("Outcome", "Expected Impact/Outcome")]

    def example(target_id: str) -> dict:
        t, f = c.by_id[target_id], flags[target_id]
        words = {"label": t["sourceLabel"], "text": t["text"]}
        for key, field in (("num", "quantitativeDetails"), ("date", "timeBoundDetails")):
            phrases = [p.strip() for p in (f.get(field) or "").split(";") if p.strip()]
            if phrases:
                missing = [p for p in phrases if p not in t["text"]]
                if missing:
                    raise SystemExit(f"{target_id}: the recorded phrase {missing[0]!r} is not in its text")
                words[key] = phrases
        return words

    num_date, num_only = MEASURE_EXAMPLES
    if (c.measure_group(num_date), c.measure_group(num_only)) != (0, 1):
        raise SystemExit("Step 6's examples no longer carry a figure and a date, and a figure only")
    year_match = re.search(r"\d{4}", flags[a_id]["timeBoundDetails"])
    if not year_match:
        raise SystemExit(f"Step 4 quotes a year from {a_id}'s date; its date phrase holds none")
    year = year_match.group(0)
    if year not in a["sources"][0]["sourceText"]:
        raise SystemExit(f"Step 4 says {year} is found in {a_id}'s source text; it is not")
    mech_name = MECHANISMS[pair["mechanism"]][0].replace("&amp;", "&")
    resource = pair["mechanism"] == "resource_competition" and pair.get("contestedResources")
    words = {
        "docs": [doc_name(d) for d in c.entries],
        "globe": [globe_names[g] if g else "Not classified" for g in groups],
        "themesAligned": [n or "Other aligned pairs" for n, _ in c.themes("reinforcement")],
        "themesApart": [n or "Other pairs with potential misalignment" for n, _ in c.themes("friction")],
        "parts": [[label, pa[key], pb[key]] for label, key in part_keys],
        "exA": example(a_id),
        "exB": example(b_id),
        "numDate": example(num_date),
        "num": example(num_only),
        "captions": captions,
        "found": f"“{year}” found in the source text",
        "sourceCbd": "",
        "budgetFoot": f"{data['budget']} reviewed budget programmes (Biodiversity Expenditure Review)",
        "measuresFoot": f"{data['measures']} reported measures (Biennial Transparency Report)",
        "why": mech_name + (f": {resource[0]}" if resource else ""),
    }
    data = {**data, "measureEx": [c.place(num_date)[:1] + ["numDate"], c.place(num_only)[:1] + ["num"],
                                  [data["exA"][0], "exA"], [data["exB"][0], "exB"]], "words": words}
    order = ["docCounts", "perTarget", "measure", "globe", "tones", "themesAligned", "themesApart", "ratings",
             "exA", "exB", "measureEx", "budget", "measures", "words"]
    new_scene = with_block(scene, scene_block({k: data[k] for k in order}))

    # The page, through the table.
    esc = lambda s: html.escape(s, quote=False)  # noqa: E731
    short_a, short_b = ea["shortLabel"], eb["shortLabel"]

    def flag_words(target_id: str) -> str:
        f = flags[target_id]
        q = [p.strip() for p in (f.get("quantitativeDetails") or "").split(";") if p.strip()]
        d = [p.strip() for p in (f.get("timeBoundDetails") or "").split(";") if p.strip()]
        quoted = lambda ps: ", ".join(f"“{esc(p)}”" for p in ps)  # noqa: E731
        if q and d:
            return f"A figure and a date: {quoted(q + d)}"
        if q:
            return f"A figure: {quoted(q)}"
        if d:
            return f"A date: {quoted(d)}"
        return "Neither a figure nor a date"

    def who(e: dict, t: dict) -> str:
        return f'<abbr title="{esc(e["fullLabel"])}">{esc(e["shortLabel"])}</abbr> · {esc(t["sourceLabel"])}'

    _, globe_of = c.globe_groups()
    area = lambda t: globe_names[groups[globe_of[t]]] if groups[globe_of[t]] else "Not classified"  # noqa: E731
    kinds = ranked(mech_all)
    kind_rows = "\n".join(
        f'          <li><span>{MECHANISMS[m][0]}</span><span class="kbar"><i style="width:{pct(mech_all[m] / flagged_total)}"></i></span><b>{pct(mech_all[m] / flagged_total)}</b></li>'
        for m in kinds
    )
    in_block = ranked(mech_block)
    n_block_flagged = len(block_flagged)
    if len(in_block) == 1:
        block_kinds = f"all {n_block_flagged} {MECHANISMS[in_block[0]][1]}"
    else:
        block_kinds = ", ".join(f"{mech_block[m]} {MECHANISMS[m][1]}" for m in in_block[:-1]) + f" and {mech_block[in_block[-1]]} {MECHANISMS[in_block[-1]][1]}"
    share_flagged = pct(len(block_flagged) / len(block))
    flagged_phrase = share_flagged if not share_flagged.startswith("&lt;") and share_flagged != "0%" else str(len(block_flagged))
    resource_clause = f"; the resource involved is {resource[0]}" if resource else ""
    budget, measures = data["budget"], data["measures"]
    back = (
        f'    <a class="brief-link back" href="{BRIEF}" target="_top">\n'
        '      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M10 3 L5 8 L10 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>\n'
        "      Back to the brief\n"
        "    </a>\n"
    )
    flagged_share = pct(flagged_total / n_pairs)
    # The block's size in the scene's order: the earlier document's targets as rows.
    first, second = [(e["shortLabel"], len(c.held[e["id"]])) for e in sorted((ea, eb), key=lambda e: c.docs.index(e["id"]))]
    rest_share = f"{100 - int(flagged_share.rstrip('%'))}%" if flagged_share[0].isdigit() else "100%"
    table = [
        ('<html lang="en">', '<html lang="en" data-example="countryx">'),
        ("--doc-ndc: #0468b1; --doc-nbsap: #0d9488;", f"--doc-ndc: {eb['color']}; --doc-nbsap: {ea['color']};"),
        ("@media (max-width: 640px) { .brief-link { display: none; } }", "@media (max-width: 640px) { .brief-link:not(.back) { display: none; } }"),
        ('<a href="/" target="_top" aria-label="Back to the PACE home page"><img src="/undp-logo.png" alt="UNDP"></a>', '<img src="/undp-logo.png" alt="UNDP">'),
        ('    <a class="brief-link" href="/methodology-brief.html" target="_blank" rel="noopener" title="The method on two printable pages">\n'
         '      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M4 1.5h6L13 4.5v10H4z M10 1.5v3h3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>\n'
         "      2-page summary\n"
         "    </a>\n", back),
        ("Follow one pair of Mongolia's targets through the steps", "Follow one pair of Country X's targets through the steps"),
        ("The example on this page is Mongolia’s analysis: 8 documents and 178 targets.",
         f"The example on this page is Country X’s analysis: {n_docs} documents and {num(n_targets)} targets."),
        ('<span class="lead">few-shot Mongolia examples</span>', '<span class="lead">few-shot examples</span>'),
        ('<abbr title="National biodiversity targets for 2030 (NBSAP, as filed with the CBD)">NBSAP</abbr> · 1 Spatial planning</p><p class="ex-what">A date: “By 2030”</p>',
         f'{who(ea, a)}</p><p class="ex-what">{flag_words(a_id)}</p>'),
        ('<abbr title="Nationally Determined Contribution (NDC 3.0)">NDC</abbr> · Water resources 2</p><p class="ex-what">Neither a figure nor a date</p>',
         f'{who(eb, b)}</p><p class="ex-what">{flag_words(b_id)}</p>'),
        ('<abbr title="National biodiversity targets for 2030 (NBSAP, as filed with the CBD)">NBSAP</abbr> · 1 Spatial planning</p><p class="ex-what">Biodiversity planning and finance</p>',
         f'{who(ea, a)}</p><p class="ex-what">{esc(area(a_id))}</p>'),
        ('<abbr title="Nationally Determined Contribution (NDC 3.0)">NDC</abbr> · Water resources 2</p><p class="ex-what">Sustainable use</p>',
         f'{who(eb, b)}</p><p class="ex-what">{esc(area(b_id))}</p>'),
        ("A country office can set its own lenses, as Sri Lanka did with its nine NDC 3.0 adaptation sectors in place of the Global Goal on Adaptation and a loss and damage lens.",
         "A country office can set its own lenses, for example its own adaptation sectors in place of the Global Goal on Adaptation, or a loss and damage lens."),
        ("for Mongolia’s 8 documents and 178 targets, 13,404 target pairs (NBSAP × NDC alone is 20 × 36 = 720)",
         f"for Country X’s {n_docs} documents and {num(n_targets)} targets, {num(n_pairs)} target pairs "
         f"({first[0]} × {second[0]} alone is {first[1]} × {second[1]} = {num(len(block))})"),
        ('<span class="sub">Competing for resources: land</span>', f'<span class="sub">{MECHANISMS[pair["mechanism"]][0]}{esc(": " + resource[0]) if resource else ""}</span>'),
        ('<p class="ex-who">National biodiversity targets for 2030</p><p class="ex-label">1 Spatial planning</p>',
         f'<p class="ex-who">{esc(doc_name(ea))}</p><p class="ex-label">{esc(a["sourceLabel"])}</p>'),
        ('<p class="ex-who">Nationally Determined Contribution</p><p class="ex-label">Water resources 2</p>',
         f'<p class="ex-who">{esc(doc_name(eb))}</p><p class="ex-label">{esc(b["sourceLabel"])}</p>'),
        ('<p class="ex-ai">AI explanation · Medium confidence</p>', f'<p class="ex-ai">AI explanation · {pair["confidence"].capitalize()} confidence</p>'),
        ("Both targets support ecosystem protection and planning, but the NDC also names water accumulation facilities, irrigation ponds, canals and pipelines, pasture irrigation, household water delivery, and conditional flow retention and transfer in specific river basins, which can compete with the NBSAP target’s aim to maintain natural ecosystems and prevent further decline across all territory through land-use planning.",
         esc(first_sentence(pair["description"]))),
        ("Between the NDC and the NBSAP, 92% of the 720 target pairs are aligned and 3% show potential misalignment. This pair is 1 of those 19.",
         f"Between the {short_b} and the {short_a}, {pct(block_aligned)} of the {num(len(block))} target pairs are aligned and {flagged_phrase} show potential misalignment. This pair is 1 of those {n_block_flagged}."),
        ("For Mongolia: 66% of 13,404 target pairs are aligned, 29% partially aligned and 5% show potential misalignment.",
         f"For Country X: {pct(tones[0] / n_pairs)} of {num(n_pairs)} target pairs are aligned, {pct(tones[1] / n_pairs)} partially aligned and {flagged_share} show potential misalignment."),
        ('<div class="kind-bar"><i class="apart" style="width:5%"></i><i class="rest" style="width:95%"></i></div>',
         f'<div class="kind-bar"><i class="apart" style="width:{flagged_share}"></i><i class="rest" style="width:{rest_share}"></i></div>'),
        ("<p class=\"mini-cap\"><b>5%</b> of Mongolia’s target pairs (671 of 13,404)</p>",
         f"<p class=\"mini-cap\"><b>{flagged_share}</b> of Country X’s target pairs ({num(flagged_total)} of {num(n_pairs)})</p>"),
        ('          <li><span>Delivery &amp; coordination</span><span class="kbar"><i style="width:59%"></i></span><b>59%</b></li>\n'
         '          <li><span>Competing for resources</span><span class="kbar"><i style="width:32%"></i></span><b>32%</b></li>\n'
         '          <li><span>Conflicting goals</span><span class="kbar"><i style="width:9%"></i></span><b>9%</b></li>', kind_rows),
        ("Of the 19 potential misalignments between the NDC and the NBSAP, 12 concern delivery and coordination and 7 compete for resources. This pair is 1 of the 7; the resource involved is land.",
         f"Of the {n_block_flagged} potential misalignments between the {short_b} and the {short_a}, {block_kinds}. "
         f"This pair is 1 of the {mech_block[pair['mechanism']]}{resource_clause}."),
        ("In Mongolia’s set, 5% of target pairs show potential misalignment, and 52% of those involve just 7 targets.",
         f"In Country X’s set, {flagged_share} of target pairs show potential misalignment, and {pct(conc['share'])} of those involve "
         f"{'just ' if conc['concentrated'] else ''}{conc['top']} targets."),
        ("A BER covers only the spending it reviews; every link to a target comes from the AI comparison. Available for Mongolia, Panama and Sri Lanka.",
         f"A BER covers only the spending it reviews; every link to a target comes from the AI comparison. Country X’s {budget} budget programmes are illustrative figures, adapted from a real review."),
        ("<span>Mongolia · Panama · Sri Lanka</span>", "<span>illustrative figures</span>"),
        ("Reported actions are the country’s own reporting, one view of implementation. Available for Mongolia and Panama; NR7 for Mongolia.",
         f"Reported actions are the country’s own reporting, one view of implementation. Country X’s {measures} reported measures are illustrative figures, adapted from a real report."),
        ("<span>Mongolia · Panama</span>", "<span>illustrative figures</span>"),
    ]
    new_page = swap(page, table, "English page")
    return new_page, new_scene


def concentration(c: Corpus) -> dict:
    """How few targets take part in half of the potential misalignments (computeTargetConcentration)."""
    by_target: dict[str, set] = {}
    keys = set()
    for r in c.alignment:
        if r["alignment"] != "flagged" or r["targetAId"] not in c.by_id or r["targetBId"] not in c.by_id:
            continue
        key = tuple(sorted((r["targetAId"], r["targetBId"])))
        keys.add(key)
        for t in key:
            by_target.setdefault(t, set()).add(key)
    covered: set = set()
    top = []
    for t, ks in sorted(by_target.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        if len(covered) / len(keys) >= 0.5:
            break
        covered |= ks
        top.append(t)
    return {"top": len(top), "share": len(covered) / len(keys), "concentrated": 0 < len(top) <= 0.2 * len(by_target)}


def visible(page: str) -> str:
    """The page without its style sheet (font names such as Georgia are not places)."""
    return re.sub(r"<style>.*?</style>", "", page, flags=re.S)


def main() -> None:
    page, scene = build()
    block = scene[scene.index(BEGIN): scene.index(END)]
    found = place_names(visible(page)) + place_names(block)
    if found:
        raise SystemExit(f"Country X's copy names real places: {sorted(set(found))}")
    OUT_PAGE.write_text(page, encoding="utf-8")
    SCENE.write_text(scene, encoding="utf-8")
    print(f"wrote {OUT_PAGE.relative_to(ROOT)} and the countryx data set in {SCENE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
