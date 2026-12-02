"""A country's recommendations in its page language: what is translated, what
is copied, what is refused, and the quote beside the report's translation."""

from __future__ import annotations

import asyncio
import copy
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

from translate_interventions import (  # noqa: E402
    TranslationRefused,
    glossary,
    prose_refs,
    skeleton,
    translate_list,
    violations,
)

SPENDING = {
    "id": "26ba7c0823a0",
    "contentHash": "f1ef762cf8ba",
    "kind": "funding_pathway",
    "area": "finance",
    "horizon": "now",
    "title": "Map how sustainable use targets are paid for",
    "intervention": "Map which budgets pay for the sustainable use targets.",
    "reasoning": "Sustainable use holds 38% of the targets but 14% of the reviewed spending for 2016-2024.",
    "checkFirst": "Which budgets outside the review pay for this work.",
    "evidence": [{"type": "areaSpending", "ids": ["spend:globe_9"]}],
    "confidence": "medium",
    "check": {"verdict": "partly", "unsupportedClaims": ["The lines are mostly general", "Five of 35 lines"]},
    "basis": {"type": "spending", "lens": "globe", "area": "globe_9", "areaName": "Sustainable use", "targets": 38},
}
QUOTED = {
    "id": "c23adc80231e",
    "contentHash": "aaaaaaaaaaaa",
    "kind": "policy_adjustment",
    "area": "alignment",
    "horizon": "now",
    "title": "Screen energy support",
    "intervention": "Screen support against criteria.",
    "reasoning": "NT16 states that subsidies remain.",
    "checkFirst": "Which subsidies remain.",
    "evidence": [{"type": "nationalTarget", "ids": ["NT16"]}],
    "confidence": "low",
    "check": {"verdict": "supported", "unsupportedClaims": []},
    "quote": {"row": "NT16", "text": "Harmful subsidies remain in place."},
}
FILE = {"schema": 1, "builtAt": "2026-12-01T12:00:00Z", "status": "ok", "options": [SPENDING, QUOTED]}


def fake(answer):
    """An `ask` that answers every call with `answer(call)` and records the calls."""
    seen: list[tuple[str, dict]] = []

    async def ask(calls, namespace):
        seen.extend((namespace, c) for c in calls)
        return [answer(c) for c in calls]

    ask.seen = seen
    return ask


def spanish(call):
    text = call["user"].split("\n\n", 1)[1].split("\n\nAn earlier translation", 1)[0]
    return "ES " + text


def mongolian(call):
    return "МН " + spanish(call)[3:]


def run(english, locale, ask, overlay=None):
    return asyncio.run(translate_list(english, locale, ask=ask, overlay=overlay))


def test_prose_refs_cover_the_four_fields_and_each_unsupported_claim():
    refs = prose_refs(copy.deepcopy(SPENDING))
    assert [loc for _c, _k, loc in refs] == [
        "title",
        "intervention",
        "reasoning",
        "checkFirst",
        "check.unsupportedClaims[0]",
        "check.unsupportedClaims[1]",
    ]


def test_translation_differs_from_english_in_prose_only():
    out, _report = run(FILE, "es", fake(spanish))
    assert skeleton(out) == skeleton(FILE)
    for a, b in zip(FILE["options"], out["options"]):
        assert (b["id"], b["contentHash"]) == (a["id"], a["contentHash"])
        assert b.get("basis") == a.get("basis")
        assert b["title"] == "ES " + a["title"]
    assert out["options"][0]["check"]["unsupportedClaims"] == ["ES The lines are mostly general", "ES Five of 35 lines"]
    # The English list is left as it was.
    assert FILE["options"][0]["title"] == "Map how sustainable use targets are paid for"


def test_glossary_names_areas_and_themes_as_the_brief_does():
    es, mn = glossary("es"), glossary("mn")
    assert es["globe_9"] == ("Sustainable use", "Uso sostenible")
    assert es["globe_5"] == ("Biodiversity planning and finance", "Planificación y financiación de la biodiversidad")
    assert mn["hr_access_justice"] == ("Access to justice", "Шүүх эрх зүйн хүртээмж")
    assert len(es) == 18 and len(mn) == 18


def test_only_the_block_names_a_text_uses_go_into_its_prompt():
    plain = {**QUOTED, "id": "plain0000001", "intervention": "Map restoration areas before works."}
    ask = fake(spanish)
    run({**FILE, "options": [SPENDING, plain]}, "es", ask)
    systems = {c["user"].split("\n\n", 1)[1]: c["system"] for _ns, c in ask.seen}
    named = systems[SPENDING["reasoning"]]
    assert named.endswith("use the name given, capitalised only where it begins a sentence: Sustainable use = uso sostenible.")
    assert "use the name given" not in systems[SPENDING["checkFirst"]]
    # An option resting on no block gets no names, whatever its words.
    assert "use the name given" not in systems["Map restoration areas before works."]


def test_violations():
    assert violations("Holds 38% of the targets.", "Tiene el 38 % de las metas.", "es")
    assert violations("A step.", "Un paso — o dos.", "es")
    assert violations("A possible misalignment.", "Un posible conflicto.", "es")
    assert violations("A possible misalignment.", "Болзошгүй зөрчилдөөн.", "mn")
    assert violations("A step.", "A step.", "es")
    assert violations("A step.", "A step in English.", "mn")
    assert violations("A step.", "", "es")
    assert violations("NP_10 and NP_9 meet.", "NP_10 y NP 9 coinciden.", "es") == ["the id 'NP_9' missing"]
    assert violations("Holds 38% of the targets in 2016-2024.", "Tiene el 38% de las metas en 2016-2024.", "es") == []
    assert violations("A possible misalignment.", "Болзошгүй үл нийцэл.", "mn") == []


def test_a_violating_text_is_asked_once_more_then_refused():
    with pytest.raises(TranslationRefused) as refused:
        run(FILE, "es", fake(lambda c: spanish(c) + " —"))
    assert "26ba7c0823a0.title" in str(refused.value)

    def dash_first(call):
        return spanish(call) + (" —" if "An earlier translation" not in call["user"] else "")

    ask = fake(dash_first)
    out, report = run(FILE, "es", ask)
    assert "—" not in json.dumps(out, ensure_ascii=False)
    assert {ns for ns, _c in ask.seen} == {"intervention_translation_v1_es", "intervention_translation_v1_es_retry"}
    assert report["retried"] == 10


def test_quote_translation_kept_only_word_for_word():
    overlay = {"NT16": "Хоёр дахь өгүүлбэр.  Хортой татаас хэвээр байна. Гурав дахь."}

    def answer(call):
        return "Хортой татаас хэвээр байна." if "PASSAGE" in call["user"] else mongolian(call)

    out, report = run(FILE, "mn", fake(answer), overlay)
    assert out["options"][1]["quote"] == {
        "row": "NT16",
        "text": "Harmful subsidies remain in place.",
        "translation": "Хортой татаас хэвээр байна.",
    }
    assert report["quotes"] == {"c23adc80231e": "kept"}

    def invented(call):
        return "Татаас байна." if "PASSAGE" in call["user"] else mongolian(call)

    out, report = run(FILE, "mn", fake(invented), overlay)
    assert "translation" not in out["options"][1]["quote"]
    assert report["quotes"] == {"c23adc80231e": "not word for word"}

    ask = fake(spanish)
    out, _report = run(FILE, "es", ask, None)
    assert out["options"][1]["quote"] == QUOTED["quote"]
    assert not any("PASSAGE" in c["user"] for _ns, c in ask.seen)


def test_a_quote_already_in_another_language_is_left_as_it_is():
    spanish_quote = {**QUOTED, "quote": {"row": "NT16", "text": "Los subsidios siguen.", "textEn": "Subsidies remain."}}
    ask = fake(mongolian)
    out, _report = run({**FILE, "options": [spanish_quote]}, "mn", ask, {"NT16": "Татаас хэвээр."})
    assert out["options"][0]["quote"] == spanish_quote["quote"]
    assert not any("PASSAGE" in c["user"] for _ns, c in ask.seen)
