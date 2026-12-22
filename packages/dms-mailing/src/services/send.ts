import {
  type BatchEmailMessageResponse,
  type BatchEmailParams,
  type BatchEmailResponse,
  type BufferAttachment,
  type EmailAddress,
  type EmailParams,
  type EmailResponse,
  GetCapabilities,
  Send,
  SendBatch,
} from "@antelopejs/interface-email";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { procedureOriginJson } from "../automation/automation-interface";
import { mapInChunks } from "../chunks";
import { MODULE_ID } from "../constants";
import {
  type MailingTemplate,
  SendEventModel,
  SendModel,
  TemplateModel,
} from "../db";
import {
  missingRequiredVariables,
  missingSystemVariables,
  renderPlainText,
  resolveEmail,
  type ValueFormat,
  valueFormatOf,
} from "../engine";
import type {
  SendTemplateParams,
  SendTemplateResult,
} from "@antelopejs/interface-dms-mailing";
import {
  type MailingSettingsValues,
  type ResolvedEmail,
  type SendStatus,
  stageOf,
  type TemplateAttentionReason,
  type TemplateContent,
} from "../types";
import { publishSendCreated } from "../realtime";
import { attachmentsLog, checkAttachments } from "./attachments";
import { renderEmailHtml } from "./render";
import { SendError } from "./send-error";
import { getSettings, type SettingsReader } from "./settings";
import { toSendStatus } from "./status";
import { refreshAttentionIfFlagged } from "./template-attention";
import {
  hasDraft,
  localeContentOf,
  parseVariables,
  pickLocale,
  publishedSnapshot,
  publishedVersionOf,
  type VersionedSnapshot,
  workingSnapshot,
} from "./templates";
import { addressOf, nameOf, toRecipients } from "./addresses";

export interface PreparedSend {
  content: TemplateContent;
  locale: string;
  /** Locale the caller asked for, blank when it let the fallback pick. */
  requestedLocale: string;
  /** Template version the content belongs to; 0 for a draft. */
  version: number;
  /** How its typed values are written: the locale, the version's `date` paths. */
  format: ValueFormat;
  templateId: string;
  slug: string;
  tenantId: string;
  /** The template's category: a marketing one requires its unsubscribe URL. */
  category: string;
  /** Why the template needed a look when the send started. */
  attention: string;
  /** The files every recipient gets; absent for most sends. */
  attachments?: BufferAttachment[];
  cc?: EmailAddress[];
  replyTo?: EmailAddress;
}

/**
 * What the module's own routes add to a `SendTemplate` call: the version a
 * content override belongs to, so a send again records the version it
 * repeats rather than the draft marker.
 */
export interface ModuleSendParams extends SendTemplateParams {
  version?: number;
}

const DRAFT_VERSION = 0;
const NEVER_SENT: TemplateAttentionReason = "never_sent";
const TEST_SUBJECT_PREFIX = "[TEST] ";

/** Source of a real send started by hand from the module's dialog. */
export const MANUAL_SEND_SOURCE = "dms-mailing:manual";

interface SendOutcome {
  latencyMs: number | null;
  provider?: string;
  providerMessageId?: string;
  error?: string;
}

export interface SendRecordInput {
  prepared: PreparedSend;
  to: EmailAddress;
  params: SendTemplateParams;
  status: SendStatus;
  outcome: SendOutcome;
}

export interface DeliveredMessage {
  to: EmailAddress;
  status: SendStatus;
  outcome: SendOutcome;
}

export interface DeliveryInput {
  prepared: PreparedSend;
  settings: MailingSettingsValues;
  subject: string;
  html: string;
  /** The plain-text alternative of `html`. */
  text?: string;
  recipients: EmailAddress[];
}

export type EmailSender = (params: EmailParams) => Promise<EmailResponse>;

export type BatchEmailSender = (
  params: BatchEmailParams,
) => Promise<BatchEmailResponse>;

export type SendRecorder = (
  tenantId: string,
  input: SendRecordInput,
) => Promise<string>;

const MISSING_BATCH_RESPONSE =
  "The provider returned no result for this message";

/** The send id of a recipient no send row was written for. */
export const UNRECORDED_SEND_ID = "";

const SINGLE_MESSAGE = 1;
/** An event store may take 200 ms to confirm one write: a long list cannot wait for each in turn. */
const RECORDED_AT_ONCE = 50;

const OUTCOME_SEVERITY: Record<SendStatus, number> = {
  clicked: 0,
  opened: 1,
  delivered: 2,
  sent: 3,
  queued: 4,
  unsubscribed: 5,
  suppressed: 6,
  spam: 7,
  bounced: 8,
  failed: 9,
};

/**
 * The content a send renders and the version it belongs to. A real send gets
 * what customers receive; a test send gets the draft when there is one, so a
 * change can be tried before it is published.
 */
function resolveContent(
  template: MailingTemplate,
  params: ModuleSendParams,
): VersionedSnapshot {
  if (params.content)
    return {
      ...workingSnapshot(template),
      content: params.content,
      version: params.version ?? DRAFT_VERSION,
    };
  if (params.isTest && (hasDraft(template) || !publishedVersionOf(template)))
    return { ...workingSnapshot(template), version: DRAFT_VERSION };
  const version = publishedVersionOf(template);
  return { ...publishedSnapshot(template), version };
}

const isManualRealSend = (params: ModuleSendParams): boolean =>
  params.source === MANUAL_SEND_SOURCE && !params.isTest;

/**
 * The required variables a manual real send lacks. Such a send is refused
 * whatever `blockOnMissingVariables` says: a person typed its values for real
 * recipients, so a blank there is a slip, not a caller's choice.
 */
export function missingManualVariables(
  template: MailingTemplate,
  params: ModuleSendParams,
): string[] {
  return isManualRealSend(params)
    ? missingRequiredVariables(parseVariables(template), params.variables ?? {})
    : [];
}

/**
 * The missing values a send is refused over. `blockOnMissingVariables` refuses
 * on any of them; a manual real send always refuses on the required system
 * URLs, like on its other required variables. A test send never waits for
 * an unsubscribe URL: it goes to the team, not to a subscriber.
 */
export function refusedMissing(
  params: ModuleSendParams,
  isBlocking: boolean,
  missing: string[],
  missingSystem: string[],
): string[] {
  const system = params.isTest ? [] : missingSystem;
  if (isBlocking) return [...missing, ...system];
  return isManualRealSend(params) ? system : [];
}

export interface RenderedSend {
  email: ResolvedEmail;
  html: string;
}

/** The e-mail a send delivers, or a refusal over its missing values. */
export async function renderForSend(
  prepared: PreparedSend,
  params: ModuleSendParams,
  isBlocking: boolean,
): Promise<RenderedSend> {
  const localeContent = localeContentOf(prepared.content, prepared.locale);
  if (!localeContent) {
    throw new SendError(
      "invalid_content",
      `Template "${prepared.slug}" has no content for "${prepared.locale}"`,
    );
  }
  const variables = params.variables ?? {};
  const email = resolveEmail(localeContent, variables, "send", prepared.format);
  const refused = refusedMissing(
    params,
    isBlocking,
    email.missing,
    missingSystemVariables(localeContent, prepared.category, variables),
  );
  if (refused.length) {
    throw new SendError("missing_variables", refused.join(", "));
  }
  return { email, html: await renderEmailHtml(email, prepared.locale) };
}

export async function prepare(
  tenantId: string,
  slug: string,
  params: ModuleSendParams,
  settingsOf: SettingsReader = getSettings,
): Promise<PreparedSend> {
  const template = await GetModel(TemplateModel, tenantId).getBySlug(slug);
  if (!template) {
    throw new SendError("template_not_found", `Unknown template "${slug}"`);
  }
  if (template.status !== "live" && !params.isTest) {
    throw new SendError(
      "template_not_live",
      `Template "${slug}" is ${template.status}`,
    );
  }
  const missing = missingManualVariables(template, params);
  if (missing.length) {
    throw new SendError("missing_variables", missing.join(", "));
  }
  const attachments = checkAttachments(params.attachments);
  const { content, version, variables } = resolveContent(template, params);
  const settings = await settingsOf(tenantId);
  const locale = pickLocale(content, params.locale, settings.fallbackLocale);
  return {
    content,
    locale,
    requestedLocale: params.locale ?? "",
    version,
    format: valueFormatOf(locale, variables),
    templateId: template._id,
    slug,
    tenantId,
    category: template.category ?? "",
    attention: template.attention,
    attachments,
    cc: params.cc?.length ? params.cc : undefined,
    replyTo: params.replyTo,
  };
}

/** The subject a recipient sees: a test says so before anything else. */
export function subjectFor(subject: string, isTest: boolean): string {
  return isTest ? `${TEST_SUBJECT_PREFIX}${subject}` : subject;
}

export function messageFor(
  input: DeliveryInput,
  to: EmailAddress,
): EmailParams {
  const { prepared, settings, subject, html, text } = input;
  return {
    to,
    subject,
    html,
    text: text || undefined,
    from: settings.senderEmail
      ? { email: settings.senderEmail, name: settings.senderName || undefined }
      : undefined,
    replyTo: prepared.replyTo ?? (settings.replyTo || undefined),
    cc: prepared.cc,
    tags: [MODULE_ID, prepared.slug],
    metadata: {
      tenantId: prepared.tenantId,
      templateSlug: prepared.slug,
    },
    tracking: { opens: true, clicks: true },
    attachments: prepared.attachments,
  };
}

export function matchBatchResponses(
  recipients: EmailAddress[],
  responses: BatchEmailMessageResponse[],
  batchLatencyMs: number,
): DeliveredMessage[] {
  const byIndex = new Map(
    responses.map((response) => [response.index, response]),
  );
  const latencyMs = Math.round(
    batchLatencyMs / Math.max(recipients.length, SINGLE_MESSAGE),
  );
  return recipients.map((to, index) =>
    toDelivered(to, byIndex.get(index), latencyMs),
  );
}

function toDelivered(
  to: EmailAddress,
  response: EmailResponse | undefined,
  latencyMs: number,
): DeliveredMessage {
  if (!response) {
    return {
      to,
      status: "failed",
      outcome: { latencyMs, error: MISSING_BATCH_RESPONSE },
    };
  }
  return {
    to,
    status: response.success ? toSendStatus(response.status) : "failed",
    outcome: {
      latencyMs,
      provider: response.provider,
      providerMessageId: response.messageId,
      error: response.error?.message,
    },
  };
}

async function deliverOne(
  input: DeliveryInput,
  to: EmailAddress,
  send: EmailSender,
): Promise<DeliveredMessage> {
  const startedAt = Date.now();
  try {
    const response = await send(messageFor(input, to));
    return toDelivered(to, response, Date.now() - startedAt);
  } catch (error) {
    return {
      to,
      status: "failed",
      outcome: {
        latencyMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

export async function deliverEach(
  input: DeliveryInput,
  send: EmailSender = Send,
): Promise<DeliveredMessage[]> {
  const delivered: DeliveredMessage[] = [];
  for (const to of input.recipients) {
    delivered.push(await deliverOne(input, to, send));
  }
  return delivered;
}

function failAll(
  recipients: EmailAddress[],
  latencyMs: number,
  error: string,
): DeliveredMessage[] {
  return recipients.map((to) => ({
    to,
    status: "failed",
    outcome: { latencyMs, error },
  }));
}

export async function deliverBatch(
  input: DeliveryInput,
  sendBatch: BatchEmailSender = SendBatch,
): Promise<DeliveredMessage[]> {
  const startedAt = Date.now();
  try {
    const batch = await sendBatch({
      messages: input.recipients.map((to) => messageFor(input, to)),
    });
    return matchBatchResponses(
      input.recipients,
      batch.responses,
      Date.now() - startedAt,
    );
  } catch (error) {
    return failAll(
      input.recipients,
      Date.now() - startedAt,
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function supportsBatch(): Promise<boolean> {
  try {
    const capabilities = await GetCapabilities();
    return capabilities.features.batch;
  } catch {
    return false;
  }
}

async function deliver(input: DeliveryInput): Promise<DeliveredMessage[]> {
  const canBatch = input.recipients.length > 1 && (await supportsBatch());
  return canBatch ? deliverBatch(input) : deliverEach(input);
}

async function record(
  tenantId: string,
  input: SendRecordInput,
): Promise<string> {
  const { prepared, to, params, status, outcome } = input;
  const [sendId] = await GetModel(SendModel, tenantId).insertSend({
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
    json_variables: JSON.stringify(params.variables ?? {}),
    json_attachments: attachmentsLog(prepared.attachments),
    json_cc: prepared.cc && JSON.stringify(prepared.cc.map(addressOf)),
    opens: 0,
    clicks: 0,
    isTest: Boolean(params.isTest),
  });
  await new SendEventModel(tenantId).insertForActiveSend({
    sendId,
    type: status,
    json_details: JSON.stringify(
      outcome.error ? { reason: outcome.error } : {},
    ),
  });
  publishSendCreated(tenantId, sendId);
  return sendId;
}

async function recordOne(
  prepared: PreparedSend,
  params: SendTemplateParams,
  message: DeliveredMessage,
  save: SendRecorder,
): Promise<SendTemplateResult> {
  try {
    const sendId = await save(prepared.tenantId, {
      prepared,
      to: message.to,
      params,
      status: message.status,
      outcome: message.outcome,
    });
    return {
      sendId,
      status: message.status,
      messageId: message.outcome.providerMessageId,
      error: message.outcome.error,
    };
  } catch (error) {
    return {
      sendId: UNRECORDED_SEND_ID,
      status: "failed",
      messageId: message.outcome.providerMessageId,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function recordAll(
  prepared: PreparedSend,
  params: SendTemplateParams,
  delivered: DeliveredMessage[],
  save: SendRecorder = record,
): Promise<SendTemplateResult[]> {
  return mapInChunks(delivered, RECORDED_AT_ONCE, (message) =>
    recordOne(prepared, params, message, save),
  );
}

export function aggregateResults(
  results: SendTemplateResult[],
): SendTemplateResult {
  const first = results[0];
  const worst = results.reduce((left, right) =>
    OUTCOME_SEVERITY[right.status] > OUTCOME_SEVERITY[left.status]
      ? right
      : left,
  );
  return {
    sendId: first.sendId,
    status: worst.status,
    messageId: first.messageId,
    error: results.find((result) => result.error)?.error,
    results,
  };
}

export async function sendTemplate(
  slug: string,
  params: ModuleSendParams,
): Promise<SendTemplateResult> {
  const recipients = toRecipients(params.to);
  if (recipients.length === 0) {
    throw new SendError("no_recipient", `Template "${slug}" has no recipient`);
  }
  const prepared = await prepare(params.tenantId, slug, params);
  const settings = await getSettings(params.tenantId);
  const { email, html } = await renderForSend(
    prepared,
    params,
    settings.blockOnMissingVariables,
  );
  const delivered = await deliver({
    prepared,
    settings,
    subject: subjectFor(email.subject, Boolean(params.isTest)),
    html,
    text: renderPlainText(email, prepared.locale),
    recipients,
  });
  const results = await recordAll(prepared, params, delivered);
  if (!params.isTest)
    await refreshAttentionIfFlagged(params.tenantId, prepared, NEVER_SENT);
  return aggregateResults(results);
}
