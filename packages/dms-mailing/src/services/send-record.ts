import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type {
  SendTemplateParams,
  SendTemplateResult,
} from "@antelopejs/interface-dms-mailing";
import { procedureOriginJson } from "../automation/automation-interface";
import { chunksOf, mapInChunks } from "../chunks";
import {
  type MailingSendEvent,
  type NewSend,
  SendEventModel,
  SendModel,
} from "../db";
import { publishSendsCreated } from "../realtime";
import { stageOf } from "../types";
import { addressOf, carriedReplyTo, nameOf, toRecipients } from "./addresses";
import { attachmentsLog } from "./attachments";
import { removeSendsIfWorkspaceDeleted } from "./deleted-workspace";
import type { DeliveredMessage, PreparedSend } from "./send";
import { storedVariablesOf } from "./stored-dates";

export interface SendRecordInput extends DeliveredMessage {
  sendId: string;
  at: Date;
  prepared: PreparedSend;
  params: SendTemplateParams;
}

/**
 * Records sends in one go. One that fails may have recorded some of them, and
 * is given each again on its own.
 */
export type SendRecorder = (
  tenantId: string,
  inputs: SendRecordInput[],
) => Promise<void>;

/** The send id of a recipient no send row was written for. */
export const UNRECORDED_SEND_ID = "";

const RECORDED_PER_WRITE = 500;
/** How many sends of a failed write are recorded at the same time. */
const RECORDED_AT_ONCE = 50;

function sendRow(input: SendRecordInput): NewSend {
  const { sendId, at, prepared, to, params, status, outcome } = input;
  const replyTo = carriedReplyTo(prepared);
  return {
    _id: sendId,
    createdAt: at,
    templateId: prepared.templateId,
    templateSlug: prepared.slug,
    locale: prepared.locale,
    requestedLocale: prepared.requestedLocale,
    templateVersion: prepared.version,
    recipientEmail: addressOf(to),
    recipientName: nameOf(to),
    status,
    stage: stageOf(status),
    provider: outcome.provider,
    providerMessageId: outcome.providerMessageId,
    latencyMs: outcome.latencyMs,
    error: outcome.error,
    source: params.source,
    json_origin: procedureOriginJson(),
    ...storedVariablesOf(params.variables),
    json_attachments: attachmentsLog(prepared.attachments),
    json_cc: prepared.cc && JSON.stringify(prepared.cc.map(addressOf)),
    json_reply_to:
      replyTo && JSON.stringify(toRecipients(replyTo).map(addressOf)),
    hasOwnReplyTo: prepared.replyTo ? true : undefined,
    opens: 0,
    clicks: 0,
    isTest: Boolean(params.isTest),
  };
}

function firstEvent(input: SendRecordInput): MailingSendEvent {
  const { sendId, at, status, outcome } = input;
  const details = outcome.error ? { reason: outcome.error } : {};
  return {
    _id: `${sendId}-0`,
    sendId,
    type: status,
    at,
    json_details: JSON.stringify(details),
  };
}

/** Writes the sends and their first events, and announces them. */
export async function recordSends(
  tenantId: string,
  inputs: SendRecordInput[],
): Promise<void> {
  await GetModel(SendModel, tenantId).insertSends(inputs.map(sendRow));
  await new SendEventModel(tenantId).stream.append(inputs.map(firstEvent));
  const sendIds = inputs.map(({ sendId }) => sendId);
  await removeSendsIfWorkspaceDeleted(tenantId, sendIds);
  publishSendsCreated(tenantId, sendIds);
}

/**
 * Records the sends together, or each on its own when that fails: one that
 * cannot be recorded leaves the others in the log.
 */
async function recordTogether(
  tenantId: string,
  inputs: SendRecordInput[],
  save: SendRecorder,
): Promise<SendTemplateResult[]> {
  try {
    await save(tenantId, inputs);
    return inputs.map(({ sendId, status, outcome }) => ({
      sendId,
      status,
      messageId: outcome.providerMessageId,
      error: outcome.error,
    }));
  } catch (error) {
    if (inputs.length > 1) {
      const alone = await mapInChunks(inputs, RECORDED_AT_ONCE, (input) =>
        recordTogether(tenantId, [input], save),
      );
      return alone.flat();
    }
    return inputs.map(({ outcome }) => ({
      sendId: UNRECORDED_SEND_ID,
      status: "failed",
      messageId: outcome.providerMessageId,
      error: error instanceof Error ? error.message : String(error),
    }));
  }
}

export async function recordAll(
  prepared: PreparedSend,
  params: SendTemplateParams,
  delivered: DeliveredMessage[],
  save: SendRecorder = recordSends,
): Promise<SendTemplateResult[]> {
  const results: SendTemplateResult[] = [];
  for (const messages of chunksOf(delivered, RECORDED_PER_WRITE)) {
    const at = new Date();
    const inputs = messages.map((message) => ({
      ...message,
      sendId: randomUUID(),
      at,
      prepared,
      params,
    }));
    results.push(...(await recordTogether(prepared.tenantId, inputs, save)));
  }
  return results;
}
