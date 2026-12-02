import { isStandaloneCountry } from "@/config/countries";

/**
 * Where "How the analysis works" leads from a country's pages. The general
 * page tells the method on Mongolia's analysis and names other countries, so
 * a country shared on its own (`standalone`) leads to its own copy, told on
 * its own data (written by scripts/methodology-i18n/build_countryx.py). The
 * path carries no locale; callers add it as for their other links.
 */
export function howItWorksPath(countryId: string | null | undefined): string {
  return countryId && isStandaloneCountry(countryId) ? `/${countryId}/how-it-works` : "/methodology";
}

/** A country's own copy of the walkthrough, in `public/`. */
export function howItWorksFile(countryId: string): string {
  return `methodology-experience.${countryId}.html`;
}
