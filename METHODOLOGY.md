# Methodology: Nature-Climate Policy Coherence Analysis

> How PACE (Policy Alignment and Coherence Explorer) analyzes alignment between national policy targets.

*Based on the methodology developed through UNDP's Nature-Climate Policy Coherence initiative, with enhancements for the automated web-based tool.*

*Last verified against the pipeline (`python/src/`) at commit `8cdb1ff` on 2026-06-19; updated 2026-06-29 to add the GGA climate-resilience taxonomy (decision 2/CMA.5); re-verified 2026-07-02 after the document-extraction overhaul (English-first extraction output, quote-in-document validation — see [docs/EXTRACTION_PIPELINE.md](docs/EXTRACTION_PIPELINE.md); the analysis stages described here are unchanged); updated 2026-07-03: the active taxonomy set (`ACTIVE_TAXONOMIES` in `python/src/config.py`) is reduced to IPCC sectors, GLOBE, and GGA — NBS classification is paused; updated 2026-07-06: sector synthesis (`synthesize_by_sector.py`) now lists GGA in its allowlist and `run_analysis.py` resolves GGA category names, so a full re-run emits the GGA lens instead of dropping it; updated 2026-07-06 (theme-synthesis rework): Step 8 corpus synthesis produces up to 3+3 noun-phrase themes grounded in deterministic evidence tables, with disjoint counting for potential-misalignment themes, per-theme aggregates, a style validator with corrective retry, and expanded precomputed visibility states — see the Step 8 section; updated 2026-07-10: document extraction hardened (language-block handling for parallel-translation PDFs, truncation salvage, document-native labels via `labelSource`, document-order output — see [docs/EXTRACTION_PIPELINE.md](docs/EXTRACTION_PIPELINE.md); the analysis stages described here are unchanged); updated 2026-07-31: added the human rights themes taxonomy (9 themes, UNDP guidance, DRAFT under expert review) to `ACTIVE_TAXONOMIES`, the sector-synthesis allowlist, and the dashboard lenses; updated 2026-08-09: Mongolia corpus re-curated after a provenance audit — the official NDC 3.0 (2025) targets and the domestic Government Resolution No. 91 targets (new `NITIPA` document type) are now separated, 178 targets across eight document types (pipeline behaviour unchanged; worked-example numbers refreshed); updated 2026-08-27: the human rights lens no longer lists targets without a clear theme as a row and states the lens scope instead (dashboard presentation only; pipeline behaviour unchanged); updated 2026-09-11 (verified at commit `b5c0f05`): added Step 6b, the NR7 biodiversity self-report pulled from the CBD reporting tool (no LLM in the input; the GBF global target per national target is now carried), its join to the Step 5 alignment, and the opt-in, uncalibrated NR7 narrative alignment run; updated 2026-09-14 (security review): the Step 5 analyst and advisor system prompts in `align.py` now instruct the model to treat target text as untrusted data and never follow instructions embedded in it, moving the prompt to version 2.3 and the alignment cache namespace to `alignment_v4`; the five-state scale and the rubric are unchanged, but the first re-run of each country is a cold alignment run and the change has not yet been re-calibrated (see [docs/ACCESS_AND_LIMITS.md](docs/ACCESS_AND_LIMITS.md), section 4). Updated 2026-09-23: document include/exclude states are precomputed for every single-document hide in corpora of up to 12 documents (was 10). Updated 2026-10-06: country-defined lenses — a country may set its own taxonomies in `python/data/{country}-taxonomies.json` (`python/src/country_taxonomies.py`), classified beside the global ones; Sri Lanka's adaptation sectors stand in for GGA on Sri Lanka, and its one-area loss and damage lens counts a target only when its relevance score reaches the 0.5 threshold (see "Country-defined lenses" below). Updated 2026-10-30: the NR7 now covers Mongolia, Panama and Sri Lanka in the brief (Step 6b), with no LLM in the join; Panama's national targets are matched to the Nature Pledge on shared words in document order, and Sri Lanka's report, filed mostly under GBF targets, reaches its national targets through the CBD's national-target records. Updated 2026-10-23 (Step 7 verified at commit `1af905b`): budget alignment is rebuilt on each review's own record (an adapter per country that reproduces every published total), with a GLOBE area per line (two models, then a person's check), the line × target comparison on budget framing v4 (cache namespace `budget_alignment_v4`; targets without text left out), and the official chain from a line's BIOFIN expenditure type through the GBF to the national targets of the 7th National Report; see Step 7. Updated 2026-11-18: Step 7 places each budget line in the climate lenses too, by GLOBE's rule (climate mitigation in Mongolia, Panama and Sri Lanka; the GGA in Mongolia and Panama; Sri Lanka's own adaptation sectors there), and the brief reads the areas in its lens. Updated 2026-12-01: added Step 9, policy recommendations, an experimental step run by hand and outside the standard pipeline. Updated 2026-12-02: Step 7 places each budget line in the human rights themes too, with the targets' human rights scoring guidance read for budget lines; few lines engage a theme, and the brief shows no human rights lens on the reviewed spending. This document must be re-verified whenever pipeline behaviour changes; see [PROJECT_GUIDELINES.md](PROJECT_GUIDELINES.md).*

---

## Overview

The analysis pipeline takes a set of **policy targets** from multiple national documents (NDC, NBSAP, NAP, LDN, sectoral) and assesses them across the tool's three analytical levels:

1. Which **policy theme(s)** each target relates to, across multiple expert taxonomies
2. Which targets across different documents **align with each other**, and how strongly (Level 1, policy coherence)
3. Whether **government budget programmes** match the policy targets (Level 2, financial alignment, where budget data exists)
4. Whether **reported implementation measures** (BTR) genuinely implement the targets (Level 3, implementation progress, where BTR data exists)
5. Whether targets include **measurable outcomes** and **time-bound commitments**
6. How coherent different **document types** are with each other overall, with short hedged storylines synthesising the patterns

The pipeline combines **LLM-based analysis** with deterministic **graph-based computations**. The LLM is provider-agnostic via `LLM_BASE_URL` / `LLM_MODEL`: the development default is `openai/gpt-4o-mini` through OpenRouter, and production runs on UNDP's private Azure OpenAI (gpt-5.4).

---

## Pipeline Steps

```
Input: Policy targets (text + source document type)
  │
  ├─ Step 1: Quantitative & Time-Bound Detection (LLM)
  │     └─ Are there numbers, percentages, deadlines?
  │
  ├─ Step 2: Thematic Classification (LLM)
  │     ├─ IPCC sectors (7), GLOBE categories (9) + subcategories (49)
  │     ├─ GGA climate-resilience themes (7); human rights themes (9, draft)
  │     ├─ optional country adaptation goals; optional country-defined lenses
  │     │  (Sri Lanka: adaptation sectors (9) instead of GGA; loss and damage (1))
  │     └─ ranked dual-mode (primary + relevant); active set: config.ACTIVE_TAXONOMIES
  │
  ├─ Step 3: Cross-Document Pair Generation (computation)
  │     └─ All cross-document pairs (classification is for grouping only)
  │
  ├─ Step 4: Target Decomposition — Agent 1 (LLM)
  │     └─ Break each target into structured components
  │
  ├─ Step 5: Pairwise Alignment Assessment — Agent 2 (LLM)        [Level 1]
  │     ├─ 5-state scale: none / low / medium / high / flagged
  │     └─ Step 5a: friction enrichment on flagged pairs (LLM)
  │
  ├─ Step 6: BTR Measure-Target Alignment (LLM, if BTR data)      [Level 3]
  │     └─ Assess implementation coherence between measures and targets
  │
  ├─ Step 7: Budget-Target Alignment (LLM, if budget data)        [Level 2]
  │     └─ Do government budget programmes match policy targets?
  │
  ├─ Step 8: Synthesis Layer (LLM)
  │     └─ Doc-pair, corpus, and per-sector storylines (hedged)
  │
  └─ Derived Metrics (frontend computation)
        ├─ Document coherency scores
        └─ Aggregated visualizations
```

---

## Step 1: Quantitative and Time-Bound Detection

**Purpose:** Identify targets that include measurable outcomes or specific deadlines — indicators of implementation readiness.

**Method:** An LLM evaluates each target for:

- **isQuantitative** — Does the target contain explicit numeric values? (percentages, counts, amounts like "30%", "50 million tons", "20,000 hectares")
- **isTimeBound** — Does the target reference a specific time horizon? (years like "by 2030", timeframes like "2024–2025")

Administrative references (e.g., "Article 2", "Target 3") are explicitly excluded.

**Implementation:** Targets are batched (12 per LLM call) to reduce API calls. The LLM returns structured JSON with the extracted phrases for highlighting in the dashboard.

**Background:** The original methodology used spaCy NLP (part-of-speech tagging, named entity recognition for CARDINAL/DATE entities) with exclusion rules. The current implementation uses LLM-based detection, which is multilingual, requires no additional NLP dependencies, and handles edge cases more robustly.

**Output:** `quantitative_flags.json` — for each target: `isQuantitative`, `isTimeBound`, and extracted phrase details.

---

## Step 2: Thematic Classification

**Purpose:** Map each target to predefined expert taxonomies. This identifies thematic coverage and gaps, and provides the grouping dimensions (lenses) used in dashboard visualizations (bar charts, chord diagram, sector views).

**Method:** The classifier is **ranked and dual-mode**. For each target the LLM scores every category in a taxonomy on a 0.0–1.0 relevance scale, and each (target, category) record carries:

- `score` — relevance from 0.0 (no relevance) to 1.0 (primarily and explicitly about this category)
- `isRelevant` — `true` when `score >= RELEVANCE_THRESHOLD` (0.5, hard-coded in `classify.py`)
- `isPrimary` — `true` for the single highest-scoring category per target

Dashboard surfaces choose a mode intentionally: **primary** for ranking ("what is this target mainly about?") and **relevant** for breadth ("everything this target touches"). The two modes are never mixed in a single view, because relevant tags carry different scores.

**Categories are pre-defined by experts and traced to a primary source, never LLM-drafted.** The set of taxonomies the pipeline classifies against is `ACTIVE_TAXONOMIES` in `python/src/config.py` — since 2026-07-31: **IPCC sectors, GLOBE, GGA, and human rights themes** (plus optional country-specific adaptation goals and country-defined lenses). The taxonomies:

### Nature-Based Solutions Categories (10) — paused since 2026-07-03

Not classified in new runs (removed from `ACTIVE_TAXONOMIES` until the taxonomy strategy is revisited); outputs produced before that date still contain `nbs` records. Retained here for reference. Derived from the IPCC Special Report on Climate Change and Land and Griscom et al. (Natural Climate Solutions):

| Category | Examples |
|----------|----------|
| Protection, management, and restoration of marine and coastal habitats | Mangroves, coral reefs, seagrass, tidal marshes |
| Agriculture and livestock management | Climate-smart agriculture, agroforestry, sustainable grazing |
| Water management | Watershed restoration, sustainable irrigation, catchment protection |
| Forest management, restoration, and protection | REDD+, reforestation, fire management, sustainable forestry |
| Protection and restoration of wetlands and freshwater ecosystems | Peatland rewetting, river protection, catchment restoration |
| Ecosystem protection and connectivity | Protected areas, wildlife corridors, habitat rewilding |
| Soil fertility management and restoration | Soil organic carbon, conservation tillage, biochar |
| Nature-based risk management and disaster prevention | Flood control, wildfire management, disaster risk reduction |
| Nature-based carbon sequestration | BECCS, enhanced weathering, proforestation |
| Urban settlements management | Urban green spaces, green roofs, rain gardens |

### IPCC Sectors (7)

The standard IPCC greenhouse-gas inventory sectors, used as a mitigation lens: Energy, Transport, Industrial Processes and Product Use (IPPU), Agriculture, Land Use / Land-Use Change and Forestry (LULUCF), Waste, and Other.

### GLOBE Categories (9) + Subcategories (49)

The GLOBE taxonomy (BIOFIN 2024) is the biodiversity-finance lens used to connect policy, finance, and implementation. When a country provides expert-curated GLOBE examples (e.g. Mongolia's 138 BIOFIN expert items in `mongolia-ber-globe-examples.json`), targets are classified against the 49 subcategories using those few-shot examples, and the parent category of the top-ranked subcategory becomes the primary GLOBE category. Where no expert examples exist, the generic ranked classifier is used against the 9 categories.

### Adaptation Goals (optional, country-specific)

When a country supplies adaptation data (e.g. Mongolia's APNDC goals via `mongolia-btr-adaptation.json`), targets are additionally classified against those goals so the adaptation lens can group targets by national adaptation objective.

### Climate resilience — Global Goal on Adaptation (GGA) (7)

The seven thematic targets of the **UAE Framework for Global Climate Resilience** (UNFCCC decision 2/CMA.5, paragraph 9): Water; Agriculture and food; Health; Ecosystems and biodiversity; Infrastructure and human settlements; Livelihoods; Cultural heritage. Descriptions are verbatim from the decision text (the short labels are project-assigned, as the decision gives its sub-paragraphs no headers). Unlike the country-specific adaptation goals, this is a portable global adaptation/resilience lens, applied to every country's policy targets and, where present, to BTR measures. The budget lines of a review rebuilt from its own record are placed in it by Step 7's own rule instead (Mongolia, Panama); only Country X's earlier file is still classified here.

### Human rights themes (9) — DRAFT

Nine themes from UNDP's *Human rights themes for AI Flagship Policy Coherence Tracker* (draft circulated to UNDP human rights experts, July 2026), which builds on the UN Environment Management Group's *Guidance on integrating human rights in National Biodiversity Strategy and Action Plans* (April 2023) and generalises it beyond the KMGBF to national policies. The source document separates rights/issues themes — Information and education; Free, meaningful and active public participation; Access to justice — from themes grouped by rights-holder: Indigenous Peoples and local communities; Gender equality; Children and youth; Environmental Human Rights Defenders; Businesses; Rights of Persons with Disabilities. Each theme's description is the verbatim list of "descriptive actions" from the source; the rights/groups split is carried as a display-only `block` field and is never sent to the classifier.

This lens reports **which human rights themes a country's targets engage, as written in the reviewed documents**. It is not an assessment of a country's human rights record, performance, or compliance, and a thinly-covered theme is not evidence of a rights violation. Targets for which no theme reaches the relevance threshold are not grouped under this lens; the dashboard states how many of the country's targets the lens covers, so a target outside the lens is never read as a finding about that target.

*Status: the taxonomy is a draft under expert review. Regenerate with `dev_data_scripts/ingest_hr_taxonomy_31jul26.py` when comments land; backfill committed outputs with `python/scripts/classify_hr.py`.*

### Country-defined lenses (optional, country-specific)

A country office may set its own lenses. They live in `python/data/{country}-taxonomies.json` (loader and checks: `python/src/country_taxonomies.py`), each with its own `taxonomyType`, and are classified by the same ranked classifier as the global lenses, wherever those run (policy targets, BTR measures). A rebuilt review's budget lines are placed in them by Step 7's own rule (Sri Lanka's adaptation sectors). An entry may name a global lens it `replaces` on that country; the pipeline then does not classify that global lens for the country. Every name and description is the country office's own text with its source recorded (`_source`, and per category `_sources`), never LLM-drafted.

**Sri Lanka** (from the country office's *Sectors for Sri Lanka*, 24 September 2026; Climate mitigation, GLOBE and Human rights unchanged):

- **Adaptation sectors (9), replacing the GGA themes on Sri Lanka:** Agriculture and food; Livestock; Fisheries; Biodiversity; Health; Tourism; Infrastructure and human settlements; Water; Coastal and marine — the adaptation sectors of Sri Lanka's NDC 3.0 (2026–2035). Four descriptions open with the GGA text of decision 2/CMA.5 (identical to the GGA lens above); the rest are close extracts of NDC 3.0 with light edits by the country office.
- **Loss and damage (1):** close extracts of the NDC 3.0 loss and damage section, preceded by a definition and an attribution caveat that the country office supplied (not found in NDC 3.0, kept as country-office text). A one-area lens has nothing to rank against, so the top-score rule would place every target with any trace of the theme in it; for a taxonomy with a single category, `isPrimary` instead requires `score >= 0.5` (`rank_classification` in `python/src/classify.py`; project-defined rule, prompt unchanged). Of Sri Lanka's 225 targets, 26 reach it.

*Regenerate the Sri Lanka file with `dev_data_scripts/ingest_sri_lanka_taxonomies_24sep26.py`; classify committed outputs with `python/scripts/classify_country_taxonomies.py` and write their sector cards with `python/scripts/rerun_sector_synthesis_country.py` (alignment untouched).*

Which taxonomies (lenses) are available is a country-level, data-driven choice, not a fixed part of the methodology; users may also bring their own taxonomy.

**Cost note:** This is the most API-intensive step. The ranked classifier scores all categories in a taxonomy per target, so cost scales with the number of targets and the breadth of the active taxonomies. Results are cached (per taxonomy namespace) to avoid duplicate calls across analyses.

**Output:** `classifications.json` — for each (target, category) record: `score`, `isRelevant`, `isPrimary`, `taxonomyType` (`sector` / `globe` / `adaptation_goal` / `gga` / `hr`; `nbs` only in outputs from before 2026-07-03), and a short `reasoning` for primary/relevant entries.

---

## Step 3: Cross-Document Pair Generation

**Purpose:** Determine which target pairs should be compared for alignment.

**Method:** Every target is paired with every target from a **different document type** (e.g., NDC vs NBSAP, not NDC vs NDC). Classification results from Step 2 are used for visualization grouping (bar charts, chord diagram sector mode) but **not** as a pairing filter.

**Rationale for assessing all pairs:** The alignment LLM (Agent 2) works from decomposed target text and never sees classification data. Using classification as a pre-filter created a noisy binary gate that blocked the alignment LLM from ever seeing most pairs — including valid cross-sector connections. The alignment LLM itself is better positioned to judge relevance.

**Example:** With 20 NBSAP targets, 36 NDC targets, and 15 NAP targets: 20×36 + 20×15 + 36×15 = 1,560 cross-document pairs.

**Output:** A list of `(targetA_id, targetB_id)` pairs to evaluate in Steps 4–5.

---

## Step 4: Target Decomposition (Agent 1 — Target Analyst)

**Purpose:** Structure each target into consistent analytical components so alignment assessment is based on policy content, not keyword matching.

**Method:** An LLM agent ("Target Analyst") decomposes each target into five fields:

| Field | Description |
|-------|-------------|
| **Goal/Purpose** | The overarching objective or intended impact |
| **Action/Intervention** | Specific measures or activities proposed |
| **Ecosystem/Area** | The relevant sector, environment, or domain |
| **Target Audience** | Key stakeholders responsible for or benefiting from implementation |
| **Expected Impact/Outcome** | Anticipated measurable results or changes |

The agent is instructed to remain factual — no speculation or inference beyond what is explicitly stated in the target text.

All targets are decomposed since all appear in cross-document pairs.

**Output:** `decompositions.json` — structured breakdown for each decomposed target.

---

## Step 5: Pairwise Alignment Assessment (Agent 2 — Alignment Advisor)

**Purpose:** For each target pair, assess the degree of policy alignment — are these targets working toward compatible goals through compatible means?

**Method:** A separate LLM agent ("Alignment Advisor") receives the structured decompositions of both targets and assigns one of **five states** (the v2.1 alignment schema, shared by `align.py`, `measure_align.py`, `budget_align.py`).

**Positive scale (four levels):**

| Level | Meaning |
|-------|---------|
| **No alignment** | Targets are distinct in purpose and implementation, with no clear connection |
| **Low alignment** | Superficial overlap exists (shared terminology or broad thematic association); substantial effort needed to align |
| **Medium alignment** | Clear overlap in themes, geography, or priorities; meaningful synergies possible with some effort |
| **High alignment** | Robust overlap across goals, actions, ecosystems, and actors; strong potential for coordinated implementation |

**Negative side (a single flagged state):**

The negative side is one state, `flagged` (display label: **"Potential misalignment"**), because the pipeline surfaces pairs for human review, not certain conflicts. A flagged pair carries three sub-fields that describe *why* it was flagged rather than ranking severity:

| Sub-field | Values |
|-----------|--------|
| **mechanism** | `goal_conflict` (opposing objectives) · `resource_competition` (both need the same finite resource) · `delivery_friction` (compatible goals, but implementation undermines; includes scale/scope/timeline mismatches) |
| **manageability** | `manageable` (resolvable via coordination, sequencing, or safeguards) · `fundamental` (at least one target needs revision or dropping) |
| **confidence** | `high` / `medium` / `low` — how strongly the targets' own text supports the flag |

The agent evaluates alignment on strategic intent, feasibility, synergies, and ecosystem interactions, not textual similarity. Flagging is reserved for genuine, text-evidenced friction, not differences in sector or scale. In the coherency score the single `flagged` state weighs `-3`.

The earlier vocabulary (`possible misalignment` / `possible conflict` / `likely conflict`, and the pre-v1 `low_tension` / `moderate_contradiction` / `high_contradiction`) survives **only** as backward-compatible parser aliases that collapse onto `flagged`; it is never emitted in new output or shown in the UI.

**Multi-agent design rationale:** By separating decomposition (Agent 1) from alignment assessment (Agent 2), the methodology ensures that alignment classifications are based on structured policy content. This separation supports consistency across countries and policy frameworks.

**Output:** `alignment.json` — for each pair: `alignment` state, a natural-language `description`, and (when `flagged`) `mechanism`, `manageability`, and `confidence`.

---

## Step 5a: Friction-Dimension Enrichment

**Purpose:** Make flagged pairs concretely actionable by naming what is contested and where, without changing the verdict.

**Method:** A separate cached LLM pass (`extract_friction_dimensions.py`) reads the alignment `description` of `flagged` pairs whose mechanism is `resource_competition` or `delivery_friction` (goal conflicts are skipped). Grounded strictly in the rationale text, it extracts:

- **contestedResources** — up to three single common nouns actually named in the rationale (e.g. land, water, forest)
- **sharedContext** — a specific place name as it would appear on a map or plan

Nothing is invented or inferred from the mechanism label. Running this as a separate step keeps the alignment verdicts stable across re-runs.

**Output:** `contestedResources` and `sharedContext` fields added in place to the flagged records in `alignment.json`.

---

## Step 6: BTR Measure-Target Alignment (Level 3, conditional)

**Purpose:** Assess whether government-reported implementation measures (from Biennial Transparency Reports) genuinely implement or support stated policy targets. Runs only when BTR data is present. This is one self-reported lens on implementation, not the full implementation picture.

**Method:** BTR mitigation measures and (where available) adaptation actions are converted to pseudo-targets and processed through the same two-agent workflow:

1. **Classification:** Measures are LLM-classified against the active taxonomies (IPCC sectors, GLOBE, GGA), and measure grouping in the implementation view uses the LLM's primary sector. The `sector` field written back into `btr_data.json` is the one place government-reported or curated tags take precedence: existing values are preserved and the LLM fills only missing ones.
2. **Pairing:** Every measure is paired with every policy target (no pre-filtering). When both mitigation measures and adaptation actions exist, mitigation×adaptation cross-pairs are also assessed.
3. **Decomposition + Alignment:** Agent 1 decomposes measures, then an adapted Agent 2 assesses implementation coherence using the **same v2.1 five-state scale**.

The adapted prompt frames the comparison as policy-target vs. reported-measure (the reported side is called "the action", never "target"). For adaptation actions the prompt instructs the agent **not** to penalise the absence of CO2e figures, since adaptation reporting is less quantified.

**Output:** `measure_alignment.json` and `measure_pseudo_targets.json`.

---

## Step 6b: NR7 Biodiversity Self-Report (Level 3, conditional, no LLM in the input)

**Purpose:** Bring the country's 7th National Report to the Convention on Biological Diversity (NR7) into the implementation lens beside the BTR, as the country's own statement of progress on its national biodiversity targets. This is the second self-reported lens; like the BTR it is not the full implementation picture.

**Input (no LLM):** `python/scripts/fetch_nr7_ort.py` pulls the report as structured public data from the CBD Online Reporting Tool's API (`python/src/nr7_ort.py`), replacing the March 2026 PDF scrape. Three exports are kept verbatim, raw CSVs saved for provenance under `python/data/external/nr7_ort/{iso3}/`:

1. **Section III** (one row per national target): the four narratives kept separate (Main Actions, Progress, Key Challenges, Action Effectiveness), the six-level "Level of Progress" folded onto four statuses (`on_track`, `limited`, `no_progress`, `unknown`; the raw wording is preserved), and the **GBF global target(s)** the country filed each national target under, with the CBD's heading verbatim (`gbfTargets`, added 2026-09-11). The national target is matched to the corpus NBSAP target by text similarity (threshold 0.85), never hand-coded.
2. **Headline, component and national indicators**: indicator × year × disaggregation series with units.
3. **Binary indicators** (the GBF questionnaire): yes / partially / under development / no answers per question, wording from the tool.

**Output:** `python/data/external/nr7_{iso3}.json`, read directly by the dashboard. Everything the biodiversity view computes from it (rating-vs-evidence cross-checks, grouping by GBF target) is arithmetic on the report's own statements.

**Three shapes of report, one file (no LLM):** Mongolia's national targets restate its NBSAP, matched by text similarity (threshold 0.85). Panama's restate the Nature Pledge in short titles, which text similarity cannot see, so they are matched on shared words with both lists kept in document order (`match_in_order`; `--match in-order`); a pair sharing fewer than half of the title's words stays unmatched. All 30 match. Sri Lanka files 21 of its 22 Section III rows under GBF targets, which the CSV export leaves blank: the report's own record (`section3_keys.json`, matched on each narrative's opening) says which GBF target a row is, and the national-target export (`national_targets.csv`) says which national target carries it (`file_under_national_targets`). Its 22 rows become 16 national targets, each restating an NBSAP target; a target with several rows keeps each row's GBF code in the text and takes the least advanced rating.

**Shown in the brief:** one section, on screen only (`src/components/brief/nr7/`): how many national targets the report rates behind schedule, then one sortable row per target with its rating, the indicators the report gives it, the target's coherence, the budget lines and reported actions read as strongly matching (`high`; a line counts under every target it matches, and amounts are never added across rows). A row opens on the report's own entry (each indicator with its series or note, the questionnaire answers) beside the matching budget lines and actions and, collapsed under those, the targets behind its two shares (each opening the pair; the shares themselves take the target to the ring's centre). The report's words follow, one passage at a time. The section states no cross-check. The report's text is read on the server one target at a time (`/api/brief/nr7`). Text in another language than the page's is a machine translation for display only (`python/scripts/translate_nr7.py`, `nr7_{iso3}.{locale}.json`), with the report's wording one click away. Coherence does not track the rating (Mongolia: aligned share 77% on track, 79% at an insufficient rate; Panama: 90% and 88%), and the section makes no such claim.

**Joined to Level 1:** the view ranks the national targets the report rates behind schedule by how many policy targets in other documents Step 5 rated HIGH against the NBSAP target each restates (`policyLinksByNbsap`), and shows which documents and counterparts those are. These links are the pipeline's AI-estimated target × target alignment and are labelled as such; they say the texts were judged coherent, not that one delivers or funds the other.

**Optional LLM step (opt-in, uncalibrated):** `python/scripts/run_nr7_alignment.py` (`python/src/nr7_align.py`) turns each national target's Main Actions Summary into a pseudo-target and scores it against every policy target on the Step 5 scale, writing `nr7_pseudo_targets.json` and `nr7_alignment.json`. Its flagged pairs are **not** shown as review items until the run is calibrated (see the CALIBRATION TODO in `nr7_align.py`); the dashboard uses them only for the coverage dot-map and the "reported action and NBSAP target side by side" link.

---

## Step 7: Budget-Target Alignment (Level 2, conditional)

**Purpose:** Map government budget lines against policy targets to see where money does and does not follow ambition. Runs only when a Biodiversity Expenditure Review (`{country}-ber.json`) is present (Mongolia, Panama and Sri Lanka; Country X's illustrative file).

**The review's record (no AI).** Each review is rebuilt from its own workbook by an adapter per country (`python/scripts/build_ber_{mongolia,panama,sri_lanka}.py`): the lines the review decided on (Mongolia's 13 programmes and 15 purpose codes, Panama's budget activities, Sri Lanka's project lines), counted by the review's own rule, and every published total reproduced exactly before the record is written (`python/src/ber_record.py`; the build stops otherwise). The record sits in `{country}-ber.json` under `record`.

**Area of each line, in four lenses (AI, two models, a person's check).** `python/scripts/place_ber_lines.py` describes each line in the review's and the budget's own words, without amounts, and asks the pipeline's model and Claude Opus 5.5 (Anthropic API) to place it in an area of one lens (`--lens`; `BER_LENSES` in `python/src/ber_areas.py`): GLOBE, BIOFIN's biodiversity expenditure taxonomy, in every country; and since 18 November 2026 climate mitigation (the IPCC sectors) in every country, and climate adaptation: the GGA's thematic targets in Mongolia and Panama, Sri Lanka's own adaptation sectors in Sri Lanka, where they replace the GGA as they do for its targets; and since 2 December 2026 the nine human rights themes (UNDP, draft of July 2026, under expert review) in every country. Every lens reads the framing approved on 23 October 2026 word for word, with the lens's name in it: a project-defined lead and the source's own words, e.g. "climate mitigation (sectors after the IPCC 2006 Guidelines for National GHG Inventories)". The human rights lens adds one project-defined section between the response format and the themes (`HR_LINE_GUIDANCE`): the guidance its targets are scored with in Step 2 (`_HR_SCORING_GUIDANCE` in `python/src/classify.py`), read for budget lines, so that a line falls under a theme only where what it pays for engages the right, not where it shares a topic, sector or actor with it. One rule in every lens. Claude Opus decides (the project lead's rule, 29 October 2026): a line takes Opus's top area when Opus scores it at the relevance mark (0.5); below the mark the line has no specific area and stays in the review's totals as general biodiversity spending. The pipeline's model is a second opinion: it never moves a line, but the lines it reads differently go first on the review sheet. The models choose only the area: whether a line counts as biodiversity spending, and how much of it, is the review's own call. For Panama a run can add the review team's own description of each line (`--review-descriptions`). Neither model's reading is a check: a person accepts, changes or rejects each area in the review sheet (`python/scripts/ber_review_sheet.py`), and until then the brief marks the area "AI-suggested, not reviewed". Output: `ber_areas_{lens}.json` (`globe`, `sector`, `gga`, `adaptation` or `hr`), with a person's calls in `python/data/{country}-ber-areas.json`, by lens; the review sheet writes one workbook per lens. In the run of 18 November 2026 the climate lenses left this share of each country's money with no specific area: climate mitigation 14% in Mongolia (its project-defined catch-all "Other / Cross-cutting" holds a further 53%), 62% in Panama, 29% in Sri Lanka; climate adaptation 61% in Mongolia, 23% in Panama, 1% in Sri Lanka (its own sectors, which include Biodiversity). In the run of 2 December 2026 few lines engage a human rights theme: none of Mongolia's 28 lines; 7 of Panama's 264, 3.0% of its 2016-2024 reviewed spending (environmental education, environmental impact assessment, the Ombudsman's environmental affairs, two lines on Indigenous Peoples and local communities); 5 of Sri Lanka's 106, 1.1% of its 2015-2024 reviewed spending (environmental education and awareness, a school programme). The brief therefore offers no human rights lens on the reviewed spending (the project lead's decision, 2 December 2026): a table of near-empty rows would read as no spending on rights, which a review of biodiversity spending cannot show. `ber_areas_hr.json` keeps the readings, so the number of lines that engage a theme can be stated as a fact where it is needed.

**Line × target comparison (AI).** Each line with reviewed spending is compared with every policy target, as in Steps 4–5: Agent 1 decomposes the line from the same description (no amounts), and Agent 2 assesses the pair on the five-state scale with a budget framing (`BUDGET_INTRO_FRAMING`, v4): what the line's spending goes to, set against the target's goals, actions, ecosystems and actors; running costs read with what they keep running; the explanation in terms of what the spending goes to, without "fund" or "finance" and without judging whether the amount is enough. The target side is the decomposition the coherence results were built from (`decompositions.json`). The BER never assigns spending to policy targets; every line↔target link is produced by this analysis. A target without text (Panama's ENR_46 has only its Spanish original) has nothing to compare and is left out, named in the meta file under `targetsWithoutText`. Output: `budget_alignment.json`, `budget_pseudo_targets.json` and `budget_alignment.meta.json` (`"basis": "ber-record"`, which the brief reads before it shows the comparisons).

**Official chain (AI for one step, official at both ends).** A line meets a national target of the 7th National Report through a target of the Global Biodiversity Framework (GBF): the line's BIOFIN expenditure type (GLOBE level 3, 453 types in `python/data/globe-expenditure-types.json`, built from the GLOBE workbook) leads to the GBF targets BIOFIN files the type under, and the country filed each national target under GBF targets in its report. The two models place each line in a type with step 2's prompt (`python/scripts/type_ber_lines.py`, `python/src/ber_types.py`); a line leads to a GBF target only where both models place it, at the relevance mark, in a type BIOFIN files under that target, or where a person checked its type. `python/scripts/build_ber_chain.py` joins the lines to the national targets: Mongolia from `nr7_mng.json`, Panama from the report's Section III export (`python/data/external/nr7_ort/pan/`). Sri Lanka's chain is not built yet: its national targets now reach their GBF targets through the CBD's records (Step 6b), so nothing blocks it. Output: `ber_types_globe.json`, `ber_chain.json`.

**Presentation in the brief:** the record out of all public spending, with each year's total stacked from the budget levels the review keeps apart (a level a year's data do not hold is named, never drawn as zero; shares per level on request); each area's share of the reviewed spending beside its share of the targets placed in an area of the lens, as the thematic areas count them (amounts on request, the bars drawn by share), in the brief's lens where the lines are placed in it, else in Biodiversity (a choice above the table where they are placed in more than one; under a climate lens an area without a line has no reviewed biodiversity spending, which says nothing of its climate spending, and the lines with no area of the lens are named for it, e.g. "Biodiversity spending with no climate mitigation area"), with the coherence of its targets (aligned and potential-misalignment shares of their target pairs, on the brief's floor of 30 pairs) and the targets that have a matching budget line (`high`); then the review's own lines. Amounts are in US$, each year at its own exchange rate, or in the review's own currency (the default on the page in the country's language). Notes the section does not state on its face are kept in `src/components/brief/spending/DISCLAIMERS.md`. The official chain's national targets beside reviewed spending are built (`ber_chain.json`) but not yet shown.

**Presentation of results (previous dashboard):**

- **Aligned spend** for a target = the sum of executed expenditure across programmes whose descriptions the pipeline judged `high`- or `medium`-aligned with that target's text (zero-spend programmes are excluded). It expresses how much reviewed spending is *associated* with a target, not money allocated to it.
- **Aligned-spend tiers** ("High / Medium / Low / No aligned spend") are rank-based: the top 10 and bottom 10 targets by aligned spend within the visible document set (tie-aware at the displayed rounding). They describe relative volume of aligned expenditure — never financing adequacy, which would require financing-needs and gap data the module does not include.
- **Overlap and totals:** a programme contributes its full spend to every target it aligns with, so per-target figures intentionally overlap. Document-level and whole-review totals count each programme once (union of contributors) and are therefore not the sum of the per-target figures.
- **GLOBE breakdown:** reviewed spend grouped by the programme's single primary GLOBE category (BIOFIN global biodiversity expenditure taxonomy). Categories are assigned by the Tracker's AI classification of programme descriptions, not by the national BIOFIN team; each programme counts once.

---

## Step 8: Synthesis Layer

**Purpose:** Turn the pairwise verdicts into short, hedged themes a non-technical reader can grasp, without writing extended AI narrative.

**Method:** Three LLM passes summarise the alignment results:

- **Document-pair synthesis** (`synthesize_doc_pairs.py`) — for each pair of document types with enough signal, a noun-phrase storyline name plus brief alignment / possible-misalignment / coordination-hint text.
- **Corpus theme synthesis** (`synthesize_corpus.py`) — up to three themes where documents consistently align and up to three themes of potential misalignment, each a 5–9 word noun phrase (naming a recurring pattern, never an instruction) with a one-sentence hedged pathway and anchor targets, plus a short summary paragraph. Before the LLM call the step computes deterministic **evidence tables** directly from the scored pairs — per-document misalignment shares, the most-affected document pairs and targets, the smallest target set covering ≥50 % of pairs identified for review, and a contested-resource histogram — and the model must trace every theme (and copy its anchor targets verbatim) from those tables and the doc-pair syntheses. Fewer themes than three per side is a valid outcome; the model is told never to pad.
- **Sector synthesis** (`synthesize_by_sector.py`) — per-category storylines within each taxonomy lens.

**Counts and validation.** Themes of potential misalignment claim **disjoint** document pairs, so each flagged link is counted once under the theme that best explains it; alignment-theme counts are coverage (their cited document pairs may overlap). Each theme also carries bounded deterministic aggregates (per-document shares, top targets, contested resources, mechanisms, primary-classification sector tags). A style validator enforces the vocabulary guardrails (no "tension"/"contradiction"/"friction"/"conflict", no "should"/"must", no em dashes, no imperative-verb theme names); violations trigger one corrective retry and then deterministic sanitization, recorded in `validation_warnings`. Corpus payloads carry `schema_version: 2`.

Pathways and coordination hints are process pointers only and are always hedged ("could", "may"); they may name documents but never ministries, agencies, or individual actors. Syntheses for the document include/exclude states users actually reach — the full corpus, every single-document-removed state (for corpora of up to 12 documents), the default-hidden states, and the briefing-default combination — are pre-computed (`synthesis_states.py`) so no LLM runs at view time; other subsets regenerate lazily via `/api/storyline-state`.

**On-page counts are browser-computed.** The dashboard never displays a theme's persisted `pair_count`; every count shown is recomputed live from the scored pairs under the current document selection, so removing a document immediately shrinks every number it touched.

**Output:** `doc_pair_synthesis.json`, `corpus_themes.json`, `sector_synthesis.json` (with `.{lang}.json` variants generated by `scripts/translate_snapshots.py`).

---

## Step 9: Policy Intervention Options (experimental, not part of a standard run)

**Status:** an experimental workstream on the branch `experiment/policy-options` (November 2026), run by hand with `python/scripts/build_interventions.py`. It answers a request from senior management for 5 to 10 AI-drafted policy options with reasoning, for a person to choose from, rank and annotate. An option drafts a step a government could consider, which goes further than the process pointers of Step 8; the tool's rule on suggestions is set aside for this workstream only and has to be settled before it leaves the branch. No list has been read by a country team.

**Evidence, without AI** (`intervention_evidence.py`). The step first writes an evidence index beside the alignment: every target, every scored pair, each potential misalignment in full, each target's primary thematic area, the reported actions and budget lines read as strongly matching or as a potential misalignment, the rows of the 7th National Report, and the public contracts that serve both targets of a pair. A document the country's configuration excludes from the tool (`excludedDocTypes`) is left out of the index altogether. A request then takes an **evidence pack** from the index by stated rules: the documents in scope; the smallest set of targets that together take part in at least 80% of the potential misalignments (the brief's own headline rule, widened from 50% on 1 December 2026 so the draft starts from more than one or two targets: Panama's half was two targets of one plan); the document pairs and thematic areas with at least 30 scored pairs and a share of potential misalignment above the scope's; one pair shown in full per seed, partner document and kind; and, for each target shown, its reported actions, budget lines, contracts and national report rows rated limited or no progress. Every id the pack prints in square brackets is citable; the AI summaries of Step 8 enter as background only and cannot be cited.

**Draft, rule checks, check call** (`synthesize_interventions.py`, prompts in `intervention_prompts.py`).

1. A draft call reads the pack and writes options. Each has one of four kinds (policy adjustment, coordination, implementation pathway, funding pathway, shown to readers as Rules and criteria, Joint planning, Delivery and Funding; the prompt also gives the model a one-line meaning of each), a horizon (now or at a document's next revision), a title, the step to consider ("What to do"), the reasoning ("Why"), what an expert would need to verify first ("Check first"), where a cited national report row states the problem a sentence of it copied word for word, the evidence ids it rests on, and a confidence.
2. Rule checks run without a model. Ids the pack did not print are dropped. An option is at fault when it cites no pair or national report row, is a funding pathway without money evidence (a budget line read against a target, a pair with public contracts, or a national report row), repeats the kind and evidence of an earlier option, uses wording the prompt rules out ("should", "must", "tension", "contradiction", "friction", "conflict", em dashes, a title above 12 words), writes an id or a document's code instead of a name, uses the method's own words ("pair", "reading", "scored", "pack"), has a sentence above 30 words, quotes a national report row it does not cite or a sentence not found word for word in that row's key challenges, or carries an unknown kind or confidence.
3. Faults trigger one corrective retry. What is still at fault is rejected, with the reason.
4. A check call per option reads the option against the full text of the evidence it cites and nothing else. An option read as not supported, as naming an institution its evidence does not name, as proposing an amount or claiming missing funding without a national report row saying so, or as rewording an adopted target, is rejected. One read as partly supported is kept, with the claims the check could not find.
5. One top-up call follows when fewer options survive than asked for (written, and off until its message has been reviewed).

The list ships as it survived, with status `ok`, `short` or `none`; it is never padded, and rejected drafts stay in the file with their reasons.

**Limits.** Budget readings say what a line pays for, never whether the amount is enough, and the expenditure reviews cover biodiversity-relevant lines only: no option may conclude that a target is unfunded. Draft and check use the same model, so the check is a second reading and not an independent one. Where a target's text is an AI synthesis of its document (Mongolia's Vision 2050 targets), the pack says so and the prompt rules out wording changes to it; each option also lists the targets of this kind that its evidence touches (`synthesisedTargets`), computed from the index and not left to the model.

**Model.** Claude Opus 5.5 through the Anthropic API, with adaptive thinking, an answer bound to a JSON schema and server-side fallbacks; the file records which model answered. Requests leave the UNDP tenant, so the step runs on the published materials of the pilot countries only and is off for uploaded analyses. Every run is booked in the footprint ledger (`interventions:{country}`), with tokens recorded and energy marked unavailable.

**When an option acts (prompt version 2, 20 November 2026).** The documents are adopted and often several years old, so no option rewords, rescopes or retimes an adopted target. Each option acts either *now*, through the processes, rules, budgets and plans that put the documents into effect, or *at the next revision*, as a matter the next revision or successor of a document could take up. A fifth check question rejects an option that rewords an adopted target.

**Plain words (prompt version 3, run on 30 November 2026).** The project lead found the first options hard to read: they named targets by code and described the analysis rather than the problem. Version 3 writes for senior officials who are not specialists: no ids or document codes (documents by the names the brief uses, which the pack now lists; targets by what they aim at), none of the method's own words, sentences of at most 30 words, and each option in three short parts that the page labels What to do, Why and Check first. The page shows beside each option the targets it rests on in their documents' own words, so the option need not repeat them. All of this is checked without a model, as above. In the five lists of 30 November (49 options, about US$3.27), sentences average 17 to 19 words against about 25 in version 2, no id remains, and 10 options quote the national report. A report written in another language is quoted in that language. Prompt version 4 (the same day) adds the matching sentence of the report's English display translation, checked word for word against it, and the English page shows the English with the report's own words beneath. Panama, the one country with such a report, was re-run on version 4 (10 options, all supported, three quotes with their English, about US$0.70); the other four lists stay on version 3, which version 4 leaves unchanged for reports written in English.

**In the brief.** The options close the brief's overview, shown to readers as "Recommendations", at full width after the dot field's steps. It opens on one figure computed in the browser from the documents the brief shows: the options, the targets they act on, and the share of the potential misalignments those targets take part in ("9 recommendations for the 15 targets that take part in 93% of the 122 potential misalignments", Panama, 1 December 2026). The pack seeds the draft with the few targets that carry most potential misalignments, so the share is high; it is where the options sit, not what they would resolve. The options follow as a table, grouped by kind, largest reach first: a column per document (and for reported actions and budget lines), a dot where the option rests on that document, and the count of potential misalignments its targets take part in. Pointing at a document's column fades the options that do not rest on it. An option is listed while every document it rests on is shown; hiding one in the brief takes its options out of the table and the figure, and showing it again brings them back. The lists were drafted from the documents the brief shows by default, so a document a reader adds gets no options of its own. On narrow screens the columns give way to the document names under each title. An option opens in the brief's panel. It starts with the targets the option sets apart, computed from the cited pairs without AI: each side's targets in their documents' own words, the count of potential misalignments between the sides, the public contracts that support targets on both sides (each contract counted once), and the national report's own sentence where the option quotes one. Then the AI's text in one block (What to do, Why, Check first), the sources it cites by name (each opening its comparison, target or report row), and the reader's decision. Adding to a shortlist, ranking and the reader's own analysis stay in the reader's browser; the shortlist prints on its own, in its order, with the analysis. Only the decisions (shortlisted, marked not a priority, undone, with the rank) go to the feedback ledger. The step appears in a language once a list exists in that language.

**Output:** `intervention_evidence.json`, `intervention_options.json`.

---

## Derived Metrics (Frontend Computation)

These metrics are computed from the pipeline outputs — no additional LLM calls required.

### Document Coherency Scores

For each pair of document types (e.g., NDC ↔ NBSAP), the dashboard computes an aggregate coherency score from the pairwise verdicts. Each verdict carries the canonical weight defined in `ALIGNMENT_WEIGHTS` (`src/lib/utils.ts`):

| State | Weight |
|-------|--------|
| High alignment | `+3` |
| Medium alignment | `+2` |
| Low alignment | `+1` |
| No alignment | `0` |
| Potential misalignment (`flagged`) | `-3` |

Higher scores indicate stronger and more widespread alignment; the single `flagged` weight (`-3`) pulls a score down where pairs are surfaced for review. A companion **coverage** metric shows what share of possible cross-document pairs show any alignment, so coherency measures quality and coverage measures breadth. The frontend (`src/lib/`) is the source of truth for the exact aggregation, which evolves with the dashboard.

### Aggregated Visualizations

The dashboard computes several aggregate views from the raw data:

- **Lens breakdown by document type** — how many targets from each document fall under each category, for the active taxonomy lens (NBS / IPCC sectors / GLOBE / adaptation), from Step 2 classifications
- **Alignment network graphs** — target-level nodes colored by document type, edges by alignment state, filterable by the active lens
- **Chord diagram** — document-type-level overview showing aggregate alignment flows between all document types simultaneously
- **Pairwise heatmaps** — full target-by-target matrix for each document pair, with alignment state as cell color

---

## Cost and Performance

| Step | API calls scale with |
|------|----------------------|
| Quantitative detection | targets (batched) |
| Thematic classification | targets × categories across the active taxonomies (NBS, IPCC sectors, GLOBE + subcategories, adaptation) — the dominant cost |
| Target decomposition | targets |
| Alignment assessment | all cross-document pairs — the other dominant cost |
| Friction enrichment | flagged pairs only |
| BTR / budget alignment | measures (or programmes) × targets, when that data exists |
| Synthesis | a small fixed number of passes per document-set state |
| Derived metrics | 0 (computed locally in the frontend) |

The two dominant costs are classification (targets × taxonomy breadth) and alignment (cross-document pairs), both of which grow with the target count. Per-analysis cost therefore depends on the model and the breadth of the active taxonomies: indicatively a few US dollars per country on a small development model (e.g. `gpt-4o-mini`), and tens of US dollars on the production model (Azure `gpt-5.4`), where a full single-country run is dominated by the alignment pass.

**Caching:** All LLM calls are cached by a hash of `{system_prompt, user_prompt, model}`, namespaced per step (and per `--language`). Re-running with the same inputs and model uses cached results with zero API calls; a cold-run canary warns when the cache will recompute at full cost.

**Concurrency:** Up to 20 concurrent LLM calls by default (configurable via `LLM_CONCURRENCY`; Azure gpt-5.4 needs a lower value such as 4) with exponential backoff retry (up to 12 attempts, backoff capped at 60s).

---

## Data Sovereignty and AI Governance

- Documents a user uploads, and the main analysis of every country, are currently read by GPT-5.4 on Azure OpenAI in UNDP's Azure subscription. This is a default setting, and the model can be changed freely in the environment settings. Uploaded documents are sent nowhere else.
- Two preparation steps for the published pilot countries currently use Anthropic's API, outside UNDP's Azure, for the prototype: placing budget lines in thematic areas (`python/src/ber_areas.py`) and drafting the recommendations (`python/src/synthesize_interventions.py`). This will be changed so that the model for each step can be chosen in the settings, open-source models included; today it is set in the code. The project team runs them, on documents that are public or that country offices shared for this purpose, never on uploads.
- OpenRouter was used for development before June 2026 and is the default only on a developer's machine.
- All results are presented as AI-assisted assessments. Validation by national experts is required before use in policy processes.
- The tool does not generate or hallucinate policy content. It classifies and compares targets as provided by users.

---

## References

- IPCC Special Report on Climate Change and Land (SRCCL)
- Griscom, B.W., et al. (2017). Natural Climate Solutions. *PNAS*.
- UNDP Nature-Climate Policy Coherence Technical Working Group (2024–2025)
- Kunming-Montreal Global Biodiversity Framework (KMGBF)
- Original methodology document: `old_scripts/Methodology development process for Git Hub.pdf`
