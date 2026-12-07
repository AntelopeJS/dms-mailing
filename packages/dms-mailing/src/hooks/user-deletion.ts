import { createHash } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  Hook,
  type HookHandler,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { MODULE_ID } from "../constants";
import { SendEventModel, SendModel } from "../db";

const PSEUDONYM_LENGTH = 16;
const PSEUDONYM_DOMAIN = "pseudonymised.invalid";

/** The address standing in for a deleted user: stable per user, never deliverable. */
export function pseudonymOf(userId: string): string {
  const digest = createHash("sha256")
    .update(userId)
    .digest("hex")
    .slice(0, PSEUDONYM_LENGTH);
  return `deleted-${digest}@${PSEUDONYM_DOMAIN}`;
}

/**
 * Pseudonymises, in each workspace the deleted user belonged to, the sends
 * addressed to them: the row stays for history, what identifies the person
 * goes. A repeated run finds no send left addressed to the user.
 */
export const pseudonymiseDeletedUser: HookHandler<Hook.USER_DELETED> = async ({
  userId,
  email,
  tenantIds,
}) => {
  const replacement = pseudonymOf(userId);
  for (const tenantId of tenantIds) {
    const sends = GetModel(SendModel, tenantId);
    const events = GetModel(SendEventModel, tenantId);
    for (const send of await sends.listToRecipient(email)) {
      await events.clearDetailsBySend(send._id);
      await sends.pseudonymise(send._id, replacement);
    }
  }
};

export function registerUserDeletion(): void {
  RegisterHook(Hook.USER_DELETED, pseudonymiseDeletedUser, {
    moduleId: MODULE_ID,
  });
}

export function unregisterUserDeletion(): void {
  UnregisterHook(Hook.USER_DELETED, pseudonymiseDeletedUser);
}
