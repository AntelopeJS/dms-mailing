import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type MailingSend,
  type MailingSendEvent,
  SendEventModel,
  SendModel,
} from "../db";
import type { SuppressionSummary } from "../types";
import { RANK } from "./events";
import { findSuppression } from "./suppressions";

/** One send of the log, its events oldest first, and its address's entry. */
export interface SendDetail {
  send: MailingSend;
  events: MailingSendEvent[];
  /** The recipient's entry on the suppression list, `null` when it has none. */
  suppression: SuppressionSummary | null;
}

/** Where an imported event comes in its import, after them all for another one. */
function importIndexOf({ _id, sendId }: MailingSendEvent): number {
  const index = _id.startsWith(`${sendId}-`)
    ? Number(_id.slice(sendId.length + 1))
    : Number.NaN;
  return Number.isNaN(index) ? Number.MAX_SAFE_INTEGER : index;
}

/**
 * Oldest first. Events of one instant follow the order they were imported in,
 * then the one a send goes through.
 */
function byTime(left: MailingSendEvent, right: MailingSendEvent): number {
  return (
    left.at.getTime() - right.at.getTime() ||
    importIndexOf(left) - importIndexOf(right) ||
    RANK[left.type] - RANK[right.type]
  );
}

/** A send of the tenant's log with its timeline; absent when there is none. */
export async function sendDetail(
  tenantId: string,
  sendId: string,
): Promise<SendDetail | undefined> {
  const send = await GetModel(SendModel, tenantId).get(sendId);
  if (!send) return undefined;
  const [events, suppression] = await Promise.all([
    new SendEventModel(tenantId).getBySend(sendId),
    findSuppression(tenantId, send.recipientEmail),
  ]);
  events.sort(byTime);
  return { send, events, suppression };
}
