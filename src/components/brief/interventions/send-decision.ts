import { getFeedbackClientId } from "@/lib/feedback/client-id";
import { sha256Hex } from "@/lib/feedback/hash";
import { decisionBody, optionText, type Decision } from "@/lib/brief/interventions/feedback";
import type { InterventionOption } from "@/lib/brief/interventions/types";

/**
 * Tell the feedback ledger what the reader did with an option. The ledger is
 * for the project team's review only, so a decision that cannot be sent (no
 * network, no WebCrypto) is dropped quietly: the reader's selection lives in
 * the browser and does not depend on it.
 */
export async function sendDecision(args: {
  country: string;
  option: InterventionOption;
  decision: Decision;
  rank?: number;
  listSize?: number;
  locale: string;
}): Promise<void> {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return;
    const contentHash = await sha256Hex(optionText(args.option));
    const body = decisionBody({ ...args, clientId: getFeedbackClientId(), contentHash });
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    // Analysis-only; see above.
  }
}
