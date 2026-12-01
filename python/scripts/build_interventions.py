"""Policy intervention options: evidence index, prompts and pack, and the lists.

Experimental workstream. Only --generate calls a model (Claude Opus 5.5 through
the Anthropic API); it prints what the run can cost at most before it starts,
and books the run in the footprint ledger.

    # what one country's list can cost at most; no model call
    python scripts/build_interventions.py --estimate --targets-file mongolia-targets.json

    # draft, check and write intervention_options.json beside the alignment
    python scripts/build_interventions.py --generate --targets-file mongolia-targets.json

    # a list for a reader's focus goes to a file of its own
    python scripts/build_interventions.py --generate --targets-file mongolia-targets.json \
        --focus area:6 --out /tmp/options-area-6.json

    # write intervention_evidence.json beside each country's alignment.json
    python scripts/build_interventions.py --evidence-only
    python scripts/build_interventions.py --evidence-only --targets-file mongolia-targets.json

    # print the prompts, their provenance and one country's evidence pack
    python scripts/build_interventions.py --print-prompt --targets-file mongolia-targets.json
    python scripts/build_interventions.py --print-prompt --targets-file panama-targets.json \
        --docs NP,PEG --focus docPair:NP:PEG

A focus is ``docPair:<docA>:<docB>``, ``area:<categoryId>`` or ``target:<targetId>``.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import all_targets_files, resolve_out_dir, stem_for  # noqa: E402
from src.intervention_evidence import (  # noqa: E402
    build_evidence_index,
    render_pack,
    select_pack,
    write_evidence_index,
)
from src.intervention_prompts import (  # noqa: E402
    CHECK_SYSTEM,
    DRAFT_SYSTEM,
    PROMPT_VERSION,
    draft_user,
    provenance,
)
from src.synthesize_interventions import (  # noqa: E402
    CHARS_PER_TOKEN,
    INPUT_USD_PER_MTOK,
    OUTPUT_USD_PER_MTOK,
    ClaudeCaller,
    book_run,
    claude_ready,
    estimate,
    generate,
    write_options,
)

# The director's wording: "5-10 policy options" for a country. A focus asks for fewer.
COUNTRY_OPTIONS = (5, 10)
FOCUS_OPTIONS = (1, 5)

# Claude Opus 5.5 list prices for cached input, US$ per million tokens: a read
# of a cached prefix and the write that stores it. For the cost line only.
CACHE_READ_USD_PER_MTOK = 0.20
CACHE_WRITE_USD_PER_MTOK = 5.0
# The project lead's rule (16 November 2026): a run estimated above this stops and asks first.
ASK_ABOVE_USD = 100.0


def parse_focus(raw: str | None) -> dict[str, str] | None:
    if not raw:
        return None
    kind, _, rest = raw.partition(":")
    if kind == "docPair" and rest.count(":") == 1:
        a, b = rest.split(":")
        return {"type": "docPair", "a": a, "b": b}
    if kind in ("area", "target") and rest:
        return {"type": kind, "id": rest}
    raise SystemExit(f"cannot read --focus {raw!r}: use docPair:A:B, area:ID or target:ID")


def review_text(stem: str, docs: list[str] | None, focus: dict[str, str] | None) -> str:
    index = build_evidence_index(stem)
    pack = select_pack(index, docs=docs, focus=focus)
    n_min, n_max = FOCUS_OPTIONS if focus else COUNTRY_OPTIONS
    user = draft_user(render_pack(pack), n_min, n_max)
    chars = len(DRAFT_SYSTEM) + len(user)
    tokens = chars / CHARS_PER_TOKEN
    parts = [
        f"# Policy intervention options: prompts and evidence pack ({index['countryName']})",
        f"Prompt version {PROMPT_VERSION}. Evidence hash {index['evidenceHash']}. No model has been called.",
        "## Where each block of prompt text comes from",
        "\n".join(f"- {row['block']}: {row['source']}" for row in provenance()),
        "## Draft prompt (system), verbatim",
        "```text\n" + DRAFT_SYSTEM + "\n```",
        "## Check prompt (system), verbatim",
        "```text\n" + CHECK_SYSTEM + "\n```",
        "## What the selection kept",
        "\n".join(
            [
                f"- Documents: {', '.join(pack['scope']['docs'])}",
                f"- Scored pairs {pack['totals']['scored']}, potential misalignments {pack['totals']['flagged']} "
                f"({pack['totals']['share'] * 100:.1f}%)",
                *(
                    f"- Seed {s['type']} {s['id']}: {s['flagged']} of {s['scored']} ({s['share'] * 100:.1f}%), rule {s['rule']}"
                    for s in pack["seeds"]
                ),
                f"- Blocks kept {len(pack['blocks'])}, left out for length: {', '.join(pack['truncated']) or 'none'}",
                f"- Draft call input: {chars:,} characters, about {tokens:,.0f} tokens, "
                f"about US${tokens / 1_000_000 * INPUT_USD_PER_MTOK:.2f} at Opus 5.5 list price",
            ]
        ),
        "## Draft call (user message), verbatim",
        "```text\n" + user + "\n```",
    ]
    return "\n\n".join(parts) + "\n"


def spent_usd(usage: dict[str, int]) -> float:
    return (
        usage["input_tokens"] * INPUT_USD_PER_MTOK
        + usage["cache_read_tokens"] * CACHE_READ_USD_PER_MTOK
        + usage["cache_write_tokens"] * CACHE_WRITE_USD_PER_MTOK
        + usage["output_tokens"] * OUTPUT_USD_PER_MTOK
    ) / 1e6


def estimate_line(stem: str, pack: dict, bounds: tuple[int, int]) -> tuple[str, float]:
    est = estimate(pack, *bounds)
    line = (
        f"{stem}: the draft call reads about {est['draftInputTokens']:,} tokens (US${est['draftInputUsd']:.2f}). "
        f"With one retry, one top-up and {bounds[1]} checks, each at its ceiling, the run costs at most "
        f"US${est['upperUsd']:.2f} at Opus 5.5 list prices."
    )
    return line, est["upperUsd"]


async def run_generate(stem: str, docs: list[str] | None, focus: dict[str, str] | None, out: Path | None) -> None:
    index = build_evidence_index(stem)
    pack = select_pack(index, docs=docs, focus=focus)
    bounds = FOCUS_OPTIONS if focus else COUNTRY_OPTIONS
    line, upper = estimate_line(stem, pack, bounds)
    print(line)
    if upper > ASK_ABOVE_USD:
        raise SystemExit(f"above US${ASK_ABOVE_USD:.0f}: ask the project lead before running this")
    if not claude_ready():
        raise SystemExit("ANTHROPIC_API_KEY is not set: this step runs on Claude Opus 5.5 and has no other model yet")

    run_id = f"interventions:{stem}" + (":" + ":".join(focus.values()) if focus else "")
    caller = ClaudeCaller()
    try:
        result = await generate(index, pack, n_min=bounds[0], n_max=bounds[1], call=caller)
    finally:
        # Whatever reached the model is booked, also when the run stops half-way.
        book_run(run_id, stem, caller.usage)
        await caller.close()

    if out:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        path = out
    else:
        write_evidence_index(stem)
        path = write_options(result, resolve_out_dir(stem))
    usage = caller.usage
    print(f"{stem}: status {result['status']}, {len(result['options'])} options kept, {len(result['rejected'])} rejected")
    print(f"  calls {result['calls']}, answered by {', '.join(result['servedBy']) or 'no model'}")
    print(
        f"  model calls {usage['calls']} ({usage['cached']} from the cache), "
        f"{usage['input_tokens'] + usage['cache_read_tokens'] + usage['cache_write_tokens']:,} tokens in, "
        f"{usage['output_tokens']:,} out, about US${spent_usd(usage):.2f}; "
        + (f"booked as {run_id}" if usage["calls"] else "nothing to book")
    )
    print(f"  wrote {path}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--targets-file", action="append", help="a country's targets file; repeatable (default: every country)")
    parser.add_argument("--evidence-only", action="store_true", help="write intervention_evidence.json and stop")
    parser.add_argument("--print-prompt", action="store_true", help="print prompts, provenance and the evidence pack")
    parser.add_argument("--estimate", action="store_true", help="print what a run can cost at most; no model call")
    parser.add_argument("--generate", action="store_true", help="draft, check and write one country's list (paid)")
    parser.add_argument("--docs", help="comma-separated document ids (default: the brief's default selection)")
    parser.add_argument("--focus", help="docPair:A:B, area:ID or target:ID")
    parser.add_argument("--out", type=Path, help="write to this file (required for --generate with --docs or --focus)")
    args = parser.parse_args()
    if not (args.evidence_only or args.print_prompt or args.estimate or args.generate):
        parser.error("pass one of --evidence-only, --print-prompt, --estimate or --generate")

    stems = [stem_for(f) for f in (args.targets_file or all_targets_files())]
    docs = [d.strip() for d in args.docs.split(",")] if args.docs else None
    focus = parse_focus(args.focus)
    if args.estimate:
        for stem in stems:
            if resolve_out_dir(stem) is None:
                print(f"{stem}: no analysis on disk, skipped")
                continue
            pack = select_pack(build_evidence_index(stem), docs=docs, focus=focus)
            print(estimate_line(stem, pack, FOCUS_OPTIONS if focus else COUNTRY_OPTIONS)[0])
    if args.generate:
        if len(stems) != 1:
            parser.error("--generate takes exactly one --targets-file")
        if (docs or focus) and not args.out:
            parser.error("--generate with --docs or --focus needs --out: only the default list sits beside the alignment")
        asyncio.run(run_generate(stems[0], docs, focus, args.out))
        return
    if args.evidence_only:
        for stem in stems:
            if resolve_out_dir(stem) is None:
                print(f"{stem}: no analysis on disk, skipped")
                continue
            path = write_evidence_index(stem)
            print(f"{stem}: wrote {path} ({path.stat().st_size / 1_000_000:.1f} MB)")
    if args.print_prompt:
        if len(stems) != 1:
            parser.error("--print-prompt takes exactly one --targets-file")
        text = review_text(stems[0], docs, focus)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(text, encoding="utf-8")
            print(f"wrote {args.out}")
        else:
            print(text)


if __name__ == "__main__":
    main()
