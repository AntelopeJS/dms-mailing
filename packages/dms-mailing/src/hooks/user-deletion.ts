import { createHash } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  Hook,
  type HookHandler,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { MODULE_ID } from "../constants";
import {
  PSEUDONYM_DOMAIN,
  PSEUDONYM_LENGTH,
  PSEUDONYM_PREFIX,
  SendEventModel,
  SendModel,
  SuppressionModel,
  TemplateModel,
  TemplateVersionModel,
} from "../db";

/** The address standing in for a deleted user: stable per user, never deliverable. */
export function pseudonymOf(userId: string): string {
  const digest = createHash("sha256")
    .update(userId)
    .digest("hex")
    .slice(0, PSEUDONYM_LENGTH);
  return `${PSEUDONYM_PREFIX}${digest}@${PSEUDONYM_DOMAIN}`;
}

/** The deleted user, and the address that stands in for them. */
interface ErasedUser {
  userId: string;
  email: string;
  replacement: string;
  /**
   * When the account went. A new account may use the address since, so a
   * later row that names the address alone is not the deleted user's.
   */
  deletedAt?: Date;
}

/** Whether a row that only carries the user's address may be theirs. */
const isFromBefore = (user: ErasedUser, row: { createdAt: Date }): boolean =>
  !user.deletedAt || row.createdAt <= user.deletedAt;

type ErasureStep = (tenantId: string, user: ErasedUser) => Promise<void>;

/**
 * Sends keep their row for history: those addressed to the user lose what
 * identifies them and their events' details; those addressed to someone else
 * lose the user as a resolver and as a copied address. The details go before
 * the address that finds them, so an interrupted run can be run again.
 */
const eraseFromSends: ErasureStep = async (tenantId, user) => {
  const sends = GetModel(SendModel, tenantId);
  const events = new SendEventModel(tenantId);
  const own = (await sends.listToRecipient(user.email))
    .filter((send) => isFromBefore(user, send))
    .map(({ _id }) => _id);
  await events.clearDetailsBySends(own);
  for (const sendId of own) await sends.pseudonymise(sendId, user);
  const erased = await sends.listToRecipient(user.replacement);
  await events.clearDetailsBySends(erased.map(({ _id }) => _id));
  const naming = (await sends.listCopyingOrResolvedBy(user.userId, user.email))
    .filter(
      (send) => send.resolvedBy === user.userId || isFromBefore(user, send),
    )
    .map(({ _id }) => _id);
  await events.clearDetailsQuoting(naming, user.email);
  for (const sendId of naming) await sends.removeUserFrom(sendId, user);
};

/**
 * The list forgets the user's address and goes on stopping sends to it, until
 * someone lifts the entry. The entries they added by hand for other addresses
 * stay, under the pseudonym.
 */
const eraseFromSuppressions: ErasureStep = async (tenantId, user) => {
  const suppressions = GetModel(SuppressionModel, tenantId);
  await suppressions.forgetAddress(user, user.deletedAt);
  await suppressions.replaceCreator(user.userId, user.replacement);
};

/**
 * A template stores its author by user id; rows written before that, and not
 * yet converted, hold the e-mail. Nothing writes an e-mail there since, so
 * none is a later account's.
 */
const eraseFromTemplates: ErasureStep = async (
  tenantId,
  { userId, email, replacement },
) => {
  const templates = GetModel(TemplateModel, tenantId);
  await templates.replaceAuthor(userId, replacement);
  await templates.replaceAuthor(email, replacement);
};

const eraseFromTemplateVersions: ErasureStep = async (
  tenantId,
  { userId, email, replacement },
) => {
  const versions = GetModel(TemplateVersionModel, tenantId);
  await versions.replaceAuthor(userId, replacement);
  await versions.replaceAuthor(email, replacement);
};

/** One step per table holding data about a user, each safe to run again. */
const ERASURE_STEPS: readonly ErasureStep[] = [
  eraseFromSends,
  eraseFromSuppressions,
  eraseFromTemplates,
  eraseFromTemplateVersions,
];

/**
 * Erases, in each workspace the deleted user belonged to, what the module
 * keeps about them. A repeated run finds nothing left to change.
 */
export const pseudonymiseDeletedUser: HookHandler<Hook.USER_DELETED> = async ({
  userId,
  email,
  tenantIds,
  deletedAt,
}) => {
  const replacement = pseudonymOf(userId);
  const user = { userId, email, replacement, deletedAt };
  for (const tenantId of tenantIds) {
    for (const step of ERASURE_STEPS) await step(tenantId, user);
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
