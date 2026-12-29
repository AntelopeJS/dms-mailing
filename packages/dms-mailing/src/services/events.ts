import { createHash, timingSafeEqual } from "node:crypto";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { ProcedureOrigin } from "@antelopejs/interface-dms-automation";
import {
  emailEventChannel,
  type EmailEventPayload,
} from "../automation/email-event-trigger";
import {
  isPseudonym,
  type MailingSend,
  type MailingSendEvent,
  SendEventModel,
  SendModel,
  SuppressionModel,
  takesEvents,
  quotesAddress,
} from "../db";
import type {
  EmailEvent,
  SendEventType,
  SendStatus,
} from "@antelopejs/interface-dms-mailing";
import { procedureOrigin } from "../automation/automation-interface";
import { recipientAddress } from "../mailboxes";
import { keyedQueue } from "../keyed-queue";
import { publishSendUpdated } from "../realtime";
import { notifyProblems } from "./notify";
import { removeSendsIfWorkspaceDeleted } from "./deleted-workspace";
import { suppressAddress, suppressionReasonOf } from "./suppressions";
import { isText } from "../validation/guards";
import { isJsonObject } from "../validation/json";
import {
  parseStored,
  storedEventIdsSchema,
  storedOriginSchema,
} from "../validation/stored.schema";
import { PROBLEM_STATUSES } from "../types";
import { nullProto } from "../types/null-proto";

export interface SendCounters {
  status: SendStatus;
  opens: number;
  clicks: number;
}

type CounterKey = keyof Pick<SendCounters, "opens" | "clicks">;

/** How far along its way each status takes a send. */
export const RANK: Record<SendStatus, number> = nullProto({
  queued: 0,
  sent: 1,
  delivered: 2,
  opened: 3,
  clicked: 4,
  unsubscribed: 5,
  spam: 6,
  bounced: 7,
  failed: 7,
  suppressed: 8,
});

const COUNTERS: Partial<Record<SendEventType, CounterKey>> = nullProto({
  opened: "opens",
  clicked: "clicks",
});

/**
 * How often an event tries to count while other writers of its send come
 * first. {@link inMessageQueue} leaves only those of other backends, and each
 * lost try is a write of theirs that landed.
 */
const MAX_ACTIVITY_ATTEMPTS = 100;

const RECENT_EVENTS_KEPT = 20;

/**
 * Statuses a later sign of delivery overrides: a provider failure reported by
 * webhook (`421 4.3.0`) is often a deferral the provider retried.
 */
const DEFERRABLE_STATUSES = new Set<SendStatus>(["failed"]);
const CLEARED_ERROR = "";

const SOFT_BOUNCE_TYPE = /soft|transient|temporary/i;
const HARD_BOUNCE_TYPE = /hard|permanent/i;
/** A temporary SMTP answer: a `4xx` reply code or a `4.x.x` enhanced status. */
const SOFT_SMTP_ANSWER = /^\s*4\d\d\b|\b4\.\d{1,3}\.\d{1,3}\b/;

/** The text an event's details hold under `key`, else an empty string. */
function textOf(details: EmailEvent["details"], key: string): string {
  const value =
    details && Object.hasOwn(details, key) ? details[key] : undefined;
  return isText(value) ? value : "";
}

/**
 * The provider's own words for a problem event (`550 5.1.1 Mailbox does not
 * exist`), kept on the send so the log shows why it failed. Other events
 * leave the stored error alone.
 */
export function problemReason(
  event: Pick<EmailEvent, "type" | "details">,
): string | undefined {
  if (!PROBLEM_STATUSES.includes(event.type)) return undefined;
  return textOf(event.details, "reason") || undefined;
}

function overridesStatus(current: SendStatus, next: SendStatus): boolean {
  if (DEFERRABLE_STATUSES.has(current))
    return next !== current && RANK[next] >= RANK.delivered;
  return RANK[next] > RANK[current];
}

export function applyEvent(
  current: SendCounters,
  type: SendEventType,
): SendCounters {
  const counter = COUNTERS[type];
  const next: SendCounters = { ...current };
  if (counter) next[counter] = current[counter] + 1;
  if (overridesStatus(current.status, type)) next.status = type;
  return next;
}

/**
 * Whether a bounce is temporary (a full mailbox, a greylisting): the
 * provider's `bounceType` when it gives one, else the SMTP answer's class.
 */
export function isSoftBounce(event: Pick<EmailEvent, "details">): boolean {
  const bounceType = textOf(event.details, "bounceType");
  if (SOFT_BOUNCE_TYPE.test(bounceType)) return true;
  if (HARD_BOUNCE_TYPE.test(bounceType)) return false;
  return SOFT_SMTP_ANSWER.test(textOf(event.details, "reason"));
}

/**
 * The error the send keeps after an event: the provider's words for a
 * problem, none once a deferred failure turns out delivered, else unchanged.
 */
export function errorAfter(
  event: Pick<EmailEvent, "type" | "details">,
  previous: SendStatus,
  next: SendStatus,
): string | undefined {
  const reason = problemReason(event);
  if (reason) return reason;
  const recovered = DEFERRABLE_STATUSES.has(previous) && previous !== next;
  return recovered && !PROBLEM_STATUSES.includes(next)
    ? CLEARED_ERROR
    : undefined;
}

/** The newest event of the send, whatever the order events arrive in. */
function lastEventAtAfter(send: MailingSend, event: EmailEvent): Date {
  const at = event.at ?? new Date();
  return send.lastEventAt && send.lastEventAt > at ? send.lastEventAt : at;
}

function activityOf(send: MailingSend, event: EmailEvent) {
  const counters = applyEvent(
    { status: send.status, opens: send.opens, clicks: send.clicks },
    event.type,
  );
  return {
    ...counters,
    lastEventAt: lastEventAtAfter(send, event),
    provider: event.provider,
    error: errorAfter(event, send.status, counters.status),
    isSoftBounce: event.type === "bounced" ? isSoftBounce(event) : undefined,
  };
}

/** The run that made the send; none when it has none or its record is corrupt. */
function originOf(send: MailingSend): ProcedureOrigin | undefined {
  if (!send.json_origin) return undefined;
  try {
    return parseStored(
      send.json_origin,
      storedOriginSchema,
      "a procedure origin",
    );
  } catch {
    return undefined;
  }
}

/**
 * The run an event on `send` is caused by: the step recording it, when a
 * step does, else the run that made the send, so a chain of runs grows with
 * each step that writes and a loop through a send stops.
 */
function causeOf(send: MailingSend): ProcedureOrigin | undefined {
  return procedureOrigin() ?? originOf(send);
}

async function publishEmailEvent(
  payload: EmailEventPayload,
  send: MailingSend,
): Promise<void> {
  emailEventChannel.emitCausedBy(payload, causeOf(send));
  publishSendUpdated(payload.tenantId, payload.sendId);
  await notifyProblems(payload.tenantId, {
    sendId: send._id,
    templateSlug: send.templateSlug,
    type: payload.type,
    isTest: send.isTest,
  });
}

const eventIdOf = (details: EmailEvent["details"]): string =>
  textOf(details, "eventId");

type StoredEventIdentity = Pick<
  MailingSendEvent,
  "type" | "at" | "json_details"
>;
type IncomingEventIdentity = Pick<EmailEvent, "type" | "at" | "details">;

/**
 * Whether a stored event is the one a webhook delivers again: the same
 * provider event id, or the same type, time and details when it has none.
 */
export function isSameEvent(
  stored: StoredEventIdentity,
  event: IncomingEventIdentity,
): boolean {
  const eventId = eventIdOf(event.details);
  if (eventId) {
    const storedDetails: unknown = JSON.parse(stored.json_details || "{}");
    return (
      eventIdOf(isJsonObject(storedDetails) ? storedDetails : undefined) ===
      eventId
    );
  }
  if (!event.at || stored.type !== event.type) return false;
  return (
    new Date(stored.at).getTime() === event.at.getTime() &&
    stored.json_details === JSON.stringify(event.details ?? {})
  );
}

/**
 * The key a subscriber deduplicates a provider event on: the provider's event
 * id when it gives one, else the identity {@link isSameEvent} compares. An
 * event with neither an id nor a time gets the time it was received, so a
 * repeated delivery of it gets another key.
 */
export function eventDeliveryId(
  sendId: string,
  event: Pick<EmailEvent, "type" | "details">,
  at: Date,
): string {
  const eventId = eventIdOf(event.details);
  if (eventId) return `${sendId}:${eventId}`;
  const identity = `${event.type}|${at.toISOString()}|${JSON.stringify(event.details ?? {})}`;
  return `${sendId}:${createHash("sha256").update(identity).digest("hex")}`;
}

function storedIdentityOf(
  send: Pick<MailingSend, "_id" | "createdAt">,
  event: IncomingEventIdentity,
): Partial<Pick<MailingSendEvent, "_id">> & Pick<MailingSendEvent, "at"> {
  if (!event.at && !eventIdOf(event.details)) return { at: new Date() };
  const at = event.at ?? new Date(send.createdAt.getTime() + RANK[event.type]);
  const deliveryId = eventDeliveryId(send._id, event, at);
  return { _id: createHash("sha256").update(deliveryId).digest("hex"), at };
}

/**
 * Whether the send's history holds the event already. A dated event is looked
 * up under its own id and date, so the cost of an open does not grow with the
 * opens before it; an id without a date can name a row stored under any.
 */
async function isRepeatedEvent(
  tenantId: string,
  send: MailingSend,
  event: EmailEvent,
): Promise<boolean> {
  const { _id } = storedIdentityOf(send, event);
  if (!_id) return false;
  const events = new SendEventModel(tenantId);
  const stored = event.at
    ? await events.listStoredAs(send._id, _id, event.at)
    : await events.getBySend(send._id);
  return stored.some(
    (candidate) => candidate._id === _id || isSameEvent(candidate, event),
  );
}

function recentEventsOf(send: MailingSend): string[] {
  if (!send.json_recent_events) return [];
  return parseStored(
    send.json_recent_events,
    storedEventIdsSchema,
    "a send's recent events",
  );
}

interface AcceptedActivity {
  send: MailingSend;
  isAlreadyCounted: boolean;
}

/** Counts the event on its send, read again when another write came first. */
async function acceptEmailActivity(
  sends: SendModel,
  found: MailingSend,
  event: EmailEvent,
): Promise<AcceptedActivity | undefined> {
  let send: MailingSend | undefined = found;
  for (let attempt = 0; attempt < MAX_ACTIVITY_ATTEMPTS; attempt++) {
    if (!send || !takesEvents(send)) return undefined;
    const { _id: eventId } = storedIdentityOf(send, event);
    const recent = recentEventsOf(send);
    if (eventId && recent.includes(eventId))
      return { send, isAlreadyCounted: true };
    const accepted = await sends.recordActivity(send, {
      ...activityOf(send, event),
      json_recent_events:
        eventId &&
        JSON.stringify([...recent, eventId].slice(-RECENT_EVENTS_KEPT)),
    });
    if (accepted) return { send, isAlreadyCounted: false };
    send = await sends.getByProviderMessageId(event.messageId);
  }
  throw new Error("Mailing activity conflicted repeatedly; retry the webhook");
}

/**
 * Takes `email` out of the entry an event just wrote when the send's
 * recipient was erased since the event read it. An erasure that comes later
 * finds the entry itself: it reads the list after the sends.
 */
async function forgetIfErased(
  tenantId: string,
  sendId: string,
  email: string,
): Promise<void> {
  const send = await GetModel(SendModel, tenantId).get(sendId);
  if (!send || !isPseudonym(send.recipientEmail)) return;
  await GetModel(SuppressionModel, tenantId).forgetAddress({
    email,
    replacement: send.recipientEmail,
  });
}

/**
 * Puts the send's address on the suppression list when the event says
 * nothing more must reach it. The event is recorded whatever happens here.
 */
async function suppressAfterEvent(
  tenantId: string,
  send: MailingSend,
  event: EmailEvent,
): Promise<void> {
  const reason = suppressionReasonOf({
    type: event.type,
    isTest: send.isTest,
    isSoftBounce: event.type === "bounced" && isSoftBounce(event),
  });
  if (!reason) return;
  const origin = causeOf(send);
  const email = recipientAddress(send.recipientEmail);
  try {
    await suppressAddress(
      tenantId,
      {
        email,
        reason,
        sendId: send._id,
        detail: textOf(event.details, "reason") || undefined,
      },
      origin ? { origin } : undefined,
    );
    await forgetIfErased(tenantId, send._id, email);
  } catch (error) {
    Logging.Error("[dms-mailing] Could not suppress an address:", error);
  }
}

/**
 * Counts the events of one message one after the other: each rewrites the
 * send, so events that arrive together would make each other start again.
 */
const inMessageQueue = keyedQueue();

/** `undefined` when no send has the event's message id, `null` when it counts for nothing. */
async function countEvent(
  tenantId: string,
  event: EmailEvent,
): Promise<AcceptedActivity | null | undefined> {
  const sends = GetModel(SendModel, tenantId);
  const found = await sends.getByProviderMessageId(event.messageId);
  if (!found) return undefined;
  if (await isRepeatedEvent(tenantId, found, event)) return null;
  return (await acceptEmailActivity(sends, found, event)) ?? null;
}

/**
 * Records a provider event against its send.
 * @returns Whether this delivery is the one that counted and announced it,
 * `undefined` when no send has its message id
 * @throws What the event store refused the event with, once it is announced
 */
export async function recordMatchedEvent(
  tenantId: string,
  event: EmailEvent,
): Promise<boolean | undefined> {
  const activity = await inMessageQueue(
    JSON.stringify([tenantId, event.messageId]),
    () => countEvent(tenantId, event),
  );
  if (!activity) return activity === null ? false : undefined;
  const { send, isAlreadyCounted } = activity;
  const at = event.at ?? new Date();
  const details = JSON.stringify(event.details ?? {});
  const [stored] = await Promise.allSettled([
    new SendEventModel(tenantId).insertForActiveSend({
      ...storedIdentityOf(send, event),
      sendId: send._id,
      type: event.type,
      json_details: details,
    }),
  ]);
  if (stored.status === "fulfilled" && !stored.value) return false;
  await suppressAfterEvent(tenantId, send, event);
  if (!isAlreadyCounted)
    await publishEmailEvent(
      {
        tenantId,
        sendId: send._id,
        templateSlug: send.templateSlug,
        type: event.type,
        recipientEmail: send.recipientEmail,
        isTest: send.isTest,
        deliveryId: eventDeliveryId(send._id, event, at),
        at: at.toISOString(),
        source: send.source || undefined,
      },
      send,
    );
  if (quotesAddress(details, recipientAddress(send.recipientEmail)))
    await removeSendsIfWorkspaceDeleted(tenantId, [send._id]);
  if (stored.status === "rejected") throw stored.reason;
  return !isAlreadyCounted;
}

/**
 * Records a provider event against its send.
 * @returns Whether this delivery is the one that counted and announced it
 * @throws What the event store refused the event with, once it is announced
 */
export async function recordEmailEvent(
  tenantId: string,
  event: EmailEvent,
): Promise<boolean> {
  return (await recordMatchedEvent(tenantId, event)) ?? false;
}

/**
 * Whether a webhook request carries the tenant's secret.
 *
 * Fails closed on a blank or missing stored secret: the event endpoint is the
 * module's only unauthenticated route, so "no secret configured" must refuse
 * everything rather than accept an empty header. The comparison itself is constant-time;
 * only the length is observable.
 */
export function webhookSecretMatches(
  provided: string | undefined,
  stored: string | undefined,
): boolean {
  if (!stored || !provided) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(stored);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
