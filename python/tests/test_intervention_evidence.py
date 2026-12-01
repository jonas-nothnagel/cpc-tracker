"""Evidence index and selection rules for policy intervention options.

One small corpus drives every test: documents A, B, C (6 targets each, so each
pair of documents holds 36 scored pairs) and D (2 targets, off by default).
Potential misalignments: A_1 with B_1..B_5, A_2 with B_1..B_4, A_3 with C_1 and
C_2, B_6 with C_6. That is 12 of 108 scored pairs in the default scope.
"""

from __future__ import annotations

import gzip
import json
import re
from pathlib import Path

import pytest

from src import intervention_evidence as ie

REPO = Path(__file__).resolve().parents[2]

FLAGGED = {
    ("A_1", "B_1"): ("goal_conflict", "fundamental", "high"),
    ("A_1", "B_2"): ("delivery_friction", "manageable", "medium"),
    ("A_1", "B_3"): ("delivery_friction", "manageable", "high"),
    ("A_1", "B_4"): ("resource_competition", "manageable", "medium"),
    ("A_1", "B_5"): ("resource_competition", "manageable", "medium"),
    ("A_2", "B_1"): ("delivery_friction", "manageable", "medium"),
    ("A_2", "B_2"): ("delivery_friction", "manageable", "medium"),
    ("A_2", "B_3"): ("delivery_friction", "manageable", "medium"),
    ("A_2", "B_4"): ("delivery_friction", "manageable", "medium"),
    ("A_3", "C_1"): ("resource_competition", "manageable", "medium"),
    ("A_3", "C_2"): ("resource_competition", "manageable", "medium"),
    ("B_6", "C_6"): ("delivery_friction", "manageable", "medium"),
}


def _targets() -> list[dict]:
    out = []
    for doc, n in (("A", 6), ("B", 6), ("C", 6), ("D", 2)):
        for i in range(1, n + 1):
            out.append({"id": f"{doc}_{i}", "text": f"Text of {doc} {i}.", "sourceDocument": doc, "sourceLabel": doc})
    return out


def _alignment(targets: list[dict]) -> list[dict]:
    rows = []
    for i, a in enumerate(targets):
        for b in targets[i + 1:]:
            if a["sourceDocument"] == b["sourceDocument"]:
                continue
            if "D" in (a["sourceDocument"], b["sourceDocument"]) and "A" not in (a["sourceDocument"], b["sourceDocument"]):
                continue
            key = (a["id"], b["id"])
            if key in FLAGGED:
                mechanism, manageability, confidence = FLAGGED[key]
                rows.append({
                    "targetAId": a["id"], "targetBId": b["id"], "alignment": "flagged",
                    "description": f"Reading of {a['id']} and {b['id']}.", "mechanism": mechanism,
                    "manageability": manageability, "confidence": confidence, "contestedResources": ["land"],
                })
            else:
                rows.append({"targetAId": a["id"], "targetBId": b["id"], "alignment": "medium", "description": "Fine."})
    # A pair inside one document and a pair with an unknown target: both ignored.
    rows.append({"targetAId": "A_1", "targetBId": "A_2", "alignment": "high", "description": "Same document."})
    rows.append({"targetAId": "A_1", "targetBId": "Z_9", "alignment": "flagged", "description": "Unknown."})
    return rows


@pytest.fixture
def corpus(tmp_path: Path) -> dict:
    data, out = tmp_path / "data", tmp_path / "out"
    (data / "external").mkdir(parents=True)
    out.mkdir()
    targets = _targets()
    (data / "demo-targets.json").write_text(json.dumps(targets))
    (data / "demo-country-config.json").write_text(json.dumps({
        "documentTypes": [
            {"id": "A", "shortLabel": "Alpha", "fullLabel": "Alpha Land Policy (Decree 1, 2020)"},
            {"id": "B", "shortLabel": "Beta"},
            {"id": "C", "shortLabel": "Gamma", "mediumLabel": "Gamma Plan",
             "fullLabel": "The Gamma National Programme for Water, Land, Forests and Everything Else Besides"},
            {"id": "D", "shortLabel": "Delta"},
            {"id": "BTR", "shortLabel": "BTR Action"},
        ],
        "defaultHiddenDocTypes": [], "secondaryDocTypes": ["D"],
    }))
    (data / "categories.json").write_text(json.dumps({
        "globe_categories": [{"id": "g1", "name": "Protected areas"}, {"id": "g2", "name": "Sustainable use"}],
    }))
    (data / "external" / "nr7_dem.json").write_text(json.dumps({
        "country": "Demo", "source": {"name": "7th National Report"},
        "progressItems": [
            {"targetId": "NT01", "targetText": "National target one.", "progressStatus": "limited",
             "levelOfProgress": "Progress towards target but at an insufficient rate",
             "keyChallengesSummary": "Capacity is thin.", "nbsapTargetId": "B_1"},
            {"targetId": "NT02", "targetText": "National target two.", "progressStatus": "on_track",
             "levelOfProgress": "On track to achieve target", "keyChallengesSummary": "None.", "nbsapTargetId": "B_2"},
            {"targetId": "NT03", "targetText": "National target three.", "progressStatus": "no_progress",
             "levelOfProgress": "No significant change", "keyChallengesSummary": "No data.", "nbsapTargetId": "C_3"},
            {"targetId": "NT04", "targetText": "National target four.", "progressStatus": "limited",
             "levelOfProgress": "Insufficient", "keyChallengesSummary": "Unlinked.", "nbsapTargetId": "Z_9"},
        ],
    }))
    # An overlay beside the report must not be mistaken for it.
    (data / "external" / "nr7_dem.mn.json").write_text(json.dumps({"country": "Demo"}))
    (out / "alignment.json").write_text(json.dumps(_alignment(targets)))
    g1 = {"A_1", "A_2", "A_3"}
    (out / "classifications.json").write_text(json.dumps([
        {"targetId": t["id"], "categoryId": "g1" if t["id"] in g1 else "g2", "taxonomyType": "globe", "isPrimary": True}
        for t in targets
    ] + [{"targetId": "A_1", "categoryId": "g2", "taxonomyType": "globe", "isPrimary": False}]))
    (out / "measure_pseudo_targets.json").write_text(json.dumps([
        {"id": f"BTR_{i}", "sourceLabel": f"Action {i}", "measureStatus": "Adopted"} for i in range(1, 9)
    ]))
    (out / "measure_alignment.json").write_text(json.dumps(
        [{"targetAId": "A_1", "targetBId": "BTR_1", "alignment": "flagged", "description": "Action reading."}]
        + [{"targetAId": "A_1", "targetBId": f"BTR_{i}", "alignment": "high", "description": "Strong."} for i in range(2, 9)]
        + [{"targetAId": "B_1", "targetBId": "BTR_1", "alignment": "medium", "description": "Dropped."}]
    ))
    (out / "budget_pseudo_targets.json").write_text(json.dumps([{"id": "BER_1", "sourceLabel": "101 Forests", "lineKind": "programme"}]))
    (out / "budget_alignment.json").write_text(json.dumps([
        {"targetAId": "A_2", "targetBId": "BER_1", "alignment": "high", "description": "Strong."},
    ]))
    (out / "doc_pair_synthesis.json").write_text(json.dumps([
        {"doc_a": "A", "doc_b": "B", "synthesis": {"storyline_name": "Land", "reinforce": "Both protect.", "clash": "Land use.", "coordination_hint": "Joint review."}},
        {"doc_a": "B", "doc_b": "C", "synthesis": None},
    ]))
    (out / "corpus_themes.json").write_text(json.dumps({"storylines": [{"name": "Land pressure", "type": "friction", "description": "Recurring."}]}))
    with gzip.open(out / "contracts.json.gz", "wt") as fh:
        json.dump({"faultline": [
            {"contract": "c1", "pairs": [["A_1", "B_1"]]},
            {"contract": "c2", "pairs": [["B_1", "A_1"], ["A_2", "B_2"]]},
        ]}, fh)
    return {"data": data, "out": out, "index": ie.build_evidence_index("demo", data_dir=data, out_dir=out)}


# ---------------------------------------------------------------------------
# Index
# ---------------------------------------------------------------------------


def test_pair_id_is_the_feedback_anchor():
    assert ie.pair_id("B_1", "A_1") == "A_1__B_1"


def test_index_keeps_scored_pairs_between_documents_only(corpus):
    index = corpus["index"]
    assert len(index["pairs"]) == 36 * 3 + 12
    assert not any(a.split("_")[0] == b.split("_")[0] for a, b, _ in index["pairs"])
    assert "A_1__Z_9" not in index["flagged"]


def test_index_flagged_rows_keep_the_reading(corpus):
    row = corpus["index"]["flagged"]["A_1__B_1"]
    assert row == {
        "a": "A_1", "b": "B_1", "mechanism": "goal_conflict", "manageability": "fundamental",
        "confidence": "high", "description": "Reading of A_1 and B_1.", "contestedResources": ["land"],
    }
    assert len(corpus["index"]["flagged"]) == 12


def test_index_documents_follow_the_config_and_its_default(corpus):
    index = corpus["index"]
    # Each with the name the brief writes in running text (briefDocName in
    # src/lib/brief/source.ts): the full label without its trailing
    # parenthetical, the medium label when that runs long, else the code.
    assert index["documents"] == [
        {"id": "A", "label": "Alpha", "name": "Alpha Land Policy"}, {"id": "B", "label": "Beta", "name": "Beta"},
        {"id": "C", "label": "Gamma", "name": "Gamma Plan"}, {"id": "D", "label": "Delta", "name": "Delta"},
    ]
    assert index["defaultHidden"] == ["D"]


def test_default_hidden_joins_both_lists():
    assert ie.default_hidden({"defaultHiddenDocTypes": ["X"], "secondaryDocTypes": ["Y"]}) == {"X", "Y"}
    assert ie.default_hidden({}) == set()


def test_index_layers_keep_strong_and_potentially_misaligned_readings(corpus):
    layers = corpus["index"]["layers"]
    assert [r["level"] for r in layers["action"]["readings"]].count("flagged") == 1
    assert len(layers["action"]["readings"]) == 8  # the medium reading is dropped
    flagged = next(r for r in layers["action"]["readings"] if r["level"] == "flagged")
    assert flagged == {"target": "A_1", "item": "BTR_1", "level": "flagged", "description": "Action reading."}
    assert all("description" not in r for r in layers["action"]["readings"] if r["level"] == "high")
    assert layers["action"]["items"]["BTR_2"] == {"label": "Action 2", "status": "Adopted"}
    assert layers["budget"]["items"]["BER_1"] == {"label": "101 Forests", "kind": "programme"}


def test_index_national_report_links_rows_to_known_targets(corpus):
    rows = {r["id"]: r for r in corpus["index"]["nationalReport"]["rows"]}
    assert rows["NT01"]["target"] == "B_1" and rows["NT01"]["rating"] == "limited"
    assert rows["NT01"]["challenges"] == "Capacity is thin."
    assert rows["NT04"]["target"] is None


def test_index_counts_contracts_serving_both_targets(corpus):
    assert corpus["index"]["contractsBoth"] == {"A_1__B_1": 2, "A_2__B_2": 1}


def test_index_context_holds_ai_summaries(corpus):
    context = corpus["index"]["context"]
    assert context["docPairs"] == [{"a": "A", "b": "B", "storyline": "Land", "reinforce": "Both protect.", "clash": "Land use.", "hint": "Joint review."}]
    assert context["themes"] == [{"name": "Land pressure", "type": "friction", "description": "Recurring."}]


def test_index_leaves_out_a_document_the_tool_excludes(corpus):
    # excludedDocTypes strips a document from the app altogether (Panama's
    # REDD+ concept note): nothing of it may reach an evidence pack either.
    config_path = corpus["data"] / "demo-country-config.json"
    config = json.loads(config_path.read_text())
    config["excludedDocTypes"] = ["C"]
    config_path.write_text(json.dumps(config))
    index = ie.build_evidence_index("demo", data_dir=corpus["data"], out_dir=corpus["out"])
    assert [d["id"] for d in index["documents"]] == ["A", "B", "D"]
    assert not [t for t in index["targets"] if t.startswith("C_")]
    assert not [p for p in index["pairs"] if p[0].startswith("C_") or p[1].startswith("C_")]
    assert not [pid for pid in index["flagged"] if "C_" in pid]
    assert all(row["target"] is None or not row["target"].startswith("C_") for row in index["nationalReport"]["rows"])
    assert index["evidenceHash"] != corpus["index"]["evidenceHash"]
    assert "C_" not in ie.render_pack(ie.select_pack(index))


def test_index_of_a_coherence_only_country(tmp_path: Path):
    data, out = tmp_path / "data", tmp_path / "out"
    data.mkdir()
    out.mkdir()
    targets = [t for t in _targets() if t["sourceDocument"] in ("A", "B")]
    (data / "solo-targets.json").write_text(json.dumps(targets))
    (out / "alignment.json").write_text(json.dumps(_alignment(targets)))
    index = ie.build_evidence_index("solo", data_dir=data, out_dir=out)
    assert index["layers"] == {"action": {"items": {}, "readings": []}, "budget": {"items": {}, "readings": []}}
    assert index["nationalReport"] == {"source": None, "rows": []}
    assert index["contractsBoth"] == {} and index["lenses"] == {}
    pack = ie.select_pack(index)
    text = ie.render_pack(pack)
    assert "Reported actions" not in text and "National report" not in text and "THEMATIC AREA" not in text
    assert pack["status"] == "ok"


def test_evidence_hash_is_stable_and_follows_the_inputs(corpus):
    again = ie.build_evidence_index("demo", data_dir=corpus["data"], out_dir=corpus["out"])
    assert again["evidenceHash"] == corpus["index"]["evidenceHash"]
    rows = json.loads((corpus["out"] / "alignment.json").read_text())
    rows[0]["alignment"] = "high"
    (corpus["out"] / "alignment.json").write_text(json.dumps(rows))
    changed = ie.build_evidence_index("demo", data_dir=corpus["data"], out_dir=corpus["out"])
    assert changed["evidenceHash"] != corpus["index"]["evidenceHash"]


def test_write_evidence_index_sits_beside_the_alignment(corpus):
    path = ie.write_evidence_index("demo", data_dir=corpus["data"], out_dir=corpus["out"])
    assert path == corpus["out"] / "intervention_evidence.json"
    assert json.loads(path.read_text())["evidenceHash"] == corpus["index"]["evidenceHash"]


# ---------------------------------------------------------------------------
# Selection rules
# ---------------------------------------------------------------------------


def _seeds(pack: dict, kind: str) -> list[str]:
    return [s["id"] for s in pack["seeds"] if s["type"] == kind]


def test_constants_mirror_the_brief():
    from src.synthesize_corpus import GREEDY_COVER_SHARE

    compute = (REPO / "src/lib/brief/compute.ts").read_text()
    # The draft's seed is wider than the brief's headline rule (2026-12-01).
    assert GREEDY_COVER_SHARE == 0.5 and ie.COVER_SHARE == 0.8
    assert f"MIN_PAIR_COMPARISONS = {ie.MIN_COMPARISONS};" in compute
    assert f"MIN_AREA_COMPARISONS = {ie.MIN_COMPARISONS};" in compute
    messages = (REPO / "messages/en.json").read_text()
    for key, label in {**ie.MECHANISM_LABELS, **ie.MANAGEABILITY_LABELS}.items():
        assert f'"{key}": "{label}"' in messages


def test_r0_default_scope_leaves_out_documents_off_by_default(corpus):
    pack = ie.select_pack(corpus["index"])
    assert pack["scope"]["docs"] == ["A", "B", "C"]
    assert pack["totals"] == {"targets": 18, "scored": 108, "flagged": 12, "share": 12 / 108}


def test_r0_a_named_selection_scopes_the_pairs(corpus):
    pack = ie.select_pack(corpus["index"], docs=["A", "C"])
    assert pack["totals"]["scored"] == 36 and pack["totals"]["flagged"] == 2
    with pytest.raises(ValueError, match="Q"):
        ie.select_pack(corpus["index"], docs=["A", "Q"])


def test_r1_seed_targets_are_the_smallest_set_covering_the_seed_share(corpus, monkeypatch):
    from src.synthesize_corpus import build_evidence_tables

    # 80% since 2026-12-01: one target more than the brief's headline rule here.
    assert _seeds(ie.select_pack(corpus["index"]), "target") == ["A_1", "A_2", "A_3"]
    # At the brief's own share the seeds are its headline targets, in its order.
    monkeypatch.setattr(ie, "COVER_SHARE", 0.5)
    pack = ie.select_pack(corpus["index"])
    assert _seeds(pack, "target") == ["A_1", "A_2"]
    targets = [t for t in _targets() if t["sourceDocument"] != "D"]
    table = build_evidence_tables(targets, _alignment(targets)[:-2], [])
    assert _seeds(pack, "target") == [row["id"] for row in table["greedy_cover"]["targets"]]


def test_r2_document_pairs_need_thirty_pairs_and_a_share_above_the_scope(corpus):
    pack = ie.select_pack(corpus["index"])
    assert _seeds(pack, "docPair") == ["A<->B"]
    seed = next(s for s in pack["seeds"] if s["type"] == "docPair")
    assert (seed["flagged"], seed["scored"], seed["share"]) == (9, 36, 0.25)
    with_d = ie.select_pack(corpus["index"], docs=["A", "B", "C", "D"])
    assert "A<->D" not in _seeds(with_d, "docPair")  # 12 scored pairs


def test_r2_areas_use_the_primary_area_of_the_lens(corpus):
    pack = ie.select_pack(corpus["index"])
    assert pack["scope"]["lens"] == "globe"
    assert _seeds(pack, "area") == ["globe:g1"]
    seed = next(s for s in pack["seeds"] if s["type"] == "area")
    assert (seed["flagged"], seed["scored"]) == (11, 36)
    with pytest.raises(ValueError, match="sector"):
        ie.select_pack(corpus["index"], lens="sector")


def test_r3_one_pair_per_partner_document_and_kind(corpus):
    pack = ie.select_pack(corpus["index"])
    block = next(b for b in pack["blocks"] if b["id"] == "A_1")
    # goal: the only one; delivery: high confidence wins; resources: a tie, the lower id.
    assert block["pairs"] == ["A_1__B_1", "A_1__B_3", "A_1__B_4"]
    second = next(b for b in pack["blocks"] if b["id"] == "A_2")
    assert second["pairs"] == ["A_2__B_1"]


def test_r4_layers_and_report_rows_attach_to_the_targets_shown(corpus):
    pack = ie.select_pack(corpus["index"])
    text = next(b for b in pack["blocks"] if b["id"] == "A_1")["text"]
    assert "[A_1__BTR_1]" in text and "Action reading." in text
    assert "7 strongly matching" in text
    shown = re.search(r"first (\d+) by id: (.*)\)", text)
    assert shown and int(shown.group(1)) == ie.NAMES_PER_LAYER and "BTR_7" not in shown.group(2)
    assert "[NT01]" in text and "Capacity is thin." in text
    assert "Public contracts serving both targets: 2" in text
    assert "A_1__BTR_1" in pack["citable"]["pair"]


def test_r4_report_rows_behind_schedule_for_targets_not_shown(corpus):
    pack = ie.select_pack(corpus["index"])
    ids = [b["id"] for b in pack["blocks"] if b["kind"] == "nationalTarget"]
    assert ids == ["NT03"]  # NT02 is on track, NT04 has no target in scope, NT01 sits with B_1
    assert set(pack["citable"]["nationalTarget"]) == {"NT01", "NT03"}


def test_r5_the_budget_drops_whole_blocks_from_the_end(corpus):
    full = ie.select_pack(corpus["index"])
    assert full["truncated"] == [] and full["chars"] == len(ie.render_pack(full))
    first = next(b for b in full["blocks"] if b["id"] == "A_1")
    header = len(ie.render_pack({**full, "blocks": []}))
    tight = ie.select_pack(corpus["index"], char_budget=header + len(first["text"]) + 10)
    assert [b["id"] for b in tight["blocks"]] == ["A_1"]
    assert tight["truncated"][0] == "A_2" and "context" in tight["truncated"]
    assert first["text"] in ie.render_pack(tight)
    assert _seeds(tight, "target") == ["A_1"]


def test_focus_document_pair(corpus):
    pack = ie.select_pack(corpus["index"], focus={"type": "docPair", "a": "C", "b": "A"})
    assert pack["totals"]["scored"] == 36 and pack["totals"]["flagged"] == 2
    assert _seeds(pack, "target") == ["A_3"] and _seeds(pack, "docPair") == []
    with pytest.raises(ValueError, match="D"):
        ie.select_pack(corpus["index"], focus={"type": "docPair", "a": "A", "b": "D"})


def test_focus_area(corpus):
    pack = ie.select_pack(corpus["index"], focus={"type": "area", "id": "g1"})
    assert pack["totals"]["scored"] == 36 and pack["totals"]["flagged"] == 11
    assert _seeds(pack, "area") == []
    with pytest.raises(ValueError, match="g9"):
        ie.select_pack(corpus["index"], focus={"type": "area", "id": "g9"})


def test_focus_target(corpus):
    pack = ie.select_pack(corpus["index"], focus={"type": "target", "id": "B_1"})
    assert pack["totals"]["scored"] == 12 and pack["totals"]["flagged"] == 2
    assert [s["id"] for s in pack["seeds"]] == ["B_1"]
    with pytest.raises(ValueError, match="D_1"):
        ie.select_pack(corpus["index"], focus={"type": "target", "id": "D_1"})


def test_a_scope_without_potential_misalignment_is_empty_not_an_error(corpus):
    pack = ie.select_pack(corpus["index"], focus={"type": "target", "id": "C_4"})
    assert pack["status"] == "empty" and pack["seeds"] == []
    assert ie.allowed_ids(pack)["pair"] == set()


def test_every_bracketed_id_in_the_pack_is_citable_and_nothing_else(corpus):
    pack = ie.select_pack(corpus["index"])
    printed = set(re.findall(r"\[([^\]]+)\]", ie.render_pack(pack)))
    allowed = set().union(*ie.allowed_ids(pack).values())
    assert printed == allowed
    assert {"A<->B"} == ie.allowed_ids(pack)["docPair"] and {"globe:g1"} == ie.allowed_ids(pack)["area"]


def test_context_is_labelled_background_and_not_citable(corpus):
    pack = ie.select_pack(corpus["index"])
    context = next(b for b in pack["blocks"] if b["kind"] == "context")
    assert "not citable" in context["text"] and "Joint review." in context["text"] and "Land pressure" in context["text"]


def test_r4_potentially_misaligned_readings_in_full_are_bounded_too(corpus):
    rows = json.loads((corpus["out"] / "measure_alignment.json").read_text())
    for row in rows:
        if row["targetAId"] == "A_1":
            row["alignment"], row["description"] = "flagged", "Action reading."
    (corpus["out"] / "measure_alignment.json").write_text(json.dumps(rows))
    index = ie.build_evidence_index("demo", data_dir=corpus["data"], out_dir=corpus["out"])
    pack = ie.select_pack(index)
    text = next(b for b in pack["blocks"] if b["id"] == "A_1")["text"]
    assert f"8 potential misalignments (first {ie.NAMES_PER_LAYER} by id shown in full), 0 strongly matching." in text
    shown = [p for p in pack["citable"]["pair"] if "BTR_" in p]
    assert shown == [f"A_1__BTR_{i}" for i in range(1, ie.NAMES_PER_LAYER + 1)]


def test_a_synthesised_target_text_is_marked_where_it_is_first_shown(corpus):
    targets = json.loads((corpus["data"] / "demo-targets.json").read_text())
    next(t for t in targets if t["id"] == "A_1")["textCleanup"] = "synthesis"
    next(t for t in targets if t["id"] == "A_2")["textCleanup"] = "verbatim"
    (corpus["data"] / "demo-targets.json").write_text(json.dumps(targets))
    index = ie.build_evidence_index("demo", data_dir=corpus["data"], out_dir=corpus["out"])
    assert index["targets"]["A_1"]["wording"] == "synthesis" and "wording" not in index["targets"]["A_2"]
    text = ie.render_pack(ie.select_pack(index))
    assert f'[A_1] (Alpha): "Text of A 1." ({ie.WORDING_NOTE})' in text
    assert text.count(ie.WORDING_NOTE) == 1


def test_r4_strongly_matching_lines_and_actions_shown_by_name_are_citable(corpus):
    pack = ie.select_pack(corpus["index"])
    cited = pack["citable"]["pair"]
    assert [p for p in cited if "BTR_" in p] == ["A_1__BTR_2", "A_1__BTR_3", "A_1__BTR_4", "A_1__BTR_5", "A_1__BTR_6", "A_1__BTR_1"]
    assert "A_2__BER_1" in cited
    text = next(b for b in pack["blocks"] if b["id"] == "A_2")["text"]
    assert 'Budget lines read against [A_2]: 0 potential misalignments, 1 strongly matching ([A_2__BER_1] "101 Forests").' in text


# ---------------------------------------------------------------------------
# The evidence one option cites, as the check call reads it
# ---------------------------------------------------------------------------


def test_cited_evidence_shows_a_pair_in_full_with_both_targets(corpus):
    pack = ie.select_pack(corpus["index"])
    text = ie.render_cited(corpus["index"], pack, {"pair": ["A_1__B_1"]})
    assert text.startswith(ie.render_pack({**pack, "blocks": []}))
    assert '[A_1] (Alpha): "Text of A 1."' in text and '[B_1] (Beta): "Text of B 1."' in text
    assert "Kind: Conflicting goals. Level: Design-level. AI confidence: high. Contested: land." in text
    assert "AI reading: Reading of A_1 and B_1." in text
    assert "Public contracts serving both targets: 2." in text
    # Only what the option cites: no other pair, no background.
    assert "A_1__B_3" not in text and "BACKGROUND" not in text and "Land pressure" not in text


def test_cited_evidence_shows_layer_readings_by_their_level(corpus):
    pack = ie.select_pack(corpus["index"])
    text = ie.render_cited(corpus["index"], pack, {"pair": ["A_1__BTR_1", "A_1__BTR_2", "A_2__BER_1"]})
    assert (
        '[A_1__BTR_1] Reported action BTR_1 "Action 1" read against [A_1]: potential misalignment. '
        "AI reading: Action reading."
    ) in text
    assert '[A_1__BTR_2] Reported action BTR_2 "Action 2" read against [A_1]: strongly matching.' in text
    assert '[A_2__BER_1] Budget line BER_1 "101 Forests" read against [A_2]: strongly matching.' in text
    assert '[A_2] (Alpha): "Text of A 2."' in text


def test_cited_evidence_gives_a_seed_its_counts_and_a_report_row_its_text(corpus):
    pack = ie.select_pack(corpus["index"])
    text = ie.render_cited(
        corpus["index"], pack, {"docPair": ["A<->B"], "area": ["globe:g1"], "nationalTarget": ["NT01"], "target": ["C_3"]}
    )
    assert "[A<->B] Alpha and Beta. Potential misalignments: 9 of 36 scored pairs (25.0%)." in text
    assert "[globe:g1] Protected areas. Potential misalignments: 11 of 36 scored pairs (30.6%)." in text
    assert "National report [NT01] for [B_1]: rated limited" in text and "Capacity is thin." in text
    assert '[B_1] (Beta): "Text of B 1."' in text and '[C_3] (Gamma): "Text of C 3."' in text


def test_cited_evidence_gives_a_seed_target_the_counts_the_pack_printed(corpus):
    # The draft reads these counts in the seed's block; the check has to see them too.
    pack = ie.select_pack(corpus["index"])
    block = next(b for b in pack["blocks"] if b["id"] == "A_1")["text"]
    counts = "Potential misalignments: 5 of 12 scored pairs (41.7%). By partner document: Beta 5."
    assert counts in block
    text = ie.render_cited(corpus["index"], pack, {"pair": ["A_1__B_1"]})
    assert f'[A_1] (Alpha): "Text of A 1."\n  Seed target. {counts}' in text
    assert text.count("Seed target.") == 1  # B_1 is not a seed


def test_cited_evidence_says_which_cited_pairs_sit_in_a_cited_document_pair_or_area(corpus):
    pack = ie.select_pack(corpus["index"])
    text = ie.render_cited(
        corpus["index"], pack, {"pair": ["A_1__B_1", "A_1__BTR_1"], "docPair": ["A<->B"], "area": ["globe:g1"]}
    )
    assert "[A<->B] Alpha and Beta. Potential misalignments: 9 of 36 scored pairs (25.0%). Cited pairs here: [A_1__B_1]." in text
    assert "(30.6%). Cited pairs here: [A_1__B_1]." in text
    alone = ie.render_cited(corpus["index"], pack, {"docPair": ["A<->B"]})
    assert "Cited pairs here" not in alone


def test_cited_evidence_marks_synthesised_wording_and_skips_ids_outside_the_pack(corpus):
    index = json.loads(json.dumps(corpus["index"]))
    index["targets"]["A_1"]["wording"] = ie.SYNTHESIS
    pack = ie.select_pack(index)
    text = ie.render_cited(index, pack, {"pair": ["A_1__B_1", "X_1__Y_1", "A_3__C_2"], "target": ["Z_9"]})
    assert f'[A_1] (Alpha): "Text of A 1." ({ie.WORDING_NOTE})' in text
    # A_3__C_2 is a real potential misalignment, but the pack never printed it.
    assert "X_1__Y_1" not in text and "Z_9" not in text and "A_3__C_2" not in text


def test_the_pack_names_each_document_in_scope(corpus):
    header = ie.render_pack({**ie.select_pack(corpus["index"]), "blocks": []})
    assert "DOCUMENTS IN SCOPE (code: name)\n- Alpha: Alpha Land Policy\n- Beta: Beta\n- Gamma: Gamma Plan" in header


def test_an_index_written_before_names_falls_back_to_the_code(corpus):
    index = corpus["index"]
    for d in index["documents"]:
        d.pop("name")
    header = ie.render_pack({**ie.select_pack(index), "blocks": []})
    assert "- Alpha: Alpha\n" in header


def test_a_translated_report_carries_its_english_beside_the_original(corpus):
    # A report written in another language has an English overlay for display
    # (nr7_{iso}.en.json, a machine translation); its key challenges travel
    # with the row and the pack prints them, labelled, beside the original.
    (corpus["data"] / "external" / "nr7_dem.en.json").write_text(json.dumps({
        "_meta": {"note": "Machine translation for display only."},
        "targets": {"NT03": {"challenges": "There  are no data.", "progress": "Unused."}},
    }))
    index = ie.build_evidence_index("demo", data_dir=corpus["data"], out_dir=corpus["out"])
    rows = {r["id"]: r for r in index["nationalReport"]["rows"]}
    assert rows["NT03"]["challenges"] == "No data." and rows["NT03"]["challengesEn"] == "There are no data."
    assert "challengesEn" not in rows["NT01"]
    text = ie.render_pack(ie.select_pack(index))
    assert "Key challenges as reported: No data. Key challenges in English (machine translation): There are no data." in text
