"""The generator of policy intervention options, with the model replaced by a stand-in.

The corpus is the one of test_intervention_evidence.py. Its default pack lets an
option cite the pairs A_1__B_1 (two public contracts serve both targets),
A_1__B_3, A_1__B_4 and A_2__B_1, the reported actions A_1__BTR_1..6, the budget
line A_2__BER_1, the document pair A<->B, the area globe:g1 and the national
report rows NT01 and NT03.
"""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from src import intervention_evidence as ie
from src import intervention_prompts as ip
from src import synthesize_interventions as si
from tests.test_intervention_evidence import corpus  # noqa: F401  (a fixture)

SUPPORTED = {"verdict": "supported", "unsupported_claims": [], "names_actor": False, "money_claim": False, "rewords_target": False}
NOW = "2026-11-20T12:00:00Z"


@pytest.fixture(autouse=True)
def cleared_prompts(monkeypatch):
    """The generator runs only on cleared prompts; these tests stand in for a model."""
    monkeypatch.setattr(ip, "PROMPTS_REVIEWED", True)


def option(title: str, kind: str = "coordination", pairs: tuple[str, ...] = ("A_1__B_1",), **over) -> dict:
    base = {
        "kind": kind,
        "horizon": "now",
        "title": title,
        "intervention": "The two planning processes could agree shared siting criteria. The change would sit in the planning process.",
        "reasoning": "Both targets claim the same land.",
        "check_first": "Whether both targets apply to the same land.",
        "report_quote": {"row": "", "text": "", "text_en": ""},
        "evidence": [{"type": "pair", "ids": list(pairs)}] if pairs else [],
        "confidence": "medium",
    }
    return {**base, **over}


def five() -> list[dict]:
    return [
        option("Explore shared siting criteria"),
        option("Consider the timing of the Beta measure", "policy_adjustment", ("A_1__B_3",)),
        option("Explore how the action is sequenced", "implementation_pathway", ("A_1__BTR_1",)),
        option("Review the forest line against the target", "funding_pathway", ("A_2__BER_1",)),
        option(
            "Explore how the national target is reported", "implementation_pathway", (),
            evidence=[{"type": "nationalTarget", "ids": ["NT03"]}],
        ),
    ]


class FakeCall:
    """Answers draft calls from a queue and check calls by the option's title."""

    provider, model, effort = "anthropic", "claude-opus-5-5", "high"

    def __init__(self, drafts: list, checks: dict | None = None):
        self.drafts = list(drafts)
        self.checks = checks or {}
        self.seen: list[dict] = []

    def labels(self) -> list[str]:
        return [c["label"] for c in self.seen]

    async def __call__(self, system: str, user: str, schema: dict, *, label: str, max_tokens: int) -> dict:
        self.seen.append({"label": label, "system": system, "user": user, "schema": schema})
        if label == "check":
            shown = json.loads(user[len("OPTION\n"): user.index("\n\nEVIDENCE CITED\n")])
            return {"data": self.checks.get(shown["title"], SUPPORTED), "model": "claude-opus-5-5", "stop": "end_turn"}
        answer = self.drafts.pop(0)
        if answer is None:
            return {"data": None, "model": "claude-opus-4-8", "stop": "refusal"}
        return {"data": {"options": answer}, "model": "claude-opus-5-5", "stop": "end_turn"}


async def run(corpus, drafts, checks=None, **kwargs):  # noqa: F811
    call = FakeCall(drafts, checks)
    pack = kwargs.pop("pack", None) or ie.select_pack(corpus["index"])
    result = await si.generate(corpus["index"], pack, n_min=5, n_max=10, call=call, now=NOW, **kwargs)
    return result, call


# ---------------------------------------------------------------------------
# A clean run
# ---------------------------------------------------------------------------


async def test_a_clean_draft_is_checked_and_becomes_the_list(corpus):  # noqa: F811
    result, call = await run(corpus, [five()])
    assert call.labels() == ["draft"] + ["check"] * 5
    assert call.seen[0]["system"] == ip.DRAFT_SYSTEM and call.seen[0]["schema"] == ip.DRAFT_SCHEMA
    pack = ie.select_pack(corpus["index"])
    assert call.seen[0]["user"] == ip.draft_user(ie.render_pack(pack), 5, 10)
    assert result["status"] == "ok" and result["rejected"] == []
    assert result["calls"] == {"draft": 1, "retry": 0, "check": 5, "topUp": 0}
    assert [o["title"] for o in result["options"]] == [o["title"] for o in five()]
    first = result["options"][0]
    assert first["kind"] == "coordination" and first["area"] == "alignment" and first["horizon"] == "now"
    assert first["evidence"] == [{"type": "pair", "ids": ["A_1__B_1"]}]
    assert first["checkFirst"] == "Whether both targets apply to the same land."
    assert first["check"] == {"verdict": "supported", "unsupportedClaims": []}
    assert result["options"][3]["area"] == "finance" and result["options"][4]["area"] == "implementation"
    assert len({o["id"] for o in result["options"]}) == 5 and all(len(o["id"]) == 12 for o in result["options"])


async def test_the_file_records_what_it_was_built_from(corpus):  # noqa: F811
    result, _ = await run(corpus, [five()])
    assert result["schema"] == si.SCHEMA and result["promptVersion"] == ip.PROMPT_VERSION
    assert (result["provider"], result["model"], result["effort"]) == ("anthropic", "claude-opus-5-5", "high")
    assert result["servedBy"] == ["claude-opus-5-5"] and result["builtAt"] == NOW
    assert result["evidenceHash"] == corpus["index"]["evidenceHash"]
    assert result["scope"]["docs"] == ["A", "B", "C"] and result["asked"] == {"min": 5, "max": 10}
    assert result["country"] == "demo"


async def test_an_option_lists_the_targets_whose_text_is_an_ai_synthesis(corpus):  # noqa: F811
    # Computed from the index, whatever the option's own check_first says.
    corpus["index"]["targets"]["B_1"]["wording"] = ie.SYNTHESIS
    corpus["index"]["targets"]["A_2"]["wording"] = ie.SYNTHESIS
    result, _ = await run(corpus, [five()])
    by_title = {o["title"]: o for o in result["options"]}
    assert by_title["Explore shared siting criteria"]["synthesisedTargets"] == ["B_1"]  # a member of its pair
    assert by_title["Review the forest line against the target"]["synthesisedTargets"] == ["A_2"]  # read against a budget line
    assert "synthesisedTargets" not in by_title["Explore how the action is sequenced"]
    assert "usage" not in result  # the ledger is the account of what a run used


async def test_the_check_reads_the_option_and_only_the_evidence_it_cites(corpus):  # noqa: F811
    _, call = await run(corpus, [five()])
    first = next(c for c in call.seen if c["label"] == "check")
    assert first["system"] == ip.CHECK_SYSTEM and first["schema"] == ip.CHECK_SCHEMA
    assert "Explore shared siting criteria" in first["user"]
    assert "AI reading: Reading of A_1 and B_1." in first["user"]
    assert "A_1__B_3" not in first["user"] and "BACKGROUND" not in first["user"]


# ---------------------------------------------------------------------------
# Rules checked without a model
# ---------------------------------------------------------------------------


async def test_ids_the_pack_does_not_hold_are_dropped_and_recorded(corpus):  # noqa: F811
    drafts = five()
    drafts[0]["evidence"] = [{"type": "pair", "ids": ["A_9__B_9", "A_1__B_1"]}, {"type": "target", "ids": ["Z_9", "A_1"]}]
    result, call = await run(corpus, [drafts])
    assert "retry" not in call.labels()
    first = result["options"][0]
    assert first["evidence"] == [{"type": "target", "ids": ["A_1"]}, {"type": "pair", "ids": ["A_1__B_1"]}]
    assert first["droppedIds"] == ["target:Z_9", "pair:A_9__B_9"]


async def test_an_option_without_a_pair_or_report_row_is_rejected_after_one_retry(corpus):  # noqa: F811
    drafts = five()
    drafts[1]["evidence"] = [{"type": "docPair", "ids": ["A<->B"]}, {"type": "pair", "ids": ["A_9__B_9"]}]
    result, call = await run(corpus, [drafts, drafts])
    assert call.labels()[:2] == ["draft", "retry"] and result["calls"]["retry"] == 1
    assert call.seen[1]["user"].startswith(call.seen[0]["user"] + "\n\nCORRECTIONS REQUIRED:")
    assert 'option 2 "Consider the timing of the Beta measure": cites no pair or national report row from the pack' in call.seen[1]["user"]
    assert result["status"] == "short" and len(result["options"]) == 4
    [gone] = result["rejected"]
    assert gone["stage"] == "validation" and gone["title"] == "Consider the timing of the Beta measure"
    assert gone["reasons"] == ["cites no pair or national report row from the pack"]
    assert gone["intervention"] and gone["reasoning"]


def test_money_evidence_is_a_budget_line_a_pair_with_contracts_or_a_report_row(corpus):  # noqa: F811
    index = corpus["index"]
    assert si.money_evidence(index, {"pair": ["A_2__BER_1"]})
    assert si.money_evidence(index, {"pair": ["A_1__B_1"]})  # two contracts serve both targets
    assert si.money_evidence(index, {"nationalTarget": ["NT01"]})
    assert not si.money_evidence(index, {"pair": ["A_1__B_3", "A_1__BTR_1"], "docPair": ["A<->B"]})


async def test_a_funding_pathway_without_money_evidence_is_a_violation(corpus):  # noqa: F811
    drafts = five()
    drafts[3]["evidence"] = [{"type": "pair", "ids": ["A_1__B_4"]}]
    fixed = five()
    result, call = await run(corpus, [drafts, fixed])
    assert "funding_pathway cites no money evidence" in call.seen[1]["user"]
    assert result["status"] == "ok" and result["corrections"] and result["rejected"] == []


@pytest.mark.parametrize(
    ("field", "text", "reason"),
    [
        ("intervention", "The ministry should revise the target.", 'intervention: uses banned wording "should"'),
        ("reasoning", "The two targets are in conflict.", 'reasoning: uses banned wording "conflict"'),
        ("check_first", "Whether the plan — as written — applies.", "check_first: contains an em or en dash"),
        ("title", "Explore " + "very " * 11 + "long titles", "title: has 14 words, at most 12"),
    ],
)
async def test_wording_rules_trigger_the_one_corrective_retry(corpus, field, text, reason):  # noqa: F811
    drafts = five()
    drafts[2][field] = text
    result, call = await run(corpus, [drafts, five()])
    assert call.labels()[:2] == ["draft", "retry"]
    assert reason in call.seen[1]["user"]
    assert result["status"] == "ok" and len(result["options"]) == 5
    assert any(reason in line for line in result["corrections"])


async def test_a_second_option_on_the_same_kind_and_evidence_is_a_violation(corpus):  # noqa: F811
    drafts = five() + [option("Explore the same finding again")]
    result, call = await run(corpus, [drafts, drafts])
    assert 'option 6 "Explore the same finding again": rests on the same evidence as option 1' in call.seen[1]["user"]
    assert [r["title"] for r in result["rejected"]] == ["Explore the same finding again"]
    assert len(result["options"]) == 5


async def test_an_unknown_kind_or_confidence_is_a_violation(corpus):  # noqa: F811
    drafts = five()
    drafts[0]["kind"] = "investment"
    drafts[1]["confidence"] = "certain"
    drafts[2]["horizon"] = "someday"
    result, _ = await run(corpus, [drafts, drafts])
    reasons = {r["title"]: r["reasons"] for r in result["rejected"]}
    assert reasons["Explore shared siting criteria"] == ['kind "investment" is not one of the four kinds']
    assert reasons["Consider the timing of the Beta measure"] == ['confidence "certain" is not low, medium or high']
    assert reasons["Explore how the action is sequenced"] == ['horizon "someday" is not now or next_revision']


async def test_when_the_retry_fails_the_first_draft_keeps_its_valid_options(corpus):  # noqa: F811
    drafts = five()
    drafts[2]["intervention"] = "The ministry should revise the target."
    result, call = await run(corpus, [drafts, None])
    assert call.labels()[:2] == ["draft", "retry"]
    assert len(result["options"]) == 4 and result["status"] == "short"
    assert result["rejected"][0]["reasons"] == ['intervention: uses banned wording "should"']


# ---------------------------------------------------------------------------
# The check call
# ---------------------------------------------------------------------------


async def test_the_check_rejects_unsupported_options_and_actor_or_money_claims(corpus):  # noqa: F811
    drafts = five()
    checks = {
        drafts[0]["title"]: {**SUPPORTED, "verdict": "not_supported", "unsupported_claims": ["shared land"]},
        drafts[1]["title"]: {**SUPPORTED, "names_actor": True},
        drafts[2]["title"]: {**SUPPORTED, "money_claim": True},
        drafts[3]["title"]: {**SUPPORTED, "verdict": "partly", "unsupported_claims": ["the line covers all forests"]},
    }
    result, _ = await run(corpus, [drafts], checks)
    assert [o["title"] for o in result["options"]] == [drafts[3]["title"], drafts[4]["title"]]
    assert result["options"][0]["check"] == {"verdict": "partly", "unsupportedClaims": ["the line covers all forests"]}
    assert result["status"] == "short"
    reasons = {r["title"]: (r["stage"], r["reasons"]) for r in result["rejected"]}
    assert reasons[drafts[0]["title"]] == ("check", ["the check read it as not supported by its evidence: shared land"])
    assert reasons[drafts[1]["title"]] == ("check", ["the check found an institution the evidence does not name"])
    assert reasons[drafts[2]["title"]] == ("check", ["the check found an amount, or a claim that funding is missing"])


async def test_the_check_rejects_an_option_that_rewords_an_adopted_target(corpus):  # noqa: F811
    drafts = five()
    result, _ = await run(corpus, [drafts], {drafts[1]["title"]: {**SUPPORTED, "rewords_target": True}})
    assert drafts[1]["title"] not in [o["title"] for o in result["options"]]
    [gone] = result["rejected"]
    assert gone["reasons"] == ["the check found new wording, scope or timing for a target already adopted"]


async def test_an_option_the_check_could_not_read_is_rejected(corpus):  # noqa: F811
    drafts = five()
    result, _ = await run(corpus, [drafts], {drafts[0]["title"]: None})
    assert len(result["options"]) == 4
    assert result["rejected"][0]["reasons"] == ["the check call returned no reading"]


# ---------------------------------------------------------------------------
# Short lists, empty scopes, the review gate
# ---------------------------------------------------------------------------


async def test_a_declined_draft_gives_no_list_and_says_why(corpus):  # noqa: F811
    result, call = await run(corpus, [None])
    assert call.labels() == ["draft"]
    assert result["status"] == "none" and result["options"] == []
    assert result["note"] == "the draft call returned no options (refusal)"
    assert result["servedBy"] == ["claude-opus-4-8"]


async def test_a_scope_without_potential_misalignment_makes_no_call(corpus):  # noqa: F811
    pack = ie.select_pack(corpus["index"], docs=["C", "D"])
    assert pack["status"] == "empty"
    result, call = await run(corpus, [], pack=pack)
    assert call.seen == [] and result["status"] == "none"
    assert result["note"] == "no potential misalignment in this scope"


async def test_an_option_carries_when_it_could_act(corpus):  # noqa: F811
    drafts = five()
    drafts[0]["horizon"] = "next_revision"
    result, call = await run(corpus, [drafts])
    assert [o["horizon"] for o in result["options"]] == ["next_revision", "now", "now", "now", "now"]
    # The check reads the option with its horizon.
    assert '"horizon": "next_revision"' in next(c for c in call.seen if c["label"] == "check")["user"]


async def test_no_call_is_made_while_the_prompts_are_not_cleared(corpus, monkeypatch):  # noqa: F811
    monkeypatch.setattr(ip, "PROMPTS_REVIEWED", False)
    call = FakeCall([five()])
    with pytest.raises(RuntimeError, match="not cleared"):
        await si.generate(corpus["index"], ie.select_pack(corpus["index"]), n_min=5, n_max=10, call=call, now=NOW)
    assert call.seen == []


async def test_a_short_list_is_not_topped_up_while_the_top_up_text_is_unread(corpus):  # noqa: F811
    assert ip.TOP_UP_REVIEWED is False
    result, call = await run(corpus, [five()[:2]])
    assert "top-up" not in call.labels()
    assert result["status"] == "short" and result["calls"]["topUp"] == 0


async def test_a_short_list_gets_one_top_up_once_its_text_is_cleared(corpus, monkeypatch):  # noqa: F811
    monkeypatch.setattr(ip, "TOP_UP_REVIEWED", True)
    more = [
        option("Explore the Beta measure's scope", "policy_adjustment", ("A_1__B_4",)),
        option("Explore shared siting criteria again"),  # same evidence and kind as a kept option
        option("Explore joint planning with Beta", "coordination", ("A_2__B_1",), intervention="They should plan jointly."),
    ]
    result, call = await run(corpus, [five()[:2], more])
    assert call.labels() == ["draft", "check", "check", "top-up", "check"]
    top_up = call.seen[3]["user"]
    assert top_up.startswith("Write between 1 and 8 more options from this evidence pack.")
    assert "- Explore shared siting criteria (coordination): A_1__B_1" in top_up
    assert top_up.endswith("EVIDENCE PACK\n" + ie.render_pack(ie.select_pack(corpus["index"])))
    assert [o["title"] for o in result["options"]][-1] == "Explore the Beta measure's scope"
    assert len(result["options"]) == 3 and result["status"] == "short" and result["calls"]["topUp"] == 1
    assert {r["title"] for r in result["rejected"]} == {"Explore shared siting criteria again", "Explore joint planning with Beta"}


# ---------------------------------------------------------------------------
# Ids, the estimate, the file, the ledger
# ---------------------------------------------------------------------------


def test_an_option_id_follows_its_kind_and_evidence_not_their_order():
    a = si.option_id("coordination", {"pair": ["A_1__B_1", "A_1__B_3"], "docPair": ["A<->B"]})
    b = si.option_id("coordination", {"docPair": ["A<->B"], "pair": ["A_1__B_3", "A_1__B_1"]})
    assert a == b and len(a) == 12
    assert a != si.option_id("policy_adjustment", {"pair": ["A_1__B_1", "A_1__B_3"], "docPair": ["A<->B"]})
    assert a != si.option_id("coordination", {"pair": ["A_1__B_1"], "docPair": ["A<->B"]})


def test_the_estimate_is_an_upper_bound_from_the_pack_size(corpus):  # noqa: F811
    pack = ie.select_pack(corpus["index"])
    est = si.estimate(pack, 5, 10)
    chars = len(ip.DRAFT_SYSTEM) + len(ip.draft_user(ie.render_pack(pack), 5, 10))
    assert est["draftInputTokens"] == round(chars / si.CHARS_PER_TOKEN)
    draft = est["draftInputTokens"] * si.INPUT_USD_PER_MTOK / 1e6 + si.DRAFT_MAX_TOKENS * si.OUTPUT_USD_PER_MTOK / 1e6
    check = est["draftInputTokens"] * si.INPUT_USD_PER_MTOK / 1e6 + si.CHECK_MAX_TOKENS * si.OUTPUT_USD_PER_MTOK / 1e6
    # The draft, one retry and (once cleared) one top-up read the pack; a check never reads more than it.
    assert est["upperUsd"] == pytest.approx(3 * draft + 10 * check)
    assert est["draftInputUsd"] == pytest.approx(est["draftInputTokens"] * si.INPUT_USD_PER_MTOK / 1e6)


async def test_the_list_is_written_beside_the_evidence_index(corpus):  # noqa: F811
    result, _ = await run(corpus, [five()])
    path = si.write_options(result, corpus["out"])
    assert path == corpus["out"] / si.OPTIONS_FILE == corpus["out"] / "intervention_options.json"
    assert json.loads(path.read_text())["options"][0]["title"] == "Explore shared siting criteria"


def test_a_run_is_booked_in_the_ledger_with_its_calls_and_tokens(tmp_path, monkeypatch):
    monkeypatch.setenv("CPC_LEDGER_DIR", str(tmp_path))
    usage = {"calls": 6, "cached": 2, "input_tokens": 1000, "output_tokens": 300, "cache_read_tokens": 50, "cache_write_tokens": 20}
    si.book_run("interventions:demo", "demo", usage)
    [row] = [json.loads(line) for line in (tmp_path / "footprint-ledger.jsonl").read_text().splitlines()]
    assert (row["provider"], row["model"], row["run_id"], row["country"]) == ("anthropic", si.MODEL, "interventions:demo", "demo")
    assert (row["call_count"], row["cached_call_count"]) == (6, 2)
    assert (row["input_tokens"], row["output_tokens"]) == (1070, 300)
    assert row["source"] == "unavailable" and row["energy_wh"] == 0.0


def test_a_run_served_from_the_cache_alone_books_nothing(tmp_path, monkeypatch):
    monkeypatch.setenv("CPC_LEDGER_DIR", str(tmp_path))
    si.book_run("interventions:demo", "demo", {"calls": 0, "cached": 6, "input_tokens": 0, "output_tokens": 0, "cache_read_tokens": 0, "cache_write_tokens": 0})
    assert not (tmp_path / "footprint-ledger.jsonl").exists()


# ---------------------------------------------------------------------------
# The Opus call
# ---------------------------------------------------------------------------


class _Stream:
    def __init__(self, message):
        self.message = message

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def get_final_message(self):
        return self.message


class _Messages:
    def __init__(self, answers):
        self.answers, self.requests = list(answers), []

    def stream(self, **kwargs):
        self.requests.append(kwargs)
        return _Stream(self.answers.pop(0))


def _message(text: str, stop: str = "end_turn", model: str = "claude-opus-5-5"):
    return SimpleNamespace(
        model=model, stop_reason=stop,
        content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=text)],
        usage=SimpleNamespace(input_tokens=100, output_tokens=20, cache_read_input_tokens=5, cache_creation_input_tokens=7),
    )


def _caller(tmp_path, answers):
    messages = _Messages(answers)
    client = SimpleNamespace(beta=SimpleNamespace(messages=messages))
    return si.ClaudeCaller(client=client, cache_dir=tmp_path), messages


async def test_the_opus_call_asks_for_a_schema_bound_answer_with_fallbacks(tmp_path):
    caller, messages = _caller(tmp_path, [_message('{"options": []}')])
    answer = await caller("SYSTEM", "USER", ip.DRAFT_SCHEMA, label="draft", max_tokens=si.DRAFT_MAX_TOKENS)
    assert answer == {"data": {"options": []}, "model": "claude-opus-5-5", "stop": "end_turn"}
    [request] = messages.requests
    assert request["model"] == si.MODEL == "claude-opus-5-5" and request["max_tokens"] == si.DRAFT_MAX_TOKENS
    assert request["system"] == [{"type": "text", "text": "SYSTEM", "cache_control": {"type": "ephemeral"}}]
    assert request["messages"] == [{"role": "user", "content": "USER"}]
    assert request["thinking"] == {"type": "adaptive"}
    assert request["output_config"] == {"effort": "high", "format": {"type": "json_schema", "schema": ip.DRAFT_SCHEMA}}
    assert request["betas"] == ["server-side-fallback-2026-07-01"] and request["fallbacks"] == "default"
    # This model rejects sampling settings and a forced tool choice.
    assert not {"temperature", "top_p", "top_k", "tool_choice"} & set(request)
    assert caller.usage == {"calls": 1, "cached": 0, "input_tokens": 100, "output_tokens": 20, "cache_read_tokens": 5, "cache_write_tokens": 7}


async def test_an_answer_is_cached_by_prompt_and_a_second_run_costs_nothing(tmp_path):
    caller, messages = _caller(tmp_path, [_message('{"options": []}')])
    await caller("SYSTEM", "USER", ip.DRAFT_SCHEMA, label="draft", max_tokens=100)
    again, later = _caller(tmp_path, [])
    answer = await again("SYSTEM", "USER", ip.DRAFT_SCHEMA, label="draft", max_tokens=100)
    assert answer["data"] == {"options": []} and later.requests == []
    assert again.usage["calls"] == 0 and again.usage["cached"] == 1


@pytest.mark.parametrize("stop", ["refusal", "max_tokens"])
async def test_a_refused_or_cut_off_answer_is_not_used_and_not_cached(tmp_path, stop):
    caller, messages = _caller(tmp_path, [_message('{"options": [', stop=stop), _message('{"options": []}')])
    first = await caller("SYSTEM", "USER", ip.DRAFT_SCHEMA, label="draft", max_tokens=100)
    assert first["data"] is None and first["stop"] == stop
    second = await caller("SYSTEM", "USER", ip.DRAFT_SCHEMA, label="draft", max_tokens=100)
    assert second["data"] == {"options": []} and len(messages.requests) == 2


# ---------------------------------------------------------------------------
# Plain words and the report's own words (prompt version 3)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("field", "text", "reason"),
    [
        ("reasoning", "A_1 and the other target compete for land.", 'reasoning: writes the id "A_1"; say what it is instead'),
        ("intervention", "Review what NT01 reports with both teams.", 'intervention: writes the id "NT01"; say what it is instead'),
        ("reasoning", "Each pair was read as a possible misalignment.", 'reasoning: describes the analysis ("pair"); say what happens in the world'),
        ("check_first", "Whether " + "land " * 29 + "applies.", "check_first: has a sentence of 31 words, at most 30"),
    ],
)
async def test_plain_word_rules_trigger_the_one_corrective_retry(corpus, field, text, reason):  # noqa: F811
    drafts = five()
    drafts[0][field] = text
    result, call = await run(corpus, [drafts, five()])
    assert call.labels()[:2] == ["draft", "retry"]
    assert reason in call.seen[1]["user"]
    assert result["status"] == "ok"


async def test_a_document_code_is_a_violation_unless_it_is_part_of_the_name(corpus):  # noqa: F811
    corpus["index"]["documents"][1] = {"id": "B", "label": "BX", "name": "Beta Strategy"}
    drafts = five()
    drafts[0]["reasoning"] = "The BX plan and Alpha Land Policy claim the same land."
    drafts[1]["reasoning"] = "Alpha Land Policy and the Beta Strategy claim the same land."
    result, call = await run(corpus, [drafts, five()])
    assert 'option 1 "Explore shared siting criteria": reasoning: writes the code "BX"; use the name "Beta Strategy"' in call.seen[1]["user"]
    assert not any("option 2 " in line for line in result["corrections"])


async def test_a_report_quote_copied_word_for_word_is_kept_with_its_row(corpus):  # noqa: F811
    drafts = five()
    drafts[4]["report_quote"] = {"row": "NT03", "text": "No  data."}
    result, call = await run(corpus, [drafts])
    assert call.labels() == ["draft"] + ["check"] * 5
    kept = {o["title"]: o for o in result["options"]}
    assert kept["Explore how the national target is reported"]["quote"] == {"row": "NT03", "text": "No data."}
    assert "quote" not in kept["Explore shared siting criteria"]
    check = [c for c in call.seen if c["label"] == "check"][4]
    assert '"report_quote"' in check["user"] and "No data." in check["user"]


@pytest.mark.parametrize(
    ("position", "quote", "reason"),
    [
        (4, {"row": "NT03", "text": "Data is missing."}, "report_quote: not word for word from the key challenges of NT03"),
        (0, {"row": "NT03", "text": "No data."}, "report_quote: quotes NT03, which the option does not cite"),
        (4, {"row": "NT03", "text": ""}, "report_quote: needs both a cited row and its text, or neither"),
    ],
)
async def test_a_report_quote_that_is_not_the_report_s_own_words_is_a_violation(corpus, position, quote, reason):  # noqa: F811
    drafts = five()
    drafts[position]["report_quote"] = quote
    result, call = await run(corpus, [drafts, five()])
    assert call.labels()[:2] == ["draft", "retry"]
    assert reason in call.seen[1]["user"]


async def test_a_quote_from_a_translated_report_carries_its_english_sentence(corpus):  # noqa: F811
    rows = {r["id"]: r for r in corpus["index"]["nationalReport"]["rows"]}
    rows["NT03"]["challengesEn"] = "There are no data. Monitoring has stopped."
    drafts = five()
    drafts[4]["report_quote"] = {"row": "NT03", "text": "No data.", "text_en": "There are  no data."}
    result, call = await run(corpus, [drafts])
    assert call.labels() == ["draft"] + ["check"] * 5
    kept = {o["title"]: o for o in result["options"]}
    assert kept["Explore how the national target is reported"]["quote"] == {
        "row": "NT03", "text": "No data.", "textEn": "There are no data.",
    }


async def test_english_beside_a_quote_from_a_report_written_in_english_is_ignored(corpus):  # noqa: F811
    drafts = five()
    drafts[4]["report_quote"] = {"row": "NT03", "text": "No data.", "text_en": "No data."}
    result, call = await run(corpus, [drafts])
    assert call.labels() == ["draft"] + ["check"] * 5
    kept = {o["title"]: o for o in result["options"]}
    assert kept["Explore how the national target is reported"]["quote"] == {"row": "NT03", "text": "No data."}


@pytest.mark.parametrize(
    ("text_en", "reason"),
    [
        ("Data are missing.", "report_quote: text_en not word for word from the English translation of NT03"),
        ("", "report_quote: NT03 has an English translation; give the matching sentence as text_en"),
    ],
)
async def test_english_beside_a_translated_quote_must_be_the_translation_s_own_words(corpus, text_en, reason):  # noqa: F811
    rows = {r["id"]: r for r in corpus["index"]["nationalReport"]["rows"]}
    rows["NT03"]["challengesEn"] = "There are no data."
    drafts = five()
    drafts[4]["report_quote"] = {"row": "NT03", "text": "No data.", "text_en": text_en}
    result, call = await run(corpus, [drafts, five()])
    assert call.labels()[:2] == ["draft", "retry"]
    assert reason in call.seen[1]["user"]


# ---------------------------------------------------------------------------
# Additions: one more call for the spending and human rights blocks (piece 2)
# ---------------------------------------------------------------------------

from src.intervention_blocks import block_from_basis, with_blocks  # noqa: E402

SPEND = {
    "type": "spending", "lens": "globe", "area": "g1", "areaName": "Forests", "targets": 3, "placed": 5,
    "targetShare": 0.6, "spendShare": 0.1, "years": [2020, 2021], "byDocument": {"Alpha plan": 3},
    "lines": ["Forest line"], "areas": [{"id": "g1", "name": "Forests", "targetShare": 0.6, "spendShare": 0.1}],
}
COVER = {
    "type": "coverage", "lens": "hr", "engaged": 2, "total": 7,
    "themes": [{"id": "hr_a", "name": "Access to justice", "targets": 0}, {"id": "hr_b", "name": "Gender equality", "targets": 2}],
}


def blocks_pack(corpus):  # noqa: F811
    blocks = [block_from_basis(SPEND, corpus["index"]), block_from_basis(COVER, corpus["index"])]
    return with_blocks(ie.select_pack(corpus["index"]), blocks), blocks


def spend_option(**over) -> dict:
    return option(
        "Review how forest work is financed", "funding_pathway", (),
        evidence=[{"type": "areaSpending", "ids": ["spend:g1"]}], **over,
    )


def cover_option(**over) -> dict:
    return option(
        "Consider access to justice at the next plan", "policy_adjustment", (), horizon="next_revision",
        evidence=[{"type": "lensCoverage", "ids": ["coverage:hr"]}], **over,
    )


@pytest.fixture
def cleared_add(monkeypatch):
    monkeypatch.setattr(ip, "ADD_CLEARED_FOR", ("demo",))


async def add(corpus, drafts, checks=None, existing=None):  # noqa: F811
    pack, _ = blocks_pack(corpus)
    existing = existing or (await run(corpus, [five()]))[0]
    call = FakeCall(drafts, checks)
    out = await si.generate_additions(corpus["index"], pack, existing, call=call, now=NOW)
    return out, call, existing


def test_an_option_citing_only_a_block_keeps_the_rules(corpus):  # noqa: F811
    pack, _ = blocks_pack(corpus)
    valid, problems = si.validate_draft([spend_option(), cover_option()], pack, corpus["index"])
    assert problems == [] and len(valid) == 2


def test_the_spending_block_is_money_evidence(corpus):  # noqa: F811
    assert si.money_evidence(corpus["index"], {"areaSpending": ["spend:g1"]}) is True
    assert si.money_evidence(corpus["index"], {"lensCoverage": ["coverage:hr"]}) is False


def test_the_check_rejects_a_claim_that_a_theme_is_neglected():
    assert si._check_reasons({**SUPPORTED, "absence_claim": False}) == []
    assert si._check_reasons({**SUPPORTED, "absence_claim": True}) == [
        "the check found a claim that the country neglects a human rights theme"
    ]


async def test_additions_leave_the_list_as_it_was_and_carry_their_basis(corpus, cleared_add):  # noqa: F811
    out, call, existing = await add(corpus, [[spend_option(), cover_option()]])
    before = json.loads(json.dumps(existing, ensure_ascii=False))
    assert [json.dumps(o, ensure_ascii=False) for o in out["options"][:5]] == [
        json.dumps(o, ensure_ascii=False) for o in before["options"]
    ]
    assert {k: v for k, v in out.items() if k not in ("options", "additions")} == {
        k: v for k, v in before.items() if k not in ("options", "additions")
    }
    added = out["options"][5:]
    assert [o["basis"] for o in added] == [SPEND, COVER]
    assert added[0]["evidence"] == [{"type": "areaSpending", "ids": ["spend:g1"]}]
    assert call.labels() == ["add", "check", "check"]
    assert out["additions"] == [{
        "promptVersion": ip.PROMPT_VERSION, "builtAt": NOW, "blocks": ["spend:g1", "coverage:hr"],
        "model": "claude-opus-5-5", "servedBy": ["claude-opus-5-5"],
        "calls": {"add": 1, "retry": 0, "check": 2}, "rejected": [],
    }]


async def test_the_add_message_names_the_blocks_and_the_options_kept(corpus, cleared_add):  # noqa: F811
    out, call, existing = await add(corpus, [[spend_option(), cover_option()]])
    pack, _ = blocks_pack(corpus)
    kept = [{"title": o["title"], "kind": o["kind"], "ids": [i for g in o["evidence"] for i in g["ids"]]} for o in existing["options"]]
    assert call.seen[0]["system"] == ip.DRAFT_SYSTEM
    assert call.seen[0]["user"] == ip.add_user(["spend:g1", "coverage:hr"], kept, ie.render_pack(pack))


async def test_the_check_of_an_added_option_reads_its_block_in_full(corpus, cleared_add):  # noqa: F811
    _, call, _ = await add(corpus, [[spend_option()]])
    _, blocks = blocks_pack(corpus)
    check = next(c for c in call.seen if c["label"] == "check")
    assert blocks[0]["text"] in check["user"] and blocks[1]["text"] not in check["user"]


async def test_an_added_option_resting_on_no_block_or_on_both_is_rejected(corpus, cleared_add):  # noqa: F811
    both = option(
        "Review forest work and justice together", "funding_pathway", (),
        evidence=[{"type": "areaSpending", "ids": ["spend:g1"]}, {"type": "lensCoverage", "ids": ["coverage:hr"]}],
    )
    neither = option("Explore shared siting criteria again", pairs=("A_1__B_3",))
    out, call, existing = await add(corpus, [[both, neither], [both, neither]])
    assert call.labels() == ["add", "retry"]
    assert len(out["options"]) == len(existing["options"])
    reasons = [r["reasons"] for r in out["additions"][0]["rejected"]]
    assert reasons == [
        ["rests on both blocks; an added option rests on one"],
        ["rests on none of the blocks asked for: spend:g1, coverage:hr"],
    ]


async def test_a_second_add_replaces_the_earlier_additions(corpus, cleared_add):  # noqa: F811
    first, _, existing = await add(corpus, [[spend_option(), cover_option()]])
    second, _, _ = await add(corpus, [[spend_option()]], existing=first)
    assert len(second["options"]) == len(existing["options"]) + 1
    assert len(second["additions"]) == 2


async def test_additions_wait_for_a_country_to_be_cleared(corpus, monkeypatch):  # noqa: F811
    monkeypatch.setattr(ip, "ADD_CLEARED_FOR", ("countryx",))
    with pytest.raises(RuntimeError, match="ADD_CLEARED_FOR"):
        await add(corpus, [[spend_option()]])


async def test_additions_need_a_block_in_the_pack(corpus, cleared_add):  # noqa: F811
    existing = (await run(corpus, [five()]))[0]
    with pytest.raises(ValueError, match="no evidence block"):
        await si.generate_additions(corpus["index"], ie.select_pack(corpus["index"]), existing, call=FakeCall([]), now=NOW)
