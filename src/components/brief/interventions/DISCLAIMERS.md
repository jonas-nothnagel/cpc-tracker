# Disclaimers: policy intervention options (experimental)

The recommendations close the brief, at full width after its last section; a reader can move them among the sections below the overview. The step carries one AI line ("Options drafted by AI for expert review" and the date)
and no fine print. In the panel no label leads the AI's text; one note closes
it ("Suggested by AI, with medium confidence, from the evidence above", how the
second AI reading found it, "For expert review"), at the project lead's request
of 30 November 2026. What the step knows but does not say is kept here, in case it has
to be shown on demand (a hover, the How it works page, a printed note).

**Status.** An experimental workstream (branch `experiment/policy-options`,
November 2026). The tool's rule on suggestions (process pointers only, in
drawers and chat) is set aside for these options and has to be settled before
they leave the branch. No list has been read by a country team.

**Where each part comes from.**

- *Written by AI:* an option's title, What to do, Why and Check first; its
  kind, its horizon (now, or at a document's next revision) and its
  confidence; which sentence of a national report it quotes; the points a
  second AI reading did not find in the cited evidence. Drafted and checked by
  Claude Opus 5.5 (`python/src/synthesize_interventions.py`, prompt version 5,
  run for all five countries on 1 December 2026 from a seed of the targets
  that together take part in at least 80% of the potential misalignments);
  the list's file names the model, the prompt version and the date.
- *Computed in the browser, no AI:* the step's figure (the targets the options
  act on, and the share of the brief's potential misalignments those targets
  take part in), each option's count, its budget lines, contracts (each
  counted once) and national targets, the order of the list (by that count),
  the table's document columns and dots (the documents of the option's cited
  pairs and targets), and the panel's "The targets involved": the two sides
  of the cited pairs, each target in its document's own words. All of it
  follows the documents the brief shows: an option is listed while every
  document it rests on is shown. A document the brief hides by default gets
  no options when a reader shows it, because the lists were drafted from the
  documents shown by default.
- *Checked by the pipeline, no AI:* a quote stands word for word in the key
  challenges of the national report row it names, or the option is sent back.
  A report written in another language (Panama's) is quoted in its own words
  and in the matching sentence of its English display translation, a machine
  translation; both are checked word for word (prompt version 4). The English
  page shows the English, with the report's own words beneath.
- *Computed on the server, no AI:* which evidence an option may cite and the
  names the brief writes for it; the note that a target's text is an AI summary
  of its document (`synthesisedTargets`).
- *The reader's own:* the shortlist, its order and the reader's analysis. They
  live in the reader's browser (`localStorage`, per country). The analysis
  never leaves it.

**What the figure does not say.** An option's count is the potential
misalignments its targets take part in: where the option sits, not what it
would resolve. An option with more targets reaches further by construction.

**What the step does not show.**

- Drafts the checks rejected, with the reasons, and ids the AI cited that the
  evidence did not hold. Both stay in `intervention_options.json`.
- That draft and check use the same model: the check is a second reading, not
  an independent one.
- That budget readings say what a line pays for, never whether the amount is
  enough, and that the expenditure reviews cover biodiversity-relevant lines
  only. No option may conclude that a target is unfunded; a funding constraint
  appears only as a national report's own statement.
- That no option may reword an adopted target (prompt version 2, at the
  project lead's request of 20 November 2026), and a check rejects one that
  does.
- That a document a country's configuration excludes from the tool
  (`excludedDocTypes`) is left out of the evidence altogether.

**What is recorded.** Adding to the shortlist, marking as not a priority and
their undoing go to the feedback ledger (`python/output/feedback/{country}.jsonl`,
surface `intervention_option`, still recorded as selected / set aside) with the
option's kind and, for a shortlisted option, its rank and the size of the
shortlist. Anonymous, as every vote in the tool; for the project team's review
only.

**Printing.** "Print the shortlist" prints the reader's shortlist on its own,
not the brief's A4 pages: each shortlisted option whole, in the reader's order,
with the analysis.

**Languages.** The step appears in a language once a translated list exists
beside the English one (`intervention_options.{lang}.json`); today only in
English. The Spanish and Mongolian interface strings were translated by AI and
have not been read by a native speaker.
