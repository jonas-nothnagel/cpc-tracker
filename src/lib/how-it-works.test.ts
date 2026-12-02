import { existsSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { COUNTRIES } from "@/config/countries";
import { howItWorksFile, howItWorksPath } from "./how-it-works";

describe("howItWorksPath", () => {
  it("sends a country shared on its own to its own copy", () => {
    expect(howItWorksPath("countryx")).toBe("/countryx/how-it-works");
  });

  it("sends every other page to the general page", () => {
    expect(howItWorksPath("mongolia")).toBe("/methodology");
    expect(howItWorksPath("panama")).toBe("/methodology");
    expect(howItWorksPath(null)).toBe("/methodology");
    expect(howItWorksPath(undefined)).toBe("/methodology");
  });

  it("finds a copy for every country shared on its own, so its link never leads nowhere", () => {
    const standalone = COUNTRIES.filter((c) => c.standalone);
    expect(standalone.length).toBeGreaterThan(0);
    for (const c of standalone) {
      expect(existsSync(join(process.cwd(), "public", howItWorksFile(c.id))), c.id).toBe(true);
    }
  });
});
