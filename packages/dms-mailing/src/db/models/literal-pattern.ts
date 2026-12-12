const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;

/**
 * The pattern matching `text` literally in a lower-cased string, for a query
 * that picks candidates the caller then checks exactly.
 */
export function literalPattern(text: string): string {
  return text.toLowerCase().replace(REGEX_SPECIALS, "\\$&");
}
