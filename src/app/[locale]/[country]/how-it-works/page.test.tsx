import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((args: unknown): never => {
  void args;
  throw new Error("NEXT_REDIRECT");
});
vi.mock("@/i18n/navigation", () => ({ redirect: (args: unknown) => redirect(args) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getTranslations: async () => (key: string) => (key === "title" ? "How the analysis works" : key),
}));

import CountryHowItWorksPage from "./page";

const open = (country: string, locale = "en") =>
  CountryHowItWorksPage({ params: Promise.resolve({ locale, country }) }) as Promise<ReactElement<{ src: string; title: string }>>;

beforeEach(() => {
  redirect.mockClear();
});

describe("/{country}/how-it-works", () => {
  it("frames Country X's own walkthrough", async () => {
    const page = await open("countryx");
    expect(page.props.src).toBe("/methodology-experience.countryx.html");
    expect(page.props.title).toBe("How the analysis works");
  });

  it("finds no page for a country without its own copy, or no country", async () => {
    await expect(open("mongolia")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("es")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("atlantis")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("sends another language to the English copy, the only one there is", async () => {
    await expect(open("countryx", "es")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith({ href: "/countryx/how-it-works", locale: "en" });
  });
});
