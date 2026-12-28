import { literalPattern } from "./literal-pattern";

export const PSEUDONYM_DOMAIN = "pseudonymised.invalid";
export const PSEUDONYM_PREFIX = "deleted-";
/** How many characters of the user's digest a pseudonym holds. */
export const PSEUDONYM_LENGTH = 16;

/** The addresses the erasure of a deleted user writes, and no others. */
export const PSEUDONYM_PATTERN = `^${PSEUDONYM_PREFIX}[0-9a-f]{${PSEUDONYM_LENGTH}}@${literalPattern(PSEUDONYM_DOMAIN)}$`;

/**
 * Where an index on addresses holds the pseudonyms, the upper bound left out.
 * The bounds differ in a letter: some collations ignore the dash of the prefix.
 */
export const PSEUDONYM_RANGE = ["deleted", "deletee"] as const;

const PSEUDONYM = new RegExp(PSEUDONYM_PATTERN);

/** Whether an address stands in for a user this module erased. */
export const isPseudonym = (address: string): boolean =>
  PSEUDONYM.test(address);
