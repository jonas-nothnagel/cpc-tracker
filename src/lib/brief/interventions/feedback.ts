/**
 * A reader's decision on an option, as the feedback ledger records it
 * (POST /api/feedback, surface "intervention_option"): selected is a vote for
 * the option, set aside a vote against, undoing either a retraction. The rank
 * among the selected travels with a selection. The reader's analysis note
 * never does: it stays in the browser.
 */

import type { FeedbackPostBody, FeedbackVote } from "@/lib/feedback/types";
import type { InterventionOption } from "./types";

export type Decision = "selected" | "setAside" | "undone";

const VOTES: Record<Decision, FeedbackVote> = { selected: "up", setAside: "down", undone: "retracted" };

/** The whole text of an option as the reader saw it; hashed for the ledger. */
export function optionText(option: Pick<InterventionOption, "title" | "intervention" | "reasoning" | "checkFirst">): string {
  return [option.title, option.intervention, option.reasoning, option.checkFirst].join("\n");
}

export function decisionBody(args: {
  country: string;
  option: InterventionOption;
  decision: Decision;
  /** Its place among the selected and how many are selected; a selection only. */
  rank?: number;
  listSize?: number;
  clientId: string;
  locale: string;
  /** sha256 of `optionText(option)`. */
  contentHash: string;
}): FeedbackPostBody {
  const { option, decision } = args;
  const ranked = decision === "selected" && args.rank !== undefined && args.listSize !== undefined;
  return {
    country: args.country,
    surface: "intervention_option",
    anchorIds: [option.id],
    vote: VOTES[decision],
    clientId: args.clientId,
    locale: args.locale,
    contentHash: args.contentHash,
    contentSnapshot: optionText(option),
    context: { kind: option.kind, ...(ranked ? { rank: args.rank, listSize: args.listSize } : {}) },
  };
}
