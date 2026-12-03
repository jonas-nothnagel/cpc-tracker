"""Policy intervention options: draft, rule checks, check call (experimental workstream).

One request, one list. The steps, in order:

  1. Draft. The model reads the evidence pack (intervention_evidence.select_pack)
     and writes options under the draft prompt (intervention_prompts.DRAFT_SYSTEM).
  2. Rule checks, without a model. Ids the pack did not print are dropped. An
     option is at fault when it cites no pair or national report row, is a
     funding pathway without money evidence, repeats the kind and evidence of
     an earlier option, breaks the wording rules of the prompt, or carries an
     unknown kind or confidence.
  3. One corrective retry when any option is at fault: the same request with
     the faults listed. The retry's list replaces the draft's. What is still at
     fault is rejected, with the reason.
  4. Check. A second call per option reads the option against the full text of
     the evidence it cites and nothing else. An option read as not supported,
     as naming an institution the evidence does not name, or as claiming an
     amount or missing funding, is rejected. One read as partly supported is
     kept, with the claims the check could not find.
  5. One top-up call when fewer options survive than asked for (off until the
     project lead has read its message, intervention_prompts.TOP_UP_REVIEWED).

The list ships as it survived: status "ok", "short" (fewer than asked for) or
"none". Nothing is padded. Rejected drafts stay in the file with their reasons.

The model is Claude Opus 5.5 through the Anthropic API (the project lead's
rule, 16 November 2026), called the way ber_areas.py calls it: an answer bound
to a JSON schema, adaptive thinking, server-side fallbacks, answers cached on
disk by prompt. The model sits behind one function argument (``call``), so the
steps above run the same against a stand-in in tests.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
from collections.abc import Awaitable, Callable
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import intervention_prompts as ip
from .config import CACHE_DIR
from .footprint import append_event
from .intervention_evidence import (
    BLOCK_TYPES,
    ID_TYPES,
    SYNTHESIS,
    allowed_ids,
    cited_targets,
    pair_id,
    render_cited,
    render_pack,
)
from .synthesis_style import check_prose, corrections_block

SCHEMA = 1
OPTIONS_FILE = "intervention_options.json"

MODEL = "claude-opus-5-5"
EFFORT = "high"
# Ceilings on one answer, thinking included. A draft is at most ten short options.
DRAFT_MAX_TOKENS = 32_000
CHECK_MAX_TOKENS = 8_000
CHECK_CONCURRENCY = 5

# Claude Opus 5.5 list prices, US$ per million tokens, and the usual rough
# conversion of four characters to a token. For the estimate only.
INPUT_USD_PER_MTOK = 4.0
OUTPUT_USD_PER_MTOK = 20.0
CHARS_PER_TOKEN = 4

TITLE_MAX_WORDS = 12  # the draft prompt: "in at most 12 words"
PROSE_FIELDS = ("title", "intervention", "reasoning", "check_first")
# Rule 1 of the draft prompt; the two evidence blocks since version 6.
EVIDENCE_REQUIRED = ("pair", "nationalTarget", "areaSpending", "lensCoverage")

Call = Callable[..., Awaitable[dict[str, Any]]]


# ---------------------------------------------------------------------------
# Rule checks
# ---------------------------------------------------------------------------


def normalise_evidence(raw: Any, allowed: dict[str, set[str]]) -> tuple[dict[str, list[str]], list[str]]:
    """The ids an option cites, by type, and the ones the pack never printed."""
    kept: dict[str, list[str]] = {t: [] for t in ID_TYPES}
    dropped: list[tuple[int, str]] = []
    for group in raw if isinstance(raw, list) else []:
        if not isinstance(group, dict):
            continue
        id_type = group.get("type")
        for value in group.get("ids") or []:
            if id_type in kept and value in allowed[id_type]:
                if value not in kept[id_type]:
                    kept[id_type].append(value)
            else:
                rank = ID_TYPES.index(id_type) if id_type in ID_TYPES else len(ID_TYPES)
                if (rank, f"{id_type}:{value}") not in dropped:
                    dropped.append((rank, f"{id_type}:{value}"))
    return {t: sorted(ids) for t, ids in kept.items()}, [ref for _, ref in sorted(dropped)]


def evidence_list(evidence: dict[str, list[str]]) -> list[dict[str, Any]]:
    return [{"type": t, "ids": list(evidence[t])} for t in ID_TYPES if evidence.get(t)]


def option_id(kind: str, evidence: dict[str, list[str]]) -> str:
    """Stable across runs and languages: the kind and the evidence, not the wording."""
    refs = sorted(f"{t}:{i}" for t, ids in evidence.items() for i in ids)
    return hashlib.sha256(f"{kind}|{','.join(refs)}".encode()).hexdigest()[:12]


def money_evidence(index: dict[str, Any], evidence: dict[str, list[str]]) -> bool:
    """Rule 3 of the draft prompt, as far as it can be checked without a model:
    a budget line read against a target, a pair with public contracts serving
    both targets, a national report row, or the spending block (version 6).
    Whether the row states a funding constraint is the check call's question
    (money_claim)."""
    if evidence.get("nationalTarget") or evidence.get("areaSpending"):
        return True
    budget = {pair_id(r["target"], r["item"]) for r in index["layers"]["budget"]["readings"]}
    return any(p in budget or index["contractsBoth"].get(p) for p in evidence.get("pair") or [])


def check_wording(text: str, field: str) -> list[str]:
    """Rule 7 of the draft prompt, with the theme synthesis's own patterns.

    "reinforce" is that step's rule for summaries of aligned targets; the draft
    prompt does not ask it of an option, so it is not held against one.
    """
    return [v for v in check_prose(text, field) if not v.endswith('"reinforce"')]


# Rule 6 of the draft prompt, as far as it can be checked without a model.
METHOD_WORDS = ("pair", "pairs", "reading", "readings", "scored", "pack")
# An id as the pipeline writes them ("FSS_29", "BER_71410", "panama_PEG_1").
ID_PATTERN = re.compile(r"(?<![\w-])[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+(?![\w-])")
SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def _whole(word: str) -> re.Pattern[str]:
    return re.compile(rf"(?<![\w-]){re.escape(word)}(?![\w-])")


def plain_word_rules(index: dict[str, Any], pack: dict[str, Any]) -> Callable[[str, str], list[str]]:
    """What rule 6 forbids in one field: an id the pack printed or one shaped
    like it, a document's code where the code is not part of its name, the
    words of the method, a sentence over the limit."""
    ids = sorted({i for values in allowed_ids(pack).values() for i in values if len(i) > 1}, key=len, reverse=True)
    codes: list[tuple[str, str]] = []
    for d in index["documents"]:
        name = d.get("name") or d["label"]
        for code in dict.fromkeys((d["id"], d["label"])):
            if len(code) > 1 and code not in name:
                codes.append((code, name))

    def violations(text: str, field: str) -> list[str]:
        out: list[str] = []
        found = next((i for i in ids if _whole(i).search(text)), None)
        if found is None:
            shaped = ID_PATTERN.search(text)
            found = shaped.group(0) if shaped else None
        if found:
            out.append(f'{field}: writes the id "{found}"; say what it is instead')
        for code, name in codes:
            if _whole(code).search(text):
                out.append(f'{field}: writes the code "{code}"; use the name "{name}"')
        words = [w for w in METHOD_WORDS if re.search(rf"\b{w}\b", text, re.IGNORECASE)]
        if words:
            listed = ", ".join(f'"{w}"' for w in words)
            out.append(f"{field}: describes the analysis ({listed}); say what happens in the world")
        if field != "title":
            for sentence in SENTENCE_END.split(text.strip()):
                count = len(sentence.split())
                if count > ip.SENTENCE_MAX_WORDS:
                    out.append(f"{field}: has a sentence of {count} words, at most {ip.SENTENCE_MAX_WORDS}")
        return out

    return violations


def check_quote(quote: Any, evidence: dict[str, list[str]], index: dict[str, Any]) -> tuple[dict[str, str] | None, list[str]]:
    """The report's own words, or nothing: a quote names a national report row
    the option cites, and its text stands word for word in that row's key
    challenges (spacing aside)."""
    quote = quote if isinstance(quote, dict) else {}
    row = str(quote.get("row") or "").strip()
    text = " ".join(str(quote.get("text") or "").split())
    if not row and not text:
        return None, []
    if not row or not text:
        return None, ["report_quote: needs both a cited row and its text, or neither"]
    if row not in (evidence.get("nationalTarget") or []):
        return None, [f"report_quote: quotes {row}, which the option does not cite"]
    found = next((r for r in index["nationalReport"]["rows"] if r["id"] == row), {})
    if text not in " ".join(str(found.get("challenges") or "").split()):
        return None, [f"report_quote: not word for word from the key challenges of {row}"]
    # A report written in another language: the English sentence beside the
    # quote stands word for word in the row's machine translation. For a
    # report written in English there is none, and anything given is ignored.
    translation = found.get("challengesEn")
    if not translation:
        return {"row": row, "text": text}, []
    text_en = " ".join(str(quote.get("text_en") or "").split())
    if not text_en:
        return None, [f"report_quote: {row} has an English translation; give the matching sentence as text_en"]
    if text_en not in translation:
        return None, [f"report_quote: text_en not word for word from the English translation of {row}"]
    return {"row": row, "text": text, "textEn": text_en}, []


def validate_draft(
    raw_options: Any,
    pack: dict[str, Any],
    index: dict[str, Any],
    *,
    taken: dict[str, str] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split a drafted list into the options that keep the rules and the rest.

    ``taken`` maps the ids of options already kept to how to name them.
    """
    allowed = allowed_ids(pack)
    plain = plain_word_rules(index, pack)
    seen: dict[str, str] = dict(taken or {})
    valid: list[dict[str, Any]] = []
    problems: list[dict[str, Any]] = []
    for position, raw in enumerate(raw_options if isinstance(raw_options, list) else [], start=1):
        raw = raw if isinstance(raw, dict) else {}
        evidence, dropped = normalise_evidence(raw.get("evidence"), allowed)
        option: dict[str, Any] = {
            "position": position,
            "kind": raw.get("kind"),
            "horizon": raw.get("horizon"),
            "confidence": raw.get("confidence"),
            "evidence": evidence,
            "droppedIds": dropped,
            **{field: str(raw.get(field) or "").strip() for field in PROSE_FIELDS},
        }
        option["id"] = option_id(str(option["kind"]), evidence)
        option["quote"], reasons = check_quote(raw.get("report_quote"), evidence, index)
        if option["kind"] not in ip.KINDS:
            reasons.append(f'kind "{option["kind"]}" is not one of the four kinds')
        if option["confidence"] not in ip.CONFIDENCES:
            reasons.append(f'confidence "{option["confidence"]}" is not low, medium or high')
        if option["horizon"] not in ip.HORIZONS:
            reasons.append(f'horizon "{option["horizon"]}" is not now or next_revision')
        for field in PROSE_FIELDS:
            if not option[field]:
                reasons.append(f"{field}: missing or empty")
            reasons += check_wording(option[field], field)
            reasons += plain(option[field], field)
        words = len(option["title"].split())
        if words > TITLE_MAX_WORDS:
            reasons.append(f"title: has {words} words, at most {TITLE_MAX_WORDS}")
        if not any(evidence[t] for t in EVIDENCE_REQUIRED):
            reasons.append("cites no pair or national report row from the pack")
        else:
            if option["kind"] == "funding_pathway" and not money_evidence(index, evidence):
                reasons.append(
                    "funding_pathway cites no money evidence: a budget line read against a target, "
                    "a pair with public contracts, or a national report row"
                )
            if option["id"] in seen:
                reasons.append(f"rests on the same evidence as option {seen[option['id']]}")
            else:
                seen[option["id"]] = str(position)
        if reasons:
            problems.append({**option, "reasons": reasons})
        else:
            valid.append(option)
    return valid, problems


def _check_reasons(data: Any) -> list[str] | None:
    """Why the check turns an option down; None when it could not be read."""
    if not isinstance(data, dict) or data.get("verdict") not in ip.VERDICTS:
        return None
    claims = [str(c) for c in data.get("unsupported_claims") or []]
    reasons = []
    if data["verdict"] == "not_supported":
        reasons.append("the check read it as not supported by its evidence" + (": " + "; ".join(claims) if claims else ""))
    if data.get("names_actor"):
        reasons.append("the check found an institution the evidence does not name")
    if data.get("money_claim"):
        reasons.append("the check found an amount, or a claim that funding is missing")
    if data.get("rewords_target"):
        reasons.append("the check found new wording, scope or timing for a target already adopted")
    if data.get("absence_claim"):
        reasons.append("the check found a claim that the country neglects a human rights theme")
    return reasons


# ---------------------------------------------------------------------------
# One list
# ---------------------------------------------------------------------------


def _rejected(stage: str, option: dict[str, Any], reasons: list[str]) -> dict[str, Any]:
    return {
        "stage": stage,
        "kind": option["kind"],
        "title": option["title"],
        "intervention": option["intervention"],
        "reasoning": option["reasoning"],
        "checkFirst": option["check_first"],
        "evidence": evidence_list(option["evidence"]),
        "reasons": reasons,
    }


def _kept(option: dict[str, Any], check: dict[str, Any], index: dict[str, Any]) -> dict[str, Any]:
    wording = json.dumps([option[field] for field in PROSE_FIELDS], ensure_ascii=False)
    # Targets whose text is an AI synthesis of their document, from the index:
    # a reader is told so whether or not the option's own check_first says it.
    synthesised = sorted(
        t for t in cited_targets(index, option["evidence"]) if index["targets"][t].get("wording") == SYNTHESIS
    )
    out = {
        "id": option["id"],
        "contentHash": hashlib.sha256(wording.encode()).hexdigest()[:12],
        "kind": option["kind"],
        "area": ip.KIND_AREA[option["kind"]],
        "horizon": option["horizon"],
        "title": option["title"],
        "intervention": option["intervention"],
        "reasoning": option["reasoning"],
        "checkFirst": option["check_first"],
        "evidence": evidence_list(option["evidence"]),
        "confidence": option["confidence"],
        "check": {
            "verdict": check["verdict"],
            "unsupportedClaims": [str(c) for c in check.get("unsupported_claims") or []],
        },
    }
    if synthesised:
        out["synthesisedTargets"] = synthesised
    if option.get("quote"):
        out["quote"] = option["quote"]
    if option["droppedIds"]:
        out["droppedIds"] = option["droppedIds"]
    return out


async def generate(
    index: dict[str, Any],
    pack: dict[str, Any],
    *,
    n_min: int,
    n_max: int,
    call: Call,
    now: str | None = None,
) -> dict[str, Any]:
    """Draft, check and assemble one list of options for an evidence pack."""
    if not ip.PROMPTS_REVIEWED:
        raise RuntimeError("the prompts are not cleared for a paid run (intervention_prompts.PROMPTS_REVIEWED)")

    served: list[str] = []
    calls = {"draft": 0, "retry": 0, "check": 0, "topUp": 0}
    result: dict[str, Any] = {
        "schema": SCHEMA,
        "promptVersion": ip.PROMPT_VERSION,
        "provider": getattr(call, "provider", None),
        "model": getattr(call, "model", None),
        "effort": getattr(call, "effort", None),
        "servedBy": served,
        "builtAt": now or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "country": index["country"],
        "countryName": index["countryName"],
        "evidenceHash": pack["evidenceHash"],
        "scope": pack["scope"],
        "totals": pack["totals"],
        "asked": {"min": n_min, "max": n_max},
        "status": "none",
        "options": [],
        "rejected": [],
        "corrections": [],
        "calls": calls,
    }
    if pack["status"] != "ok":
        result["note"] = "no potential misalignment in this scope"
        return result

    async def ask(system: str, user: str, schema: dict[str, Any], label: str, max_tokens: int) -> dict[str, Any]:
        answer = await call(system, user, schema, label=label, max_tokens=max_tokens)
        if answer.get("model") and answer["model"] not in served:
            served.append(answer["model"])
        return answer

    pack_text = render_pack(pack)
    user = ip.draft_user(pack_text, n_min, n_max)
    draft = await ask(ip.DRAFT_SYSTEM, user, ip.DRAFT_SCHEMA, "draft", DRAFT_MAX_TOKENS)
    calls["draft"] = 1
    if draft["data"] is None:
        result["note"] = f"the draft call returned no options ({draft.get('stop')})"
        return result

    valid, problems = validate_draft(draft["data"].get("options"), pack, index)
    if problems:
        result["corrections"] = [
            f'option {p["position"]} "{p["title"]}": {reason}' for p in problems for reason in p["reasons"]
        ]
        retry = await ask(
            ip.DRAFT_SYSTEM, user + corrections_block(result["corrections"]), ip.DRAFT_SCHEMA, "retry", DRAFT_MAX_TOKENS
        )
        calls["retry"] = 1
        if retry["data"] is not None:
            valid, problems = validate_draft(retry["data"].get("options"), pack, index)
    result["rejected"] += [_rejected("validation", p, p["reasons"]) for p in problems]

    gate = asyncio.Semaphore(CHECK_CONCURRENCY)

    async def check(option: dict[str, Any]) -> Any:
        shown = {
            "kind": option["kind"],
            "horizon": option["horizon"],
            **{field: option[field] for field in PROSE_FIELDS},
            **({"report_quote": option["quote"]} if option.get("quote") else {}),
            "evidence": evidence_list(option["evidence"]),
            "confidence": option["confidence"],
        }
        cited = render_cited(index, pack, option["evidence"])
        async with gate:
            answer = await ask(ip.CHECK_SYSTEM, ip.check_user(shown, cited), ip.CHECK_SCHEMA, "check", CHECK_MAX_TOKENS)
        return answer["data"]

    async def checked(options: list[dict[str, Any]]) -> None:
        readings = await asyncio.gather(*(check(o) for o in options))
        calls["check"] += len(options)
        for option, reading in zip(options, readings):
            reasons = _check_reasons(reading)
            if reasons is None:
                result["rejected"].append(_rejected("check", option, ["the check call returned no reading"]))
            elif reasons:
                result["rejected"].append(_rejected("check", option, reasons))
            else:
                result["options"].append(_kept(option, reading, index))

    await checked(valid)

    if ip.TOP_UP_REVIEWED and len(result["options"]) < n_min:
        kept = [
            {"title": o["title"], "kind": o["kind"], "ids": [i for group in o["evidence"] for i in group["ids"]]}
            for o in result["options"]
        ]
        more = await ask(
            ip.DRAFT_SYSTEM,
            ip.top_up_user(pack_text, n_max - len(kept), kept),
            ip.DRAFT_SCHEMA,
            "top-up",
            DRAFT_MAX_TOKENS,
        )
        calls["topUp"] = 1
        if more["data"] is not None:
            taken = {o["id"]: f'"{o["title"]}"' for o in result["options"]}
            valid, problems = validate_draft(more["data"].get("options"), pack, index, taken=taken)
            result["rejected"] += [_rejected("validation", p, p["reasons"]) for p in problems]
            await checked(valid)

    count = len(result["options"])
    result["status"] = "ok" if count >= n_min else "short" if count else "none"
    if not count:
        result["note"] = "no drafted option passed the rule checks and the check call"
    return result


async def generate_additions(
    index: dict[str, Any],
    pack: dict[str, Any],
    existing: dict[str, Any],
    *,
    call: Call,
    now: str | None = None,
) -> dict[str, Any]:
    """One more call for a list already written: one option per evidence block
    of the pack (intervention_blocks), drafted with the whole pack and the
    kept options in view, then the same rule checks, one corrective retry and
    the check call. The kept options are appended, each with the figures of
    its block as `basis`; every earlier option and field stays as it was. A
    second run replaces the options a first run added and logs both runs."""
    if index["country"] not in ip.ADD_CLEARED_FOR:
        raise RuntimeError(
            f"{index['country']} is not cleared for the add call (intervention_prompts.ADD_CLEARED_FOR)"
        )
    blocks = [b for b in pack["blocks"] if b["kind"] in BLOCK_TYPES]
    if not blocks:
        raise ValueError("no evidence block in the pack (intervention_blocks.with_blocks)")
    asked = [b["id"] for b in blocks]
    basis_of = {b["id"]: b["basis"] for b in blocks}

    result = json.loads(json.dumps(existing, ensure_ascii=False))
    base = [o for o in result["options"] if "basis" not in o]
    served: list[str] = []
    calls = {"add": 0, "retry": 0, "check": 0}
    rejected: list[dict[str, Any]] = []

    async def ask(system: str, user: str, schema: dict[str, Any], label: str, max_tokens: int) -> dict[str, Any]:
        answer = await call(system, user, schema, label=label, max_tokens=max_tokens)
        if answer.get("model") and answer["model"] not in served:
            served.append(answer["model"])
        return answer

    kept = [{"title": o["title"], "kind": o["kind"], "ids": [i for g in o["evidence"] for i in g["ids"]]} for o in base]
    taken = {o["id"]: f'"{o["title"]}"' for o in base}
    user = ip.add_user(asked, kept, render_pack(pack))

    def split(raw: Any) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        valid, problems = validate_draft(raw, pack, index, taken=taken)
        ok, used = [], set()
        for option in valid:
            mine = [i for t in BLOCK_TYPES for i in option["evidence"].get(t) or [] if i in basis_of]
            if not mine:
                problems.append({**option, "reasons": [f"rests on none of the blocks asked for: {', '.join(asked)}"]})
            elif len(mine) > 1:
                problems.append({**option, "reasons": ["rests on both blocks; an added option rests on one"]})
            elif mine[0] in used:
                problems.append({**option, "reasons": [f"a second option on {mine[0]}; write one per block"]})
            else:
                used.add(mine[0])
                ok.append({**option, "block": mine[0]})
        problems.sort(key=lambda p: p["position"])
        return ok, problems

    draft = await ask(ip.DRAFT_SYSTEM, user, ip.DRAFT_SCHEMA, "add", DRAFT_MAX_TOKENS)
    calls["add"] = 1
    valid, problems = split((draft["data"] or {}).get("options")) if draft["data"] is not None else ([], [])
    if problems:
        corrections = [f'option {p["position"]} "{p["title"]}": {reason}' for p in problems for reason in p["reasons"]]
        retry = await ask(ip.DRAFT_SYSTEM, user + corrections_block(corrections), ip.DRAFT_SCHEMA, "retry", DRAFT_MAX_TOKENS)
        calls["retry"] = 1
        if retry["data"] is not None:
            valid, problems = split(retry["data"].get("options"))
    rejected += [_rejected("validation", p, p["reasons"]) for p in problems]

    gate = asyncio.Semaphore(CHECK_CONCURRENCY)

    async def check(option: dict[str, Any]) -> Any:
        shown = {
            "kind": option["kind"],
            "horizon": option["horizon"],
            **{field: option[field] for field in PROSE_FIELDS},
            **({"report_quote": option["quote"]} if option.get("quote") else {}),
            "evidence": evidence_list(option["evidence"]),
            "confidence": option["confidence"],
        }
        async with gate:
            answer = await ask(
                ip.CHECK_SYSTEM, ip.check_user(shown, render_cited(index, pack, option["evidence"])),
                ip.CHECK_SCHEMA, "check", CHECK_MAX_TOKENS,
            )
        return answer["data"]

    readings = await asyncio.gather(*(check(o) for o in valid))
    calls["check"] = len(valid)
    added = []
    for option, reading in zip(valid, readings):
        reasons = _check_reasons(reading)
        if reasons is None:
            rejected.append(_rejected("check", option, ["the check call returned no reading"]))
        elif reasons:
            rejected.append(_rejected("check", option, reasons))
        else:
            added.append({**_kept(option, reading, index), "basis": basis_of[option["block"]]})

    result["options"] = base + added
    result.setdefault("additions", []).append({
        "promptVersion": ip.PROMPT_VERSION,
        "builtAt": now or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "blocks": asked,
        "model": getattr(call, "model", None),
        "servedBy": served,
        "calls": calls,
        "rejected": rejected,
    })
    return result


def estimate_additions(pack: dict[str, Any], kept: list[dict[str, Any]]) -> dict[str, Any]:
    """What the add call can cost at most: the draft and one retry each read
    the whole pack, and one check per block."""
    blocks = [b["id"] for b in pack["blocks"] if b["kind"] in BLOCK_TYPES]
    chars = len(ip.DRAFT_SYSTEM) + len(ip.add_user(blocks or ["-"], kept, render_pack(pack)))
    tokens = round(chars / CHARS_PER_TOKEN)
    read = tokens * INPUT_USD_PER_MTOK / 1e6
    draft = read + DRAFT_MAX_TOKENS * OUTPUT_USD_PER_MTOK / 1e6
    check = read + CHECK_MAX_TOKENS * OUTPUT_USD_PER_MTOK / 1e6
    return {"draftInputTokens": tokens, "draftInputUsd": read, "upperUsd": 2 * draft + len(blocks) * check}

def estimate(pack: dict[str, Any], n_min: int, n_max: int) -> dict[str, Any]:
    """What a run can cost at most, at Opus 5.5 list prices, before it starts.

    The draft, one retry and one top-up each read the whole pack and may write
    up to the draft ceiling. A check reads one option and the evidence it
    cites, never more than the pack, and may write up to the check ceiling.
    """
    chars = len(ip.DRAFT_SYSTEM) + len(ip.draft_user(render_pack(pack), n_min, n_max))
    tokens = round(chars / CHARS_PER_TOKEN)
    read = tokens * INPUT_USD_PER_MTOK / 1e6
    draft = read + DRAFT_MAX_TOKENS * OUTPUT_USD_PER_MTOK / 1e6
    check = read + CHECK_MAX_TOKENS * OUTPUT_USD_PER_MTOK / 1e6
    return {"draftInputTokens": tokens, "draftInputUsd": read, "upperUsd": 3 * draft + n_max * check}


def write_options(result: dict[str, Any], out_dir: Path) -> Path:
    path = Path(out_dir) / OPTIONS_FILE
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path


def book_run(run_id: str, country: str | None, usage: dict[str, int]) -> None:
    """One ledger row per run that reached the model. The footprint library has
    no profile for this model: the row records calls and tokens, and its energy
    as unavailable rather than guessed (as scripts/place_ber_lines.py does)."""
    if not usage.get("calls"):
        return
    append_event(
        component="dev_pipeline",
        provider="anthropic",
        model=MODEL,
        region="unknown",
        run_id=run_id,
        country=country,
        call_count=usage["calls"],
        cached_call_count=usage["cached"],
        energy_wh=0.0,
        water_ml=0.0,
        co2_geq=0.0,
        minerals_ugsbeq=0.0,
        source="unavailable",
        input_tokens=usage["input_tokens"] + usage["cache_read_tokens"] + usage["cache_write_tokens"],
        output_tokens=usage["output_tokens"],
    )


# ---------------------------------------------------------------------------
# The model
# ---------------------------------------------------------------------------


def claude_ready() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY") or os.getenv("ANTHROPIC_AUTH_TOKEN"))


class ClaudeCaller:
    """Claude Opus 5.5 with an answer bound to a JSON schema.

    Thinking is adaptive and the effort high. This model rejects sampling
    settings and a forced tool choice, so neither is sent. Server-side
    fallbacks are on: should Opus 5.5 decline, the API answers with another
    Claude model and the answer records which one. A finished answer is cached
    on disk by prompt, so a re-run costs nothing; a declined or cut-off answer
    is neither used nor cached.
    """

    provider, model, effort = "anthropic", MODEL, EFFORT

    def __init__(self, client: Any = None, cache_dir: Path | None = None):
        self._client = client
        self._owned = client is None
        self._cache_dir = Path(cache_dir) if cache_dir else CACHE_DIR / ip.CACHE_NAMESPACE
        self.usage = {
            "calls": 0, "cached": 0, "input_tokens": 0, "output_tokens": 0,
            "cache_read_tokens": 0, "cache_write_tokens": 0,
        }

    def _path(self, system: str, user: str, schema: dict[str, Any]) -> Path:
        shape = json.dumps(schema, sort_keys=True)
        key = hashlib.sha256(f"{system}\x00{user}\x00{MODEL}\x00{EFFORT}\x00{shape}".encode()).hexdigest()[:16]
        return self._cache_dir / f"{key}.json"

    async def __call__(self, system: str, user: str, schema: dict[str, Any], *, label: str, max_tokens: int) -> dict[str, Any]:
        path = self._path(system, user, schema)
        if path.exists():
            self.usage["cached"] += 1
            stored = json.loads(path.read_text())
        else:
            if self._client is None:
                import anthropic  # a dev dependency: the pipeline itself does not need it

                self._client = anthropic.AsyncAnthropic(max_retries=6)
            # Streamed, so a long answer does not run into the request timeout.
            async with self._client.beta.messages.stream(
                model=MODEL,
                max_tokens=max_tokens,
                system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
                messages=[{"role": "user", "content": user}],
                thinking={"type": "adaptive"},
                output_config={"effort": EFFORT, "format": {"type": "json_schema", "schema": schema}},
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            ) as stream:
                response = await stream.get_final_message()
            self.usage["calls"] += 1
            self.usage["input_tokens"] += response.usage.input_tokens or 0
            self.usage["output_tokens"] += response.usage.output_tokens or 0
            self.usage["cache_read_tokens"] += getattr(response.usage, "cache_read_input_tokens", 0) or 0
            self.usage["cache_write_tokens"] += getattr(response.usage, "cache_creation_input_tokens", 0) or 0
            texts = [block.text for block in response.content if block.type == "text"]
            stored = {"label": label, "model": response.model, "stop": response.stop_reason, "text": texts[-1] if texts else ""}
            if response.stop_reason == "end_turn":
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(stored, ensure_ascii=False))
        data = None
        if stored["stop"] == "end_turn":
            try:
                data = json.loads(stored["text"])
            except json.JSONDecodeError:
                data = None
        return {"data": data, "model": stored["model"], "stop": stored["stop"]}

    async def close(self) -> None:
        if self._owned and self._client is not None:
            await self._client.close()
