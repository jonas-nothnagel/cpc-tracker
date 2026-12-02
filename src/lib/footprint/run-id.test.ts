import { describe, expect, it } from "vitest";

import { publicEvent, uploadRunId } from "./run-id";
import type { LedgerEvent } from "./types";

const ev = (o: Partial<LedgerEvent>): LedgerEvent => ({
  ts: "2026-06-01T00:00:00Z",
  component: "chat",
  provider: "openai",
  model: "gpt-5.4",
  region: "USA",
  run_id: null,
  country: null,
  input_tokens: null,
  output_tokens: null,
  call_count: 1,
  cached_call_count: 0,
  energy_wh: 1,
  water_ml: 2,
  co2_geq: 3,
  minerals_ugsbeq: 4,
  source: "api",
  schema: 1,
  ...o,
});

const ID = "3f9a1c2e-7b4d-4e8a-9c1f-2a6b5d8e0f13";

describe("uploadRunId", () => {
  it("is a short one-way code, the same every time", () => {
    expect(uploadRunId(ID)).toMatch(/^upload:[0-9a-f]{12}$/);
    expect(uploadRunId(ID)).toBe(uploadRunId(ID));
    expect(uploadRunId(ID)).not.toContain("3f9a1c2e");
    expect(uploadRunId("another-analysis")).not.toBe(uploadRunId(ID));
  });

  it("leaves a code as it is", () => {
    expect(uploadRunId(uploadRunId(ID))).toBe(uploadRunId(ID));
  });
});

describe("publicEvent", () => {
  it("serves an upload's rows under its code: a run, a reading, an older short identifier", () => {
    expect(publicEvent(ev({ component: "user_pipeline", run_id: ID })).run_id).toBe(uploadRunId(ID));
    expect(publicEvent(ev({ component: "extract", run_id: ID })).run_id).toBe(uploadRunId(ID));
    expect(publicEvent(ev({ component: "user_pipeline", run_id: "ab12cd34" })).run_id).toBe(uploadRunId("ab12cd34"));
  });

  it("serves a row written after the change unchanged, so an upload keeps one code", () => {
    const row = ev({ component: "user_pipeline", run_id: uploadRunId(ID) });
    expect(publicEvent(row)).toBe(row);
  });

  it("leaves development runs, chat and rows without a run alone", () => {
    const named = ev({ component: "dev_pipeline", run_id: "interventions:mongolia" });
    expect(publicEvent(named)).toBe(named);
    expect(publicEvent(ev({ component: "extract", run_id: null })).run_id).toBeNull();
    expect(publicEvent(ev({ component: "chat", run_id: null })).run_id).toBeNull();
  });
});
