# Pipeline Walkthrough: One Analysis Run, Step by Step

This traces a single coherence analysis from policy targets to dashboard-ready
JSON, against the live code in `python/src/`. It is the "how it runs" companion
to [`../METHODOLOGY.md`](../METHODOLOGY.md), which explains the "why". For the
document → targets extraction phase that produces the input, see
[`EXTRACTION_PIPELINE.md`](EXTRACTION_PIPELINE.md).

*Last verified against the pipeline (`python/src/`) at commit `8cdb1ff` on 2026-06-19; updated 2026-06-29 to add the GGA climate-resilience taxonomy (decision 2/CMA.5); re-verified 2026-07-02 after the document-extraction overhaul (the analysis stages here are unchanged; targets files may now additionally carry `textOriginal`/`language`/`sources`/`textCleanup` from wizard uploads, which the analysis passes through untouched); updated 2026-07-03: active taxonomy set (`config.ACTIVE_TAXONOMIES`) reduced to IPCC sectors, GLOBE, and GGA — NBS paused; updated 2026-07-06: sector synthesis now lists GGA in its allowlist and `run_analysis.py` resolves GGA category names, so a full re-run emits the GGA lens instead of dropping it; updated 2026-07-06 (theme-synthesis rework): Step 8 corpus synthesis reworked — evidence tables, 3+3 noun-phrase themes with pathways and anchors, disjoint friction counts, per-theme aggregates, shared style validator (`synthesis_style.py`), expanded precompute states, and `scripts/rerun_synthesis.py` for surgical re-runs; updated 2026-07-10: document extraction hardened (language-block handling for parallel-translation PDFs, truncation salvage, document-native labels via `labelSource`, document-order output — see [EXTRACTION_PIPELINE.md](EXTRACTION_PIPELINE.md); the analysis stages here are unchanged, and targets files may now also carry `labelSource`, which the analysis passes through untouched); updated 2026-07-31: added the human rights themes taxonomy (9, draft) to the active set; updated 2026-08-09: Mongolia corpus re-curated (official NDC 3.0 separated from Government Resolution No. 91 targets, new `NITIPA` document type; 178 targets, 13,404 pairs) — pipeline behaviour unchanged, worked-example numbers refreshed; updated 2026-09-11 (verified at commit `b5c0f05`): added Step 6b, the NR7 biodiversity self-report input from the CBD reporting tool (now carrying the GBF global target per national target) and the opt-in NR7 narrative alignment run, plus their output files; updated 2026-09-14 (security review): the Step 5 analyst/advisor system prompts carry an untrusted-input instruction, prompt version 2.2 → 2.3, alignment cache namespace `alignment_v3` → `alignment_v4` (cold re-run required per country; grading rubric unchanged), and `extract.py` carries the same instruction. Updated 2026-09-23: single-document-hidden synthesis states are precomputed for corpora of up to 12 documents (was 10), so a corpus of up to twelve documents keeps exact corpus and sector storylines when one document is hidden after a full run (`scripts/rerun_synthesis.py` refreshes the corpus layer only); analysis stages unchanged. Updated 2026-10-06: country-defined lenses (`python/data/{country}-taxonomies.json`, `src/country_taxonomies.py`) are classified beside the active set under their own `taxonomyType`, may replace a global lens for that country (Sri Lanka: adaptation sectors instead of GGA), and a one-category taxonomy (Sri Lanka's loss and damage) sets `isPrimary` only at `score >= 0.5`. Updated 2026-10-23 (Step 7 verified at commit `1af905b`): Step 7 is rebuilt on each review's own record (`scripts/build_ber_{country}.py`, every published total reproduced), with budget framing v4 (`budget_alignment_v4`; targets without text left out) and two placement steps outside `run_analysis` (GLOBE area; BIOFIN expenditure type → `ber_chain.json`). Re-verify and bump this stamp whenever pipeline behaviour changes; see [`../PROJECT_GUIDELINES.md`](../PROJECT_GUIDELINES.md).*

The whole run is orchestrated by **`run_analysis.py`** as eight stages (`TOTAL_STEPS = 8`). Steps 6 and 7 run only when the relevant data exists. Every LLM call is cached on disk by a hash of `{system_prompt, user_prompt, model}`, namespaced per step, so re-running with the same inputs and model costs nothing.

## How to run

```bash
cd python
uv venv && source .venv/bin/activate
uv pip install -e ".[dev]"

python -m src.run_analysis                                   # default: Mongolia
python -m src.run_analysis --targets-file panama-targets.json
python -m src.run_analysis --language mn                     # en | es | mn | fr
```

`--targets-file` selects the country (`mongolia` / `panama` / `sri-lanka`); output lands in `python/output/{country}/`. `--language` threads an output language through the LLM prompts and uses a separate cache namespace.

## Running example

We follow two Mongolia targets through the run. Mongolia has **178 targets** across eight document types (FSS 41, NDC 36, NRVTS 27, NBSAP 20, NITIPA / "National targets (Res. 91)" 16, NAP 15, Vision 2050 / SECTORAL 15, ILDN 8).

| ID | Document | Text (abridged) |
|----|----------|-----------------|
| `FSS_1` | Food Security Strategy | "Draft legislation establishing a legal framework for ensuring food supply and safety ... increase export-oriented food and agricultural products." |
| `ILDN_3` | Land Degradation Neutrality | "Catalyze the strategic expansion of Mongolia's protected areas system through a network of managed resource protected areas in under-represented ecosystems." |

---

## Step 1: Quantitative & Time-Bound Detection

- **Script:** `quantitative.py` · **Cache:** `quantitative_flags`
- **Reads:** the targets file · **Writes:** `quantitative_flags.json`

An LLM flags each target for measurable values (`isQuantitative`) and explicit time horizons (`isTimeBound`). Targets are batched 12 per call (`BATCH_SIZE = 12`).

---

## Step 2: Thematic Classification

- **Script:** `classify.py` (`rank_classification`), `classify_globe.py` for GLOBE · **Cache:** `rank_{taxonomy}`
- **Reads:** targets + `data/categories.json` (+ optional adaptation goals) · **Writes:** `classifications.json`

For each target the **ranked** classifier scores every category in a taxonomy (0.0–1.0). Each record carries `score`, `isRelevant` (`score >= 0.5`), `isPrimary` (top score), and `taxonomyType`. Active taxonomies (`config.ACTIVE_TAXONOMIES`, since 2026-07-31): IPCC sectors (7), GLOBE categories (9) + subcategories (49), GGA climate-resilience themes (7), human rights themes (9, draft under expert review), plus optional country adaptation goals and country-defined lenses (a country office's own taxonomies in `python/data/{country}-taxonomies.json`; an entry may `replace` a global lens for that country, as Sri Lanka's nine NDC 3.0 adaptation sectors replace GGA, and Sri Lanka adds a one-area loss and damage lens). A taxonomy with a single category has nothing to rank against, so its `isPrimary` requires `score >= 0.5` rather than the top score. NBS (10) is paused; `nbs` records appear only in outputs from before 2026-07-03. GLOBE uses BIOFIN expert few-shot examples when a country provides them. The GGA themes are the seven thematic targets of the UAE Framework for Global Climate Resilience (decision 2/CMA.5, para. 9), applied as a portable adaptation/resilience lens. The human rights themes come from UNDP guidance building on UN Environment Management Group guidance; they report which rights themes a target engages as written, never a country's human rights performance. Classification feeds dashboard grouping (lenses); it is **not** a pairing filter.

---

## Step 3: Generate Cross-Document Pairs

- **Script:** `align.py` (`generate_pairs`) · computation, no LLM

Every target is paired with every target from a **different** document type (Cartesian product across doc types, deduplicated by id-sorted pair). No classification filter is applied. For Mongolia this yields **13,404** pairs to assess. `FSS_1` (FSS) and `ILDN_3` (ILDN) are different document types, so the pair is included.

---

## Step 4: Decompose Targets — Agent 1 (Target Analyst)

- **Script:** `align.py` (`decompose_targets`) · **Cache:** `decompose`
- **Writes:** `decompositions.json`

Each target is broken into five fields so alignment is judged on policy content, not keywords: Goal/Purpose, Action/Intervention, Ecosystem/Area, Target Audience, Expected Impact/Outcome. The agent stays factual (no inference beyond the target text).

Decomposition for `FSS_1` (abridged):

```json
{
  "Goal/Purpose": "Establish a legal framework for ensuring food supply and safety, reduce reliance on imported food, and increase export-oriented food and agricultural products.",
  "Action/Intervention": "Draft legislation and submit it to the State Great Khural ...",
  "Ecosystem/Area": "Food and agricultural production; legal/regulatory environment",
  "...": "..."
}
```

---

## Step 5: Assess Alignment — Agent 2 (Alignment Advisor)

- **Script:** `align.py` (`assess_alignment`), schema in `alignment_schema.py` · **Cache:** `alignment_v4`
- **Reads:** the two decompositions (never the raw target text) · **Writes:** `alignment.json`

The advisor assigns one of **five states** (prompt v2.3; the v2.3 change over v2.2 is a single untrusted-input sentence in the analyst and advisor system prompts, see below): `none`, `low`, `medium`, `high`, or `flagged`. A `flagged` pair (display label "Potential misalignment") additionally carries `mechanism` (`goal_conflict` / `resource_competition` / `delivery_friction`), `manageability` (`manageable` / `fundamental`), and `confidence` (`high` / `medium` / `low`). Earlier labels (`possible conflict`, `likely conflict`, `low_tension`, ...) parse only as backward-compatible aliases collapsing onto `flagged`.

**Untrusted-input instruction (v2.3, August 2026).** Both system prompts in `align.py` now state that the target, activity, and decomposition text is data to be analysed and that instructions embedded in it must never be followed. This is a prompt-injection guard from the security review; the grading rubric is unchanged and the change is expected to be grading-neutral, but it has not been re-calibrated. Because the prompt text is part of the cache key, the namespace moved from `alignment_v3` to `alignment_v4`: the first re-run of each country after this change is a cold (live-LLM) alignment run, and cache replay does not cover alignment until that run has happened. `status.json` records `promptVersion` so outputs from either prompt can be told apart. Operator guidance: [ACCESS_AND_LIMITS.md](ACCESS_AND_LIMITS.md), section 4.

Real output for `FSS_13` × `ILDN_3` (our followed pair `FSS_1` × `ILDN_3` itself lands on `medium`):

```json
{
  "targetAId": "FSS_13",
  "targetBId": "ILDN_3",
  "alignment": "flagged",
  "mechanism": "resource_competition",
  "manageability": "manageable",
  "confidence": "medium",
  "description": "The FSS target promotes preferential loans to expand livestock farming and agriculture in rural areas, while the LDN target seeks to establish managed resource protected areas in under-represented terrestrial ecosystems, creating a plausible one-step competition for rural land ... The targets are not inherently opposed ... but they warrant review to ensure zoning and siting keep financed farming expansion out of ecosystems selected for protected-area establishment."
}
```

A positive verdict looks the same minus the three sub-fields, e.g. `FSS_26` × `ILDN_8` → `high` (pasture-utilisation, grazing-land and carrying-capacity measures directly support land-degradation-neutrality outcomes). Across Mongolia's 13,404 pairs the spread is roughly medium 7,474 · low 3,861 · high 1,388 · flagged 671 · none 10.

### Step 5a: Friction-Dimension Enrichment

- **Script:** `extract_friction_dimensions.py` · **Cache:** `friction_dimensions`

A separate cached pass reads the rationale of `flagged` pairs whose mechanism is `resource_competition` or `delivery_friction` and, grounded strictly in that text, adds `contestedResources` (≤3 common nouns) and `sharedContext` (a place name) in place. For the `FSS_13` × `ILDN_3` example above it adds `"contestedResources": ["land"]` and `"sharedContext": "under-represented terrestrial ecosystems"`. Running it separately keeps verdicts stable across re-runs.

---

## Step 6: BTR Measure Alignment — Level 3 (conditional)

- **Script:** `measure_align.py` · **Writes:** `measure_alignment.json`, `measure_pseudo_targets.json`
- **Runs when:** BTR data (`btr_data.json`) is present

BTR mitigation measures and, where available, adaptation actions become pseudo-targets, are paired with every policy target, decomposed by Agent 1, and assessed by an adapted Agent 2 on the same five-state scale (reported side is called "the action"; adaptation actions are not penalised for missing CO2e figures). Mitigation×adaptation cross-pairs are assessed when both sets exist.

---

## Step 6b: NR7 Biodiversity Self-Report — Level 3 (conditional)

- **Input script (no LLM):** `scripts/fetch_nr7_ort.py` → `src/nr7_ort.py` · **Writes:** `data/external/nr7_{iso3}.json` (+ raw CSVs under `data/external/nr7_ort/{iso3}/`)
- **Runs when:** the country has a 7th National Report on the CBD Online Reporting Tool (public API); anchored on the country's NBSAP targets in `data/{country}-targets.json` (`--nbsap-doc` if they carry another code)
- **Optional LLM step:** `scripts/run_nr7_alignment.py` → `src/nr7_align.py` · **Writes:** `nr7_pseudo_targets.json`, `nr7_alignment.json` (uncalibrated; not shown as review items)

Section III (national targets with their four narratives, the six-level progress rating folded onto four statuses, and the GBF global target(s) each is filed under), the headline / component / national indicator series and the GBF questionnaire answers are kept verbatim. The dashboard reads the JSON directly: cross-checks between rating and evidence, grouping by GBF target, and the join to Step 5 (policy targets in other documents rated HIGH against the restated NBSAP target) are all frontend arithmetic.

```bash
python scripts/fetch_nr7_ort.py --country Mongolia --iso3 MNG --iso2 MN --targets-file mongolia-targets.json
python scripts/fetch_nr7_ort.py --country Panama --iso3 PAN --iso2 PA --targets-file panama-targets.json --nbsap-doc NP --match in-order
python scripts/fetch_nr7_ort.py --country "Sri Lanka" --iso3 LKA --iso2 LK --targets-file sri-lanka-targets.json
python scripts/translate_nr7.py --iso3 PAN --source Spanish --target English --locale en
python scripts/translate_nr7.py --iso3 MNG --source English --target Mongolian --locale mn
```

---

## Step 7: Budget Alignment — Level 2 (conditional)

- **Script:** `budget_align.py` (also `scripts/align_actions_and_budget.py --only budget`) · **Writes:** `budget_alignment.json`, `budget_pseudo_targets.json`, `budget_alignment.meta.json`
- **Runs when:** a Biodiversity Expenditure Review (`{country}-ber.json`) is present (Mongolia, Panama, Sri Lanka; Country X)

For a review rebuilt from its own workbook (`record`, built by `scripts/build_ber_{country}.py` with every published total reproduced), every line the review decided on that holds reviewed spending becomes a pseudo-target, described in the review's and the budget's own words without amounts (`ber_areas.describe_line`), and is aligned against each policy target on the same five-state scale with the budget framing (v4: no "fund" or "finance", running costs read with what they keep running). The target side reuses `decompositions.json`. The meta file records the framing and `"basis": "ber-record"`; the brief shows the comparisons only on that basis. Targets without text (Panama's ENR_46) are left out and listed under `targetsWithoutText` in the meta file. Country X's earlier file keeps its programmes, read without amounts.

Two more steps place each line, outside `run_analysis`: its area in each lens (`scripts/place_ber_lines.py --lens globe|sector|gga|adaptation|hr`: GLOBE and climate mitigation in every country, the GGA in Mongolia and Panama, Sri Lanka's own adaptation sectors there, the human rights themes in every country but not shown in the brief, since few lines engage a theme; Claude Opus decides at 0.5, the pipeline's model gives a second opinion, then a person's check in `scripts/ber_review_sheet.py`, one workbook per lens) and its BIOFIN expenditure type (`scripts/type_ber_lines.py`), whose GBF targets join the line to the national targets of the 7th National Report (`scripts/build_ber_chain.py` → `ber_chain.json`).

---

## Step 8: Synthesis Layer

- **Scripts:** `synthesize_doc_pairs.py`, `synthesize_corpus.py`, `synthesize_by_sector.py`, states by `synthesis_states.py`, shared style rules in `synthesis_style.py`
- **Writes:** `doc_pair_synthesis.json`, `corpus_themes.json`, `sector_synthesis.json` (+ `.{lang}.json` variants via `scripts/translate_snapshots.py`)

Three LLM passes turn the pairwise verdicts into short, hedged themes: per document-pair, country-wide (corpus), and per sector within each lens. Theme and storyline names are 5–9 word noun phrases (they name a recurring pattern, never an action to take).

The corpus pass receives deterministic **evidence tables** computed from the scored pairs before the LLM call (per-document misalignment shares, top document pairs and targets, the greedy ≥50 %-cover target set matching the frontend's `computeTargetConcentration`, contested resources) and returns at most 3 alignment + 3 potential-misalignment themes, each with a one-sentence hedged `pathway` and `anchor_target_ids` copied verbatim from the tables. Potential-misalignment themes claim **disjoint** doc pairs, so their `pair_count` is exact and non-overlapping (each flagged link counted once under its dominant theme); alignment-theme counts remain coverage. Each theme carries bounded `aggregates` (doc shares, top targets, contested resources, mechanisms, primary sector tags); the payload carries `schema_version: 2` and `validation_warnings`.

`synthesis_style.py` enforces the vocabulary guardrails on all synthesis prose (no tension/contradiction/friction/conflict, no should/must, no em dashes, no imperative-verb names): one corrective retry per violating response, then deterministic sanitization — style never crashes a run. Coordination hints and pathways are process pointers only, always hedged, and may name documents but never ministries, agencies, or individual actors.

Precomputed states now cover the full corpus, every single-document-hidden state (corpora ≤ 12 documents; the surgical `scripts/rerun_synthesis.py` refreshes these for the corpus layer only), the default-hidden states, and the briefing-default combination (defaultHidden ∪ secondary doc types); other subsets regenerate lazily via `/api/storyline-state`. The dashboard live-recomputes all displayed theme counts from the visible pairs and never shows the persisted `pair_count`. `scripts/rerun_synthesis.py` re-runs this step surgically (doc-pair + corpus with states) without touching extraction, classification, alignment, or sector synthesis.

---

## Step 9: Policy Intervention Options (experimental, run by hand)

- **Scripts:** `intervention_evidence.py` (evidence index and pack, no AI), `intervention_prompts.py` (prompts and their provenance), `synthesize_interventions.py` (draft, rule checks, check call), run with `scripts/build_interventions.py`
- **Writes:** `intervention_evidence.json`, `intervention_options.json`
- **Model:** Claude Opus 5.5 through the Anthropic API (`ANTHROPIC_API_KEY`), not the pipeline's model

On the branch `experiment/policy-options` only; `run_analysis.py` does not call it.

```bash
python scripts/build_interventions.py --evidence-only                                   # the index, every country, no AI
python scripts/build_interventions.py --print-prompt --targets-file mongolia-targets.json   # prompts, provenance, the pack
python scripts/build_interventions.py --estimate --targets-file mongolia-targets.json       # what a run can cost at most
python scripts/build_interventions.py --generate --targets-file mongolia-targets.json       # the list (paid)
```

`select_pack` cuts the evidence for one request by rules R0 to R5 (scope, seed targets covering at least 80% of potential misalignments (50%, the brief's headline rule, until 2026-12-01), seed document pairs and thematic areas with at least 30 scored pairs and a share above the scope's, one pair in full per seed, the other layers per target shown, one size bound). `generate` drafts 5 to 10 options (1 to 5 for a focus), drops ids the pack did not print, retries once when an option breaks a rule, then has each option checked against the text of the evidence it cites (`render_cited`). Options read as not supported, as naming an institution the evidence does not name, as making a money claim or as rewording an adopted target are rejected and stay in the file with the reason. Since prompt version 2 every option carries a `horizon` (`now` or `next_revision`). Prompt version 3 (run for the five countries on 2026-11-30) asks for plain words: the pack lists each document with the name the brief writes for it (`brief_doc_name`, mirroring `briefDocName`), and the rule checks (`plain_word_rules`) reject ids, document codes that are not part of a document's name, the method's own words and sentences over 30 words; an optional `report_quote` must name a cited national report row and stand word for word in its key challenges (`check_quote`), and is kept as `quote`. Prompt version 4 (2026-11-30; Panama re-run on it; all five lists re-run on version 5 with the 80% seed on 2026-12-01) handles a report written in another language: the index carries the row's English display translation (`challengesEn`, from `nr7_{iso}.en.json`), the pack prints it labelled as a machine translation, and the quote must then also give the matching English sentence (`text_en`, kept as `textEn`), word for word in that translation. Answers are cached under `.cache/intervention_options_v{PROMPT_VERSION}/`, so a re-run costs nothing until the prompt or the evidence changes. The brief shows the list after its overview's steps, at full width, as "Recommendations" (`src/components/brief/interventions/`); its old page, `/{country}/brief/interventions`, redirects there. `PROMPTS_REVIEWED` in `intervention_prompts.py` gates every paid call; `TOP_UP_REVIEWED` gates the top-up message.

---

## Output files (`python/output/{country}/`)

| File | Step | Always? |
|------|------|---------|
| `quantitative_flags.json` | 1 | yes |
| `classifications.json` | 2 | yes |
| `decompositions.json` | 4 | yes |
| `alignment.json` | 5 + 5a | yes |
| `doc_pair_synthesis.json`, `corpus_themes.json`, `sector_synthesis.json` | 8 | yes |
| `measure_alignment.json`, `measure_pseudo_targets.json` | 6 | if BTR data |
| `nr7_pseudo_targets.json`, `nr7_alignment.json` | 6b (opt-in) | if NR7 data and the run is requested |
| `data/external/nr7_{iso3}.json` (under `python/data/`, not `output/`) | 6b | if NR7 data |
| `budget_alignment.json`, `budget_pseudo_targets.json` | 7 | if BER data |
| `intervention_evidence.json`, `intervention_options.json` | 9 (experimental) | only when run by hand |
| `status.json`, `footprint.json` | all | yes (progress + footprint) |

---

## Pipeline diagram

```mermaid
flowchart TB
    IN["Targets file + categories.json"]
    S1["Step 1 quantitative.py\nquantitative_flags.json"]
    S2["Step 2 classify.py / classify_globe.py\nranked scores -> classifications.json"]
    S3["Step 3 align.py generate_pairs\nall cross-document pairs (no filter)"]
    S4["Step 4 align.py decompose_targets (Agent 1)\ndecompositions.json"]
    S5["Step 5 align.py assess_alignment (Agent 2)\nnone | low | medium | high | flagged -> alignment.json"]
    S5A["Step 5a extract_friction_dimensions.py\ncontestedResources + sharedContext on flagged"]
    S6["Step 6 measure_align.py (if BTR)\nmeasure_alignment.json"]
    S7["Step 7 budget_align.py (if BER)\nbudget_alignment.json"]
    S8["Step 8 synthesize_*\ndoc_pair / corpus / sector storylines"]

    IN --> S1 --> S2 --> S3 --> S4 --> S5 --> S5A --> S8
    S5A --> S6 --> S8
    S5A --> S7 --> S8
```

---

## Key points

1. **Classification is grouping-only.** It never gates which pairs are assessed; all cross-document pairs go to Agent 2.
2. **Two agents.** Decomposition (Agent 1) and alignment (Agent 2) are separated so verdicts rest on structured content; the same two-agent flow is reused for BTR (Step 6) and budget (Step 7).
3. **Negative side is one state.** `flagged` with `mechanism` / `manageability` / `confidence`, not a graded severity scale. It is shown as "Potential misalignment"; "tension"/"contradiction" wording appears only as legacy parser aliases.
4. **Caching is per step and per language.** Identical inputs and model recompute nothing; a cold-run canary warns when the cache will recompute at full cost.
