"""The two evidence blocks the add call rests on (piece 2 of the 2 December plan).

Real-data tests read the five countries' files as the brief does; the rules
are tested on small tables.
"""

from __future__ import annotations

import json

import pytest

from src.config import DATA_DIR, resolve_out_dir
from src.intervention_blocks import (
    block_from_basis,
    coverage_basis,
    evidence_blocks,
    line_area,
    readings_of,
    spending_basis,
    widest_gap,
    with_blocks,
)
from src.intervention_evidence import (
    ID_TYPES,
    allowed_ids,
    build_evidence_index,
    render_cited,
    select_pack,
)


def _coverage(stem: str) -> dict | None:
    index = build_evidence_index(stem)
    classifications = json.loads((resolve_out_dir(stem) / "classifications.json").read_text())
    categories = json.loads((DATA_DIR / "categories.json").read_text())
    return coverage_basis(index, classifications, categories)


def test_the_two_new_evidence_types_are_citable_types():
    assert ID_TYPES[-2:] == ("areaSpending", "lensCoverage")


def test_country_x_spending_basis_is_the_briefs_widest_gap():
    basis = spending_basis(build_evidence_index("countryx"))
    assert basis is not None
    assert (basis["type"], basis["lens"], basis["area"], basis["areaName"]) == ("spending", "globe", "globe_9", "Sustainable use")
    assert (basis["targets"], basis["placed"]) == (93, 250)
    assert round(basis["targetShare"], 3) == 0.372
    assert round(basis["spendShare"], 3) == 0.021
    assert basis["years"] == [2020, 2021]


def test_a_country_without_a_review_has_no_spending_block():
    assert spending_basis(build_evidence_index("cote-divoire")) is None


def _row(area: str, targets: int, target_share: float, spend_share: float) -> dict:
    return {"id": area, "name": area.title(), "targets": targets, "targetShare": target_share, "spendShare": spend_share}


def test_widest_gap_skips_an_area_with_fewer_than_three_targets():
    rows = [_row("a", 2, 0.9, 0.0), _row("b", 3, 0.4, 0.1)]
    assert widest_gap(rows)["id"] == "b"


def test_widest_gap_ties_go_to_more_targets_then_the_name():
    assert widest_gap([_row("a", 3, 0.5, 0.2), _row("b", 4, 0.4, 0.1)])["id"] == "b"
    assert widest_gap([_row("zeta", 4, 0.5, 0.2), _row("alpha", 4, 0.5, 0.2)])["id"] == "alpha"


def test_widest_gap_without_a_positive_difference_is_none():
    assert widest_gap([_row("a", 5, 0.2, 0.2), _row("b", 5, 0.1, 0.4)]) is None


def test_a_line_takes_a_persons_call_then_the_reading_then_the_classification():
    readings = {"71405": {"code": "71405", "area": "globe_2"}, "71408": {"code": "71408", "area": None}}
    calls = {"71405": {"call": "change", "area": "globe_5"}, "71410": {"call": "none"}}
    assert line_area("71405", readings, calls, {}) == "globe_5"
    assert line_area("71410", readings, calls, {}) is None
    assert line_area("71408", readings, calls, {"BER_71408": "globe_1"}) is None
    # No readings file at all: the pipeline's primary classification of the line.
    assert line_area("71408", None, {}, {"BER_71408": "globe_1"}) == "globe_1"
    # A call on a line the file never read is not applied (parseBerAreas reads the file's lines only).
    assert line_area("99999", readings, {"99999": {"call": "change", "area": "globe_5"}}, {}) is None


def test_a_readings_file_without_lines_counts_as_none():
    assert readings_of({"lens": "globe"}) is None
    assert readings_of(None) is None
    assert readings_of({"lines": [{"code": "1", "area": "g"}, {"code": 2}]}) == {"1": {"code": "1", "area": "g"}}


def test_country_x_coverage_names_the_themes_no_target_engages():
    basis = _coverage("countryx")
    assert basis is not None
    assert (basis["type"], basis["lens"], basis["engaged"], basis["total"]) == ("coverage", "hr", 51, 250)
    assert len(basis["themes"]) == 9
    assert [t["name"] for t in basis["themes"] if t["targets"] == 0] == [
        "Access to justice",
        "Environmental Human Rights Defenders",
    ]


def test_no_coverage_block_where_every_theme_has_a_target():
    assert _coverage("panama") is None


@pytest.fixture(scope="module")
def countryx_pack() -> tuple[dict, dict, list[dict]]:
    index = build_evidence_index("countryx")
    blocks = evidence_blocks(index)
    return index, with_blocks(select_pack(index), blocks), blocks


def test_country_x_gets_both_blocks_in_the_handovers_shape(countryx_pack):
    _, _, blocks = countryx_pack
    assert [b["id"] for b in blocks] == ["spend:globe_9", "coverage:hr"]
    spend, cover = (b["text"].splitlines() for b in blocks)
    assert spend[0] == "THEMATIC AREA SPENDING [spend:globe_9] Sustainable use"
    assert spend[1].startswith("Rule: the thematic area with the widest difference")
    assert spend[3].startswith("Targets: 93 of the 250 targets placed in an area, 37%. By document: ")
    assert spend[4] == "Reviewed biodiversity spending, 2020-2021: 2% falls under this area."
    assert spend[-1].startswith("Scope of the review: it counts biodiversity-relevant budget lines only.")
    assert cover[0] == "HUMAN RIGHTS THEMES [coverage:hr]"
    assert "Targets engaging at least one theme: 51 of 250." in cover[3]
    assert cover[-1] == "Themes with no target: Access to justice; Environmental Human Rights Defenders."


def test_the_blocks_are_citable_and_sit_before_the_background(countryx_pack):
    _, pack, _ = countryx_pack
    allowed = allowed_ids(pack)
    assert allowed["areaSpending"] == {"spend:globe_9"}
    assert allowed["lensCoverage"] == {"coverage:hr"}
    kinds = [b["kind"] for b in pack["blocks"]]
    assert kinds.index("areaSpending") < kinds.index("context")


def test_the_check_call_reads_a_cited_block_in_full(countryx_pack):
    index, pack, blocks = countryx_pack
    text = render_cited(index, pack, {"areaSpending": ["spend:globe_9"]})
    assert blocks[0]["text"] in text
    assert blocks[1]["text"] not in text


def test_a_block_keeps_the_basis_it_was_written_from(countryx_pack):
    _, _, blocks = countryx_pack
    assert blocks[0]["basis"]["area"] == "globe_9"
    assert block_from_basis(blocks[1]["basis"], build_evidence_index("countryx"))["text"] == blocks[1]["text"]


# Piece 3 ended with no human rights lens on the spending table (Jonas, 2 December
# 2026); the block states the budget lines read under the themes as a fact.
@pytest.mark.parametrize(("stem", "line"), [
    # Counted over the lines the brief's spending table holds (spending in the
    # review's complete years), not every line read: 14 of Mongolia's 28, 92 of
    # Sri Lanka's 106.
    ("mongolia", "0 of the 14 reviewed budget lines engage a theme."),
    ("sri-lanka", "4 of the 92 reviewed budget lines engage a theme."),
])
def test_the_human_rights_block_states_how_many_budget_lines_engage_a_theme(stem, line):
    blocks = {b["id"]: b for b in evidence_blocks(build_evidence_index(stem))}
    text = blocks["coverage:hr"]["text"].splitlines()
    assert line in text
    assert text.index(line) == len(text) - 2  # before the themes with no target
    engaging, read = (int(w) for w in line.split()[0:4:3])
    assert blocks["coverage:hr"]["basis"]["budgetLines"] == {"engaging": engaging, "read": read}


def test_without_a_review_read_under_the_themes_the_block_states_no_count():
    block = {b["id"]: b for b in evidence_blocks(build_evidence_index("countryx"))}["coverage:hr"]
    assert "budget lines" not in block["text"]
    assert "budgetLines" not in block["basis"]
