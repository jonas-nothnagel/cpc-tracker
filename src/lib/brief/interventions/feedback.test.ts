import { describe, expect, it } from "vitest";
import { parseFeedbackBody } from "@/lib/feedback/validate";
import { sha256Hex } from "@/lib/feedback/hash";
import { decisionBody, optionText } from "./feedback";
import { parseInterventionsFile } from "./types";
import { fileFixture } from "./test-fixture";

const CLIENT_ID = "123e4567-e89b-42d3-a456-426614174000";
const option = parseInterventionsFile(fileFixture())!.options[1];

describe("a reader's decision on an option, as the feedback ledger records it", () => {
  it("hashes the whole option text the reader saw", () => {
    expect(optionText(option)).toBe([option.title, option.intervention, option.reasoning, option.checkFirst].join("\n"));
  });

  it("records a selection as a vote for the option, with its rank", async () => {
    const contentHash = await sha256Hex(optionText(option));
    const body = decisionBody({ country: "mongolia", option, decision: "selected", rank: 2, listSize: 3, clientId: CLIENT_ID, locale: "en", contentHash });
    expect(body).toMatchObject({
      country: "mongolia",
      surface: "intervention_option",
      anchorIds: ["aaaaaaaaaaa2"],
      vote: "up",
      context: { kind: "funding_pathway", rank: 2, listSize: 3 },
    });
    // No note travels with it: a reader's analysis stays in the browser.
    expect(body.comment).toBeUndefined();
    const parsed = parseFeedbackBody(body);
    expect(parsed.ok).toBe(true);
  });

  it("records setting aside as a vote against, and undoing either as a retraction, without a rank", () => {
    const base = { country: "mongolia", option, clientId: CLIENT_ID, locale: "en", contentHash: "a".repeat(64) };
    const aside = decisionBody({ ...base, decision: "setAside" });
    expect(aside.vote).toBe("down");
    expect(aside.context).toEqual({ kind: "funding_pathway" });
    expect(decisionBody({ ...base, decision: "undone" }).vote).toBe("retracted");
  });
});
