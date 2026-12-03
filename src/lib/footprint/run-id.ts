import { createHash } from "node:crypto";

import type { LedgerEvent } from "./types";

/**
 * An uploaded analysis in the footprint ledger. The ledger is public (the
 * /sustainability page and its CSV serve every row), and an analysis opens
 * for anyone who has its identifier, so an upload's rows carry a one-way code
 * of the identifier, never the identifier itself. Server-only (node:crypto).
 */

const PREFIX = "upload:";

/** `upload:` and the first 12 hex characters of the identifier's SHA-256;
 *  the same code every time, so an upload's rows still add up. A code is
 *  returned as it is. */
export function uploadRunId(analysisId: string): string {
  if (analysisId.startsWith(PREFIX)) return analysisId;
  return PREFIX + createHash("sha256").update(analysisId).digest("hex").slice(0, 12);
}

/** A ledger row as the public may see it. Only the upload flow writes
 *  `user_pipeline` and `extract` rows with a run id; rows written before
 *  uploads were coded are served under their code here. Every other row is
 *  returned as the same object. */
export function publicEvent(event: LedgerEvent): LedgerEvent {
  if (event.component !== "user_pipeline" && event.component !== "extract") return event;
  if (event.run_id === null || event.run_id.startsWith(PREFIX)) return event;
  return { ...event, run_id: uploadRunId(event.run_id) };
}
