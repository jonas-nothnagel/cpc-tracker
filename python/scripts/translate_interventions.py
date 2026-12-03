"""
A country's recommendations in its page language: Panama's in Spanish,
Mongolia's in Mongolian (machine translation).

    uv run --frozen --directory python --extra dev python scripts/translate_interventions.py --country panama --locale es --dry-run
    CPC_CACHE_DIR=/path/to/main/python/output/.cache \\
        uv run --frozen --directory python --extra dev python scripts/translate_interventions.py --country panama --locale es

Reads the English list (`intervention_options.json`, written by
scripts/build_interventions.py) and writes `intervention_options.{locale}.json`
beside it, which the brief reads on that language's page
(src/lib/brief/interventions/load.ts). Only the prose is translated: each
option's title, intervention, reasoning, checkFirst and the strings of
check.unsupportedClaims. Everything else is copied as it stands, `id` and
`contentHash` included, so a reader's shortlist survives a change of language;
`basis` too, whose names the page writes in its own language from the brief's
lenses.

A quote from a national report keeps its wording. Where the report is written
in English and has a display translation into the page's language
(data/external/nr7_{iso3}.{locale}.json, scripts/translate_nr7.py), the quote
gains the part of that translation that renders it, kept only where it stands
there word for word; the page shows it beneath the English. A quote from a
report in another language (Panama's, in Spanish) is left as it is.

Every text is checked against its source: the same numbers, no em dash, none
of the words the tool does not use for a potential misalignment. A text that
fails is asked for once more with what failed; if it fails again, nothing is
written. The prompt is that of scripts/translate_snapshots.py, plus, for an
option resting on an evidence block, the name the brief uses in that language
(src/data/category-translations.ts) for each of the block's thematic areas or
human rights themes the text names, so the text and its panel agree; and, for
each of the country's documents a text names, the name the brief shows for it
in that language (the country config's display labels). Those two lines, one on
the names of units, the context given with an unsupported claim (a fragment of
the option's text), the retry's line and the quote's prompt are project-defined (2 December 2026) and recorded
in the sidecar `intervention_translation_meta.{locale}.json`.

Runs on the pipeline's model (LLM_MODEL in the project .env) and appends the
run's footprint to the ledger (python/output/footprint-ledger.jsonl, or
CPC_LEDGER_DIR), cached calls included.
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable

HERE = Path(__file__).resolve().parent
PYTHON = HERE.parent
REPO = PYTHON.parent
sys.path.insert(0, str(PYTHON))

from scripts.translate_snapshots import LOCALES, USER_TEMPLATE, build_system_prompt, diff_numbers  # noqa: E402

PROSE_FIELDS = ("title", "intervention", "reasoning", "checkFirst")
NAMESPACE = "intervention_translation_v1_{locale}"
QUOTE_NAMESPACE = "intervention_quote_v1_{locale}"
TEMPERATURE = 0.0
CATEGORIES_JSON = PYTHON / "data" / "categories.json"
CATEGORY_TS = REPO / "src" / "data" / "category-translations.ts"
REPORTS = PYTHON / "data" / "external"

# Project-defined prompt lines (2 December 2026), beside translate_snapshots' prompt.
UNITS_RULE = "- Write the names of units, such as hectares or tonnes, in {language}; only the numbers stay exactly as written."
GLOSSARY_RULE = "- Where the text names one of these, use the name given, capitalised only where it begins a sentence: {pairs}."
DOCUMENT_RULE = "- Where the text names one of these documents, use the name given: {pairs}."
CLAIM_CONTEXT = "- The text is a note on this recommendation, given for context only; return the translation of the note alone: {option}"
RETRY_NOTE = "\n\nAn earlier translation of it broke these rules: {issues}. Follow every rule."
# The translation of a quote is at least half its length (Mongolian runs
# 0.9 to 1.2 times the English on today's quotes).
QUOTE_MIN_SHARE = 0.5
QUOTE_SYSTEM = (
    "You are given a passage of a country's 7th National Report to the Convention on Biological Diversity "
    "in English, and the {language} translation of the whole text it comes from. Return the part of the "
    "{language} translation that translates the passage, copied exactly as it stands there. Return only "
    "that text, no quotes, no notes."
)
QUOTE_USER = "PASSAGE\n{quote}\n\n{language_upper} TRANSLATION OF THE WHOLE TEXT\n{whole}"

# Words the tool never uses for a potential misalignment (CLAUDE.md, guardrails).
BANNED = {
    "es": re.compile(r"\b(contradic\w*|conflict\w*|tensi[oó]n(es)?)\b", re.IGNORECASE),
    "mn": re.compile(r"зөрчил\w*", re.IGNORECASE),
}
CYRILLIC = re.compile("[Ѐ-ӿ]")
EM_DASH = "—"
SENTENCE_START = re.compile(r"(?:^|(?<!\.)[.!?]\s+)([^\W\d_])")
LATIN_WORD = re.compile(r"(?<![\w-])[a-z]{3,}(?![\w-])")
MIXED_SCRIPT = re.compile(r"\b(?=\w*[Ѐ-ӿ])(?=\w*[A-Za-z])\w+\b")
REF_ID = re.compile(r"(?<![\w-])[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+(?![\w-])")

Ask = Callable[[list[dict[str, Any]], str], Awaitable[list[str]]]


class TranslationRefused(Exception):
    """Texts that still broke the rules when asked for a second time."""


def prose_refs(option: dict) -> list[tuple[Any, Any, str]]:
    """Each translated text of an option as (container, key, locator)."""
    refs: list[tuple[Any, Any, str]] = [
        (option, field, field) for field in PROSE_FIELDS if isinstance(option.get(field), str)
    ]
    claims = (option.get("check") or {}).get("unsupportedClaims") or []
    refs += [(claims, i, f"check.unsupportedClaims[{i}]") for i, c in enumerate(claims) if isinstance(c, str)]
    return refs


def skeleton(file: dict) -> str:
    """The file with its prose and quote translations blanked: two lists that
    differ only in their prose have the same skeleton."""
    clone = copy.deepcopy(file)
    for option in clone.get("options") or []:
        for container, key, _loc in prose_refs(option):
            container[key] = None
        if isinstance(option.get("quote"), dict):
            option["quote"].pop("translation", None)
    return json.dumps(clone, ensure_ascii=False, sort_keys=True)


def glossary(locale: str) -> dict[str, tuple[str, str]]:
    """Every thematic area (GLOBE) and human rights theme by id: its English
    name and the name the brief shows for it in `locale`."""
    data = json.loads(CATEGORIES_JSON.read_text(encoding="utf-8"))
    english = {c["id"]: c["name"] for key in ("globe_categories", "hr_categories") for c in data[key]}
    entry = re.compile(
        r'\b((?:globe|hr)_\w+):\s*\{\s*es:\s*\{\s*name:\s*"([^"]+)"\s*\},\s*mn:\s*\{\s*name:\s*"([^"]+)"\s*\}',
        re.S,
    )
    localized = {m.group(1): {"es": m.group(2), "mn": m.group(3)} for m in entry.finditer(CATEGORY_TS.read_text(encoding="utf-8"))}
    missing = sorted(set(english) - set(localized))
    if missing:
        raise SystemExit(f"{CATEGORY_TS.name} has no {locale} name for {', '.join(missing)}")
    return {i: (english[i], localized[i][locale]) for i in english}


def block_names(option: dict, names: dict[str, tuple[str, str]]) -> list[tuple[str, str]]:
    """The categories of the evidence block an option rests on (its panel shows
    them by name), as (English, localized): the area and every area of a
    spending block, the themes of a human rights block."""
    basis = option.get("basis") or {}
    ids = [basis.get("area")] + [a.get("id") for a in basis.get("areas") or []] + [t.get("id") for t in basis.get("themes") or []]
    return [names[i] for i in dict.fromkeys(ids) if i in names]


def document_names(stem: str, locale: str) -> list[tuple[str, str]]:
    """The country's documents as the brief names them in `locale` (the country
    config's display labels), keyed by the English names a text may use: the
    full name without its note in brackets, and the medium name. Acronyms are
    left out; the prompt keeps them as they are."""
    path = PYTHON / "data" / f"{stem}-country-config.json"
    if not path.exists():
        return []
    bare = lambda name: re.sub(r"\s*\([^)]*\)\s*$", "", name or "").strip()  # noqa: E731
    out: dict[str, str] = {}
    for doc in json.loads(path.read_text(encoding="utf-8")).get("documentTypes") or []:
        labels = (doc.get("labels") or {}).get(locale) or {}
        name = labels.get("mediumLabel") or bare(labels.get("fullLabel"))
        for form in (bare(doc.get("fullLabel")), doc.get("mediumLabel")):
            if name and form and not form.isupper() and form != name:
                out.setdefault(form, name)
    return sorted(out.items(), key=lambda pair: -len(pair[0]))


def system_for(
    text: str, locale: str, names: list[tuple[str, str]], documents: list[tuple[str, str]] = (), context: str = ""
) -> str:
    """translate_snapshots' prompt, with the block's names and the documents' names this text uses."""
    named = [(en, loc) for en, loc in names if en.lower() in text.lower()]
    docs = [(en, loc) for en, loc in documents if en in text]
    # translate_snapshots' rule keeps "units exactly as written", read by the
    # model as keeping "hectares" in English.
    system = build_system_prompt(locale) + "\n" + UNITS_RULE.format(language=LOCALES[locale]["name"])
    if named:
        # Given as it stands inside a sentence: the model copies a capital it is given.
        system += "\n" + GLOSSARY_RULE.format(pairs="; ".join(f"{en} = {loc[:1].lower()}{loc[1:]}" for en, loc in named))
    if docs:
        system += "\n" + DOCUMENT_RULE.format(pairs="; ".join(f"{en} = {loc}" for en, loc in docs))
    if context:
        system += "\n" + CLAIM_CONTEXT.format(option=context)
    return system


def violations(source: str, translated: str, locale: str) -> list[str]:
    """What is wrong with a translation; empty when nothing is."""
    if not translated.strip():
        return ["empty translation"]
    issues = list(diff_numbers(source, translated))
    # An id the page turns into a link (a target, a pair) stays as it is.
    issues += [f"the id '{i}' missing" for i in sorted(set(REF_ID.findall(source)) - set(REF_ID.findall(translated)))]
    if "\n" in translated.strip() and "\n" not in source:
        issues.append("more than the text: a line break the text does not have")
    if EM_DASH in translated:
        issues.append("an em dash")
    banned = BANNED[locale].search(translated)
    if banned:
        issues.append(f"the word '{banned.group(0)}'")
    lower = lambda text: sum(letter.islower() for letter in SENTENCE_START.findall(text))  # noqa: E731
    if lower(translated) > lower(source):
        issues.append("a sentence begins in lower case")
    if translated.strip() == source.strip():
        issues.append("returned unchanged")
    elif locale == "mn" and not CYRILLIC.search(translated):
        issues.append("not in Mongolian script")
    elif locale == "mn":
        issues += [f"the word '{w}' mixes Latin and Cyrillic letters (write it in Cyrillic letters only)" for w in dict.fromkeys(MIXED_SCRIPT.findall(translated))]
        # A common English word left in Mongolian text ("thousand", "hectares");
        # names and acronyms are capitalised and stay.
        issues += [
            f"the English word '{w}' left in the text (translate every word; only numbers stay as written)"
            for w in dict.fromkeys(LATIN_WORD.findall(translated))
        ]
    return issues


def _norm(text: str) -> str:
    return " ".join((text or "").split())


async def translate_list(
    english: dict,
    locale: str,
    *,
    ask: Ask,
    overlay: dict[str, str] | None = None,
    documents: list[tuple[str, str]] = (),
) -> tuple[dict, dict]:
    """The list in `locale` and a report of the run. Raises TranslationRefused,
    writing nothing, when a text breaks the rules twice."""
    out = copy.deepcopy(english)
    names = glossary(locale)
    target = LOCALES[locale]["name"]
    refs = [(c, k, f"{o['id']}.{loc}", block_names(o, names), o) for o in out["options"] for c, k, loc in prose_refs(o)]
    sources = [c[k] for c, k, *_rest in refs]
    # A claim the second reading found unsupported is a fragment of the
    # option's text; read alone it can be misread ("each plant").
    english_text = {o["id"]: f"{o['title']}. {o['intervention']}" for o in english["options"]}

    def call(i: int, note: str = "") -> dict[str, Any]:
        text, (container, _key, _loc, block, option) = sources[i], refs[i]
        context = english_text[option["id"]] if isinstance(container, list) else ""
        return {
            "system": system_for(text, locale, block, documents, context),
            "user": USER_TEMPLATE.format(target=target, text=text) + note,
            "temperature": TEMPERATURE,
        }

    namespace = NAMESPACE.format(locale=locale)
    results = [(r or "").strip() for r in await ask([call(i) for i in range(len(sources))], namespace)]
    bad = [i for i, (s, r) in enumerate(zip(sources, results)) if violations(s, r, locale)]
    if bad:
        retry = [call(i, RETRY_NOTE.format(issues="; ".join(violations(sources[i], results[i], locale)))) for i in bad]
        for i, answer in zip(bad, await ask(retry, namespace + "_retry")):
            results[i] = (answer or "").strip()
    still = [f"{refs[i][2]}: {'; '.join(violations(sources[i], results[i], locale))}" for i in bad if violations(sources[i], results[i], locale)]
    if still:
        raise TranslationRefused("\n".join(still))
    for (container, key, *_rest), text in zip(refs, results):
        container[key] = text

    # A quote from a report in English, where the report has a translation
    # into this language: the part of it that renders the quote, word for word.
    quotes: dict[str, str] = {}
    quoted = [
        o for o in out["options"]
        if overlay and isinstance(o.get("quote"), dict) and not o["quote"].get("textEn") and o["quote"].get("row") in overlay
    ]
    if quoted:
        system = QUOTE_SYSTEM.format(language=target)
        calls = [
            {
                "system": system,
                "user": QUOTE_USER.format(quote=o["quote"]["text"], language_upper=target.upper(), whole=overlay[o["quote"]["row"]]),
                "temperature": TEMPERATURE,
            }
            for o in quoted
        ]
        for option, answer in zip(quoted, await ask(calls, QUOTE_NAMESPACE.format(locale=locale))):
            found = _norm(answer)
            if not found or found not in _norm(overlay[option["quote"]["row"]]):
                quotes[option["id"]] = "not word for word"
            elif len(found) < QUOTE_MIN_SHARE * len(option["quote"]["text"]):
                # A fragment of the translation stands in it word for word too.
                quotes[option["id"]] = "too short for the quote"
            else:
                option["quote"]["translation"] = found
                quotes[option["id"]] = "kept"

    assert skeleton(out) == skeleton(english), "a field outside the prose changed"
    return out, {"texts": len(sources), "retried": len(bad), "quotes": quotes}


def report_overlay(stem: str, locale: str) -> dict[str, str] | None:
    """The key challenges of each row of the country's 7th National Report in
    `locale`, where the report has a display translation into it."""
    for path in sorted(REPORTS.glob("nr7_*.json")):
        if not re.fullmatch(r"nr7_[a-z]{3}\.json", path.name):
            continue
        report = json.loads(path.read_text(encoding="utf-8"))
        if re.sub(r"[^a-z0-9]+", "-", str(report.get("country", "")).lower()).strip("-") != stem:
            continue
        translated = path.with_suffix(f".{locale}.json")
        if not translated.exists():
            return None
        rows = json.loads(translated.read_text(encoding="utf-8")).get("targets") or {}
        return {row: _norm(v["challenges"]) for row, v in rows.items() if (v or {}).get("challenges")}
    return None


def book_run(snapshot: dict, run_id: str, country: str) -> int:
    """One ledger row per model that made live calls; returns the rows written."""
    from src.footprint import append_event, electricity_zone

    rows = [
        row
        for row in snapshot.get("by_model") or []
        if int(row.get("call_count", 0) or 0) > int(row.get("cached_call_count", 0) or 0)
    ]
    for row in rows:
        append_event(
            component="dev_pipeline",
            provider="openai",
            model=row["model"],
            region=electricity_zone(),
            run_id=run_id,
            country=country,
            call_count=int(row.get("call_count", 0) or 0),
            cached_call_count=int(row.get("cached_call_count", 0) or 0),
            energy_wh=float(row.get("energy_wh", 0) or 0),
            water_ml=float(row.get("water_ml", 0) or 0),
            co2_geq=float(row.get("co2_geq", 0) or 0),
            minerals_ugsbeq=float(row.get("minerals_ugsbeq", 0) or 0),
            source=row.get("source") or "unavailable",
            **{f"{m}_{end}": row.get(f"{m}_{end}") for m in ("energy_wh", "water_ml", "co2_geq", "minerals_ugsbeq") for end in ("min", "max")},
        )
    return len(rows)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--country", required=True, help="panama, mongolia, ...")
    ap.add_argument("--locale", required=True, choices=sorted(LOCALES))
    ap.add_argument("--dry-run", action="store_true", help="print what would be sent; call nothing")
    args = ap.parse_args()

    from src.config import LLM_MODEL, resolve_out_dir

    out_dir = resolve_out_dir(args.country)
    if out_dir is None or not (out_dir / "intervention_options.json").exists():
        raise SystemExit(f"{args.country}: no intervention_options.json")
    english = json.loads((out_dir / "intervention_options.json").read_text(encoding="utf-8"))
    overlay = report_overlay(args.country, args.locale)
    target = LOCALES[args.locale]["name"]
    texts = [c[k] for o in english["options"] for c, k, _loc in prose_refs(o)]
    names = glossary(args.locale)
    documents = document_names(args.country, args.locale)
    used = [(en, loc) for en, loc in documents if any(en in t for t in texts)]
    named = sorted(
        {
            (en, loc)
            for o in english["options"]
            for c, k, _loc in prose_refs(o)
            for en, loc in block_names(o, names)
            if en.lower() in c[k].lower()
        }
    )
    prompts = {
        "system": build_system_prompt(args.locale),
        "user": USER_TEMPLATE,
        "unitsRule": UNITS_RULE.format(language=target),
        "glossaryRule": GLOSSARY_RULE,
        "documentRule": DOCUMENT_RULE,
        "claimContext": CLAIM_CONTEXT,
        "retryNote": RETRY_NOTE,
        "quoteSystem": QUOTE_SYSTEM.format(language=target),
        "quoteUser": QUOTE_USER,
    }
    print(f"{args.country} to {target}: {len(english['options'])} options, {len(texts)} texts, model {LLM_MODEL}")
    print(f"block names the texts use: {'; '.join(f'{en} = {loc}' for en, loc in named) or 'none'}")
    print(f"document names the texts use: {'; '.join(f'{en} = {loc}' for en, loc in used) or 'none'}")
    print(f"report translation for quotes: {'yes' if overlay else 'none'}")
    if args.dry_run:
        for key, value in prompts.items():
            print(f"\n--- {key}\n{value}")
        return 0

    from src.llm import call_llm_batch, get_footprint_tracker

    async def ask(calls: list[dict[str, Any]], namespace: str) -> list[str]:
        return await call_llm_batch(calls, cache_namespace=namespace, desc=f"{args.country} recommendations to {args.locale}")

    run_id = f"interventions-translation:{args.country}:{args.locale}"
    try:
        translated, report = asyncio.run(
            translate_list(english, args.locale, ask=ask, overlay=overlay, documents=documents)
        )
    except TranslationRefused as refused:
        booked = book_run(get_footprint_tracker().snapshot(), run_id, args.country)
        print(f"Nothing written; these texts broke the rules twice:\n{refused}\n{booked} ledger rows booked as {run_id}")
        return 1

    path = out_dir / f"intervention_options.{args.locale}.json"
    path.write_text(json.dumps(translated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    meta = {
        "note": "Machine translation of the English list for display; the prose only. Not read by a native speaker.",
        "source": "intervention_options.json",
        "sourceBuiltAt": english.get("builtAt"),
        "locale": args.locale,
        "model": LLM_MODEL,
        "temperature": TEMPERATURE,
        "date": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "prompts": prompts,
        "promptsProvenance": "translate_snapshots' prompt; the units, glossary and document rules, the claim context, the retry note and the quote prompt are project-defined, drafted with AI assistance on 2 December 2026. The names come from src/data/category-translations.ts and the country config's display labels.",
        "names": dict(named),
        "documentNames": dict(used),
        **report,
    }
    (out_dir / f"intervention_translation_meta.{args.locale}.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    booked = book_run(get_footprint_tracker().snapshot(), run_id, args.country)
    print(f"wrote {path.name}: {report['texts']} texts, {report['retried']} asked twice, quotes {report['quotes'] or 'none'}")
    print(f"{booked} ledger rows booked as {run_id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
