import type { EmailAddress } from "@antelopejs/interface-email";
import { headerName, isSingleAddress, mailboxesOf } from "../mailboxes";
import { isText } from "../validation/guards";
import type { PreparedSend } from "./send";

export const addressOf = (to: EmailAddress): string =>
  isText(to) ? to : to.email;

export const nameOf = (to: EmailAddress): string | undefined =>
  isText(to) ? undefined : to.name;

/**
 * One entry per address the caller gave: `Name <address>` gives its address
 * and its name, a list in one text gives each of its addresses.
 */
export const toRecipients = (
  to: EmailAddress | EmailAddress[],
): EmailAddress[] =>
  (Array.isArray(to) ? to : [to]).flatMap((given) =>
    mailboxesOf(addressOf(given)).map((mailbox) => {
      const name = headerName(nameOf(given) ?? "") || mailbox.name;
      return name ? { email: mailbox.email, name } : mailbox.email;
    }),
  );

/** The reply-to of a call as the provider takes it: one address, or a list. */
export function replyToOf(
  replyTo: EmailAddress | undefined,
): EmailAddress | EmailAddress[] | undefined {
  if (!replyTo) return undefined;
  const addresses = toRecipients(replyTo);
  return addresses.length > 1 ? addresses : addresses[0];
}

/** The reply-to an e-mail carries: the call's own, else the workspace's. */
export const carriedReplyTo = ({
  replyTo,
  settings,
}: Pick<PreparedSend, "replyTo" | "settings">):
  | EmailAddress
  | EmailAddress[]
  | undefined => replyTo ?? (settings.replyTo || undefined);

/** Whether a send may leave with `to` as a recipient, a copy or a reply-to. */
export const isDeliverable = (to: EmailAddress): boolean =>
  isSingleAddress(addressOf(to));
