export const PSEUDONYM_DOMAIN = "pseudonymised.invalid";

/** Whether an address stands in for a deleted user's. */
export const isPseudonym = (address: string): boolean =>
  address.endsWith(`@${PSEUDONYM_DOMAIN}`);
