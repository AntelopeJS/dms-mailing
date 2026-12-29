import { isSingleAddress, mailboxesOf } from "../../mailboxes";
import {
  parseStored,
  storedAddressesSchema,
} from "../../validation/stored.schema";

/** The address of a person to erase, and the one that stands for it. */
export interface ErasedAddress {
  email: string;
  replacement: string;
}

/** The address as the suppression list keeps it: trimmed and lower-cased. */
export function normalizeAddress(email: string): string {
  return email.trim().toLowerCase();
}

/** What stands around an address in the text a caller gave. */
const AROUND_ADDRESS = /[\s,;:<>()[\]"\\]+/;

/** Whether a stored recipient or cc names `address`, alone or among others. */
export function namesAddress(text: string, address: string): boolean {
  const wanted = normalizeAddress(address);
  return (
    normalizeAddress(text) === wanted ||
    normalizeAddress(text).split(AROUND_ADDRESS).includes(wanted)
  );
}

/** The addresses a stored recipient or cc names besides `address`. */
export function otherAddresses(text: string, address: string): string[] {
  return mailboxesOf(text)
    .map((mailbox) => mailbox.email)
    .filter((email) => isSingleAddress(email) && !namesAddress(email, address));
}

/** A stored address list once `address` left it; `undefined` when it names it nowhere. */
export function addressListWithout(
  stored: string | undefined,
  address: string,
): string | undefined {
  if (!stored) return undefined;
  const listed = parseStored(stored, storedAddressesSchema, "an address list");
  if (!listed.some((text) => namesAddress(text, address))) return undefined;
  return JSON.stringify(
    listed.flatMap((text) =>
      namesAddress(text, address) ? otherAddresses(text, address) : [text],
    ),
  );
}

/** Whether a provider's words, or an event's details, quote `address`. */
export const quotesAddress = (text: string, address: string): boolean =>
  text.toLowerCase().includes(normalizeAddress(address));
