"""Country X's "How the analysis works": generated from its results, guarded by Mongolia's."""

from __future__ import annotations

import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "methodology-i18n"))

import build_countryx as b  # noqa: E402

PAGE = ROOT / "public" / "methodology-experience.countryx.html"
SCENE = ROOT / "public" / "methodology-scene.js"


def block() -> dict:
    return b.embedded(SCENE.read_text(encoding="utf-8"), "countryx")


def test_the_rules_reproduce_mongolias_page():
    scene = SCENE.read_text(encoding="utf-8")
    shown, got = b.embedded(scene, "mongolia"), b.figures("mongolia")
    assert len(got["ratings"]) == 13404
    for key in b.PROVEN:
        assert b.pick(got, key) == b.pick(shown, key), key
    b.mongolia_guard(scene)


def test_the_guard_stops_on_a_changed_rating():
    scene = SCENE.read_text(encoding="utf-8")
    shown = b.embedded(scene, "mongolia")["ratings"]
    changed = scene.replace(shown, ("m" if shown[0] != "m" else "h") + shown[1:], 1)
    try:
        b.mongolia_guard(changed)
    except SystemExit as stop:
        assert "ratings" in str(stop)
    else:
        raise AssertionError("the guard let a changed rating through")


def test_country_x_figures_match_its_files():
    data = b.figures("countryx")
    assert data["docCounts"] == [106, 36, 29, 22, 16, 41]
    assert len(data["ratings"]) == 23353
    assert data["tones"] == [12522, 10337, 273, 221]
    assert data["exA"] == [3, 0]
    assert data["budget"] == 13 and data["measures"] == 39
    # The themes as the brief counts them: aligned themes overlap, none are left out.
    assert data["themesAligned"] == [7581, 5539, 2989]
    assert data["themesApart"] == [219, 48, 6]
    shown = block()
    for key in ("docCounts", "perTarget", "measure", "globe", "tones", "themesAligned", "themesApart", "ratings", "exA", "exB"):
        assert shown[key] == data[key], key


def test_the_example_pair_is_word_for_word():
    targets = {t["id"]: t for t in json.loads((ROOT / "python/data/countryx-targets.json").read_text())}
    words = block()["words"]
    assert words["exA"]["text"] == targets["NBSAP_1"]["text"]
    assert words["exB"]["text"] == targets["NDC_76"]["text"]
    assert (words["exA"]["label"], words["exB"]["label"]) == ("Target 1", "Infrastructure 7")
    decomposition = json.loads((ROOT / "python/output/countryx/decompositions.json").read_text())
    goal = json.loads("{" + decomposition["NBSAP_1"] + "}")["Goal/Purpose"]
    assert words["parts"][0] == ["Goal", goal, json.loads("{" + decomposition["NDC_76"] + "}")["Goal/Purpose"]]
    rows = json.loads((ROOT / "python/output/countryx/alignment.json").read_text())
    pair = next(r for r in rows if {r["targetAId"], r["targetBId"]} == {"NBSAP_1", "NDC_76"})
    page = PAGE.read_text(encoding="utf-8")
    assert html.escape(b.first_sentence(pair["description"]), quote=False) in page
    assert "Delivery &amp; coordination</span>" in page


def test_generated_files_are_current():
    page, scene = b.build(ROOT)
    assert page == PAGE.read_text(encoding="utf-8"), "run scripts/methodology-i18n/build_countryx.py"
    assert scene == SCENE.read_text(encoding="utf-8"), "run scripts/methodology-i18n/build_countryx.py"


def test_the_page_leads_only_back_to_the_brief():
    page = PAGE.read_text(encoding="utf-8")
    assert re.findall(r'href="([^"]+)"', page) == ["/countryx/brief"]
    assert 'data-example="countryx"' in page
    assert "methodology-brief" not in page


def test_reader_text_keeps_the_house_rules():
    page = b.visible(PAGE.read_text(encoding="utf-8"))
    # The quoted prompts and code name the pipeline's stored value ("flagged"),
    # as on the English page; the rest is the reader's text.
    text = re.sub(r'<div class="ptext">.*?</div>|<code>[^<]*</code>', "", page, flags=re.S)
    assert "—" not in page
    assert not re.search(r"\b(tension|contradiction)", text, re.I)
    assert not re.search(r"\bflagged\b", text, re.I)
    assert "—" not in json.dumps(block()["words"], ensure_ascii=False)
