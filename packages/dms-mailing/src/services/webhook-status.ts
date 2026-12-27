import type { SendEventType } from "@antelopejs/interface-dms-mailing";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type MailingWebhookStatus,
  SendModel,
  WebhookStatusModel,
} from "../db";
import type { WebhookReceipt, WebhookRefusal, WebhookStatus } from "../types";
import { isObject, isText } from "../validation/guards";
import { webhookSecretMatches } from "./events";
import { WEBHOOK_SECRET_HEADER } from "../constants";
import { nullProto } from "../types/null-proto";

export { WEBHOOK_SECRET_HEADER };

/** The message id of the event the settings' "Send a test event" posts. */
export const WEBHOOK_TEST_MESSAGE_ID = "dms-mailing-webhook-test";

const WEBHOOK_TEST_EVENT_TYPE: SendEventType = "delivered";
const WEBHOOK_TEST_TIMEOUT_MS = 10_000;
const JSON_CONTENT_TYPE = "application/json";

const DEFAULT_PROVIDER_SLUG = "provider";
const MAX_PROVIDER_LENGTH = 64;

/** How many refusals over the secret a workspace remembers per window. */
const MAX_SECRET_REFUSALS = 20;
const SECRET_REFUSAL_WINDOW_MS = 60_000;

/** What the webhook answers a caller it refuses, in its own words. */
const WEBHOOK_REFUSAL_MESSAGES: Record<WebhookRefusal, string> = nullProto({
  missing_secret: `The ${WEBHOOK_SECRET_HEADER} header is missing. Send the webhook secret shown in Mailing > Settings > Provider & webhook.`,
  bad_secret: `The ${WEBHOOK_SECRET_HEADER} header does not match the webhook secret of this workspace (Mailing > Settings > Provider & webhook). It changes when the secret is rotated.`,
  invalid_event:
    'The body is not a mailing event: send JSON with "messageId" and "type".',
});

/** The body of a refused webhook call. */
export type WebhookRefusalBody = {
  error: "webhook_refused";
  reason: WebhookRefusal;
  message: string;
};

/** What "Send a test event" found when it called the webhook URL. */
export interface WebhookTestOutcome {
  isReceived: boolean;
  url: string;
  durationMs: number;
  /** The HTTP status the URL answered; absent when it could not be reached. */
  httpStatus?: number;
  /** Why the webhook refused the test event. */
  refusal?: WebhookRefusal;
  /** Why the URL could not be reached (`ECONNREFUSED`, a timeout…). */
  networkError?: string;
}

export type WebhookFetch = (
  url: string,
  init: RequestInit,
) => Promise<Response>;

export function refusalBody(reason: WebhookRefusal): WebhookRefusalBody {
  return {
    error: "webhook_refused",
    reason,
    message: WEBHOOK_REFUSAL_MESSAGES[reason],
  };
}

/** Why a request's secret is refused, `null` when it carries the tenant's. */
export function secretRefusal(
  provided: string | undefined,
  stored: string | undefined,
): WebhookRefusal | null {
  if (!provided) return "missing_secret";
  return webhookSecretMatches(provided, stored) ? null : "bad_secret";
}

export function isWebhookTestEvent(messageId: string): boolean {
  return messageId === WEBHOOK_TEST_MESSAGE_ID;
}

export async function hasSendForMessage(
  tenantId: string,
  messageId: string,
): Promise<boolean> {
  const send = await GetModel(SendModel, tenantId).getByProviderMessageId(
    messageId,
  );
  return send !== undefined;
}

/** A provider's label as the webhook URL and the last refusal hold it. */
export function providerSlug(name: string | undefined): string {
  const slug = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_PROVIDER_LENGTH);
  return slug || DEFAULT_PROVIDER_SLUG;
}

async function writeStatus(
  tenantId: string,
  patch: Partial<MailingWebhookStatus>,
): Promise<void> {
  try {
    await GetModel(WebhookStatusModel, tenantId).record(tenantId, patch);
  } catch (error) {
    Logging.Error("[dms-mailing] Could not record the webhook status:", error);
  }
}

/** Remembers the last request the webhook accepted; never throws. */
export function noteWebhookReceived(
  tenantId: string,
  receipt: Omit<WebhookReceipt, "at">,
): Promise<void> {
  return writeStatus(tenantId, {
    receivedAt: new Date(),
    receivedProvider: receipt.provider,
    receivedType: receipt.type,
    isReceivedMatched: receipt.isMatched,
    isReceivedTest: receipt.isTest,
  });
}

interface RefusalWindow {
  startedAt: number;
  count: number;
}

const secretRefusals = new Map<string, RefusalWindow>();

/** Counts a refusal over the secret, and says whether its window is full. */
function isWindowFull(tenantId: string): boolean {
  const now = Date.now();
  const current = secretRefusals.get(tenantId);
  if (!current || now - current.startedAt >= SECRET_REFUSAL_WINDOW_MS) {
    secretRefusals.set(tenantId, { startedAt: now, count: 1 });
    return false;
  }
  current.count += 1;
  return current.count > MAX_SECRET_REFUSALS;
}

/**
 * Remembers the last request the webhook refused; never throws. Refusals over
 * the secret are written until their window is full.
 */
export async function noteWebhookRefused(
  tenantId: string,
  provider: string,
  reason: WebhookRefusal,
): Promise<void> {
  if (reason !== "invalid_event" && isWindowFull(tenantId)) return;
  await writeStatus(tenantId, {
    refusedAt: new Date(),
    refusedProvider: providerSlug(provider),
    refusedReason: reason,
  });
}

export function toWebhookStatus(
  row: MailingWebhookStatus | undefined,
): WebhookStatus {
  return {
    lastReceived: row?.receivedAt
      ? {
          at: row.receivedAt,
          provider: row.receivedProvider ?? "",
          type: row.receivedType ?? "",
          isMatched: !!row.isReceivedMatched,
          isTest: !!row.isReceivedTest,
        }
      : null,
    lastRefused:
      row?.refusedAt && row.refusedReason
        ? {
            at: row.refusedAt,
            provider: row.refusedProvider ?? "",
            reason: row.refusedReason,
          }
        : null,
  };
}

export async function readWebhookStatus(
  tenantId: string,
): Promise<WebhookStatus> {
  return toWebhookStatus(
    await GetModel(WebhookStatusModel, tenantId).get(tenantId),
  );
}

function isWebhookRefusal(value: unknown): value is WebhookRefusal {
  return isText(value) && Object.hasOwn(WEBHOOK_REFUSAL_MESSAGES, value);
}

/**
 * What the webhook itself says in a response: that it took the test event, or
 * why it refused it. Neither when another endpoint answers.
 */
async function answerOf(
  response: Response,
): Promise<Pick<WebhookTestOutcome, "isReceived" | "refusal">> {
  const body: unknown = await response.json().catch(() => undefined);
  if (!isObject(body)) return { isReceived: false, refusal: undefined };
  return response.ok
    ? { isReceived: body.test === true }
    : {
        isReceived: false,
        refusal: isWebhookRefusal(body.reason) ? body.reason : undefined,
      };
}

/**
 * Posts a test event to the webhook URL the settings show, the way a
 * provider would: the URL, the secret and the event format are all tried. A
 * redirect is an answer, not an address to follow.
 */
export async function sendWebhookTest(
  url: string,
  secret: string,
  fetcher: WebhookFetch = fetch,
): Promise<WebhookTestOutcome> {
  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  try {
    const response = await fetcher(url, {
      method: "POST",
      redirect: "manual",
      headers: {
        "content-type": JSON_CONTENT_TYPE,
        [WEBHOOK_SECRET_HEADER]: secret,
      },
      body: JSON.stringify({
        messageId: WEBHOOK_TEST_MESSAGE_ID,
        type: WEBHOOK_TEST_EVENT_TYPE,
        details: { test: true },
      }),
      signal: AbortSignal.timeout(WEBHOOK_TEST_TIMEOUT_MS),
    });
    return {
      ...(await answerOf(response)),
      url,
      durationMs: elapsed(),
      httpStatus: response.status,
    };
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    const causeMessage =
      isObject(cause) && isText(cause.message) ? cause.message : undefined;
    return {
      isReceived: false,
      url,
      durationMs: elapsed(),
      networkError:
        error instanceof Error
          ? (causeMessage ?? error.message)
          : String(error),
    };
  }
}
