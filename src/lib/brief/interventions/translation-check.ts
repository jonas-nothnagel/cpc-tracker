/**
 * A list of options translated into a page's language
 * (python/scripts/translate_interventions.py) is the English list with its
 * prose translated: each option's title, intervention, reasoning, checkFirst
 * and the strings of check.unsupportedClaims. A quote keeps its wording and
 * may gain the matching words of the report's own translation. Everything
 * else stays as in English, `id` and `contentHash` above all: a reader's
 * shortlist is kept by them in whatever language the page is read.
 */

type Json = Record<string, unknown>;

const PROSE = ["title", "intervention", "reasoning", "checkFirst"] as const;

function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function claimsOf(option: Json): unknown[] {
  const claims = object(option.check).unsupportedClaims;
  return Array.isArray(claims) ? claims : [];
}

/** The same value written the same way, whatever the order of its keys. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Json;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

/** An option's field as a translation must keep it: the prose aside, a
 *  quote's translation aside. */
function kept(option: Json, key: string): string {
  if (key === "check") return canonical({ ...object(option.check), unsupportedClaims: claimsOf(option).length });
  if (key === "quote" && option.quote) {
    const quote = { ...object(option.quote) };
    delete quote.translation;
    return canonical(quote);
  }
  return canonical(option[key]);
}

/** The translated texts of an option, in order: the four fields, then the claims. */
export function proseOf(option: unknown): string[] {
  const o = object(option);
  return [...PROSE.map((key) => o[key]), ...claimsOf(o)].filter((t): t is string => typeof t === "string");
}

/** Where a translated list departs from its English list beyond the prose;
 *  empty when the translation is current. */
export function translationDrift(english: unknown, translated: unknown): string[] {
  const en = object(english);
  const tr = object(translated);
  const drift: string[] = [];
  for (const key of new Set([...Object.keys(en), ...Object.keys(tr)])) {
    if (key !== "options" && canonical(en[key]) !== canonical(tr[key])) drift.push(`${key} differs`);
  }
  const a = Array.isArray(en.options) ? en.options.map(object) : [];
  const b = Array.isArray(tr.options) ? tr.options.map(object) : [];
  if (a.length !== b.length) return [...drift, `${a.length} options in English, ${b.length} translated`];
  a.forEach((option, i) => {
    const other = b[i];
    if (option.id !== other.id) {
      drift.push(`option ${i + 1}: ${String(option.id)} in English, ${String(other.id)} translated`);
      return;
    }
    const keys = [...new Set([...Object.keys(option), ...Object.keys(other)])].filter(
      (k) => !(PROSE as readonly string[]).includes(k),
    );
    for (const key of keys.sort()) {
      if (kept(option, key) !== kept(other, key)) drift.push(`option ${i + 1} (${String(option.id)}): ${key} differs`);
    }
  });
  return drift;
}
