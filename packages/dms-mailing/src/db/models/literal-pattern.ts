const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;

/** A run of letters beyond ASCII, with the `i` that `İ` lower-cases to. */
const BEYOND_ASCII = /(?:i\u0307|\P{ASCII})+/gu;

/**
 * The pattern matching `text` literally in a string the database lower-cased,
 * for a query that picks candidates the caller then checks exactly. The
 * database folds ASCII letters only, so any run stands for the others.
 */
export function literalPattern(text: string): string {
  return text
    .toLowerCase()
    .replace(REGEX_SPECIALS, "\\$&")
    .replace(BEYOND_ASCII, ".*");
}
