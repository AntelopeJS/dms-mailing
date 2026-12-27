/** One address of a text that may name several: `"Curie, Marie" <a@x.test>`. */
export interface Mailbox {
  email: string;
  name?: string;
}

/** The items of an address list; a comma inside quotes separates nothing. */
const LIST_ITEMS = /(?:"[^"]*"|[^,;])+/g;
const QUOTED = /^"(.*)"$/s;
/** What would end the quoted name, or its line, in a message header. */
const HEADER_SYNTAX = /[\p{Cc}<>\\]+/gu;

/**
 * One address and nothing else: no space, line break or list syntax. Letters
 * of any alphabet pass.
 */
export const SINGLE_ADDRESS =
  /^[^\s\p{Cc}<>()[\]\\,;:"@]+@(?:[^\s\p{Cc}<>()[\]\\,;:"@]+|\[[\d.]+\])$/u;

export const isSingleAddress = (text: string): boolean =>
  SINGLE_ADDRESS.test(text);

/** A display name as it can stand between quotes in a header. */
export const headerName = (name: string): string =>
  name.replace(HEADER_SYNTAX, " ").replaceAll('"', "'").trim();

function mailboxOf(item: string): Mailbox {
  const open = item.endsWith(">") ? item.lastIndexOf("<") : -1;
  if (open < 0) return { email: item };
  const label = item.slice(0, open).trim();
  const name = headerName(QUOTED.exec(label)?.[1] ?? label);
  const email = item.slice(open + 1, -1).trim();
  return name ? { email, name } : { email };
}

/**
 * The addresses a text names: a plain one, `Name <address>`, or a list of
 * either. A text that names none is answered as it is, for the caller to
 * refuse with {@link isSingleAddress}.
 */
export function mailboxesOf(text: string): Mailbox[] {
  const items = (text.match(LIST_ITEMS) ?? [])
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items.map(mailboxOf) : [{ email: text }];
}

/**
 * The address a logged send went to. An older send can hold a whole
 * `Name <address>` text: that is its address, unless it names several.
 */
export function recipientAddress(recipientEmail: string): string {
  const mailboxes = mailboxesOf(recipientEmail);
  return mailboxes.length === 1 ? mailboxes[0].email : recipientEmail;
}
