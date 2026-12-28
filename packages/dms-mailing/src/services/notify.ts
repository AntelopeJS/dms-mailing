import type { SendEventType } from "@antelopejs/interface-dms-mailing";
import { Logging } from "@antelopejs/interface-core/logging";
import type { Stream } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import {
  GeneralSubject,
  Notification,
} from "@antelopejs/interface-dms/notifications";
import type { NotificationData } from "@antelopejs/interface-dms/notifications/types";
import { type MailingSend, SendModel } from "../db";
import { PROBLEM_STATUSES } from "../types";

/** The problem event that may tip a template over the alert threshold. */
export interface ProblemNotificationInput {
  sendId: string;
  templateSlug: string;
  type: SendEventType;
  isTest: boolean;
}

/** A template's real sends of the last hour, and how many had a problem. */
export interface ProblemWindow {
  sends: number;
  problems: number;
}

export interface ProblemNotificationData extends NotificationData {
  linkTo: string;
  params: Record<string, string | number>;
}

/** Below this many problems in the hour a template is not worth a ping. */
const ALERT_MIN_PROBLEMS = 3;
/** Share of the hour's sends, in percent, that must have had a problem. */
const ALERT_MIN_RATE = 5;
const ALERT_WINDOW_MS = 3_600_000;

const PERCENT = 100;
const SENDS_PAGE = "/modules/mailing/sends";
const PROBLEMS_VIEW: SendLogView = "problems";
const IDEMPOTENCY_KEY_SEPARATOR = ":";
/** The DMS keys notifications across every module: ours carry the module's name. */
const IDEMPOTENCY_KEY_PREFIX = "mailing:problems";
const PROBLEMS_ICON = "i-ph-warning";
const PROBLEMS_TITLE = "$dms_mailing.notifications.problems_title";
const PROBLEMS_DESCRIPTION = "$dms_mailing.notifications.problems_description";
/** Only a real send's problem counts: a test bouncing is the tester's business. */
export function shouldNotify(input: ProblemNotificationInput): boolean {
  return PROBLEM_STATUSES.includes(input.type) && !input.isTest;
}

/** The problem rate as the notification prints it, in whole percent. */
function problemRate(window: ProblemWindow): number {
  return window.sends
    ? Math.round((window.problems * PERCENT) / window.sends)
    : 0;
}

/** The most sends in which `problems` still make the alert's share. */
function mostSendsAlerting(problems: number): number {
  return Math.floor((problems * PERCENT) / ALERT_MIN_RATE);
}

/** Whether a template's last hour went wrong often enough to tell its owners. */
export function crossesThreshold(window: ProblemWindow): boolean {
  return (
    window.problems >= ALERT_MIN_PROBLEMS &&
    window.sends <= mostSendsAlerting(window.problems)
  );
}

/** The tabs of the send log a link may open. */
export const SEND_LOG_VIEWS = [
  "all",
  "problems",
  "in-progress",
  "delivered",
  "engaged",
  "unsubscribed",
  "suppressed",
] as const;

export type SendLogView = (typeof SEND_LOG_VIEWS)[number];

/** The send log on a tab, the drawer open on one send: a dashboard-relative path. */
export function sendLogLink(sendId: string, view: SendLogView = "all"): string {
  const query = new URLSearchParams({ view, record: sendId });
  return `${SENDS_PAGE}?${query.toString()}`;
}

/** The send log on the Problems tab, the drawer open on the send that tipped it. */
export function problemsLink(sendId: string): string {
  return sendLogLink(sendId, PROBLEMS_VIEW);
}

export function problemsNotification(
  input: ProblemNotificationInput,
  window: ProblemWindow,
): ProblemNotificationData {
  return {
    icon: PROBLEMS_ICON,
    title: PROBLEMS_TITLE,
    description: PROBLEMS_DESCRIPTION,
    subject: GeneralSubject,
    linkTo: problemsLink(input.sendId),
    params: {
      count: window.problems,
      slug: input.templateSlug,
      rate: problemRate(window),
    },
  };
}

/**
 * One notification per workspace, template and clock hour, however many
 * problems follow: the DMS keeps the first delivery a user gets under a key,
 * whatever the workspace, and ignores the later ones.
 */
export function problemsIdempotencyKey(
  tenantId: string,
  input: ProblemNotificationInput,
  at: Date,
): string {
  const hour = Math.floor(at.getTime() / ALERT_WINDOW_MS);
  return [IDEMPOTENCY_KEY_PREFIX, tenantId, input.templateSlug, hour].join(
    IDEMPOTENCY_KEY_SEPARATOR,
  );
}

async function tenantOwnerIds(tenantId: string): Promise<string[]> {
  const owners = await GetModel(TenantMemberModel, tenantId).listOwners();
  return owners.map((owner) => owner.userId);
}

/**
 * The template's last hour when it crosses the threshold, else `undefined`.
 * Its sends are counted to one past the most that alert, so a window that
 * crosses holds all of them.
 */
async function alertingHourOf(
  tenantId: string,
  templateSlug: string,
  now: Date,
): Promise<ProblemWindow | undefined> {
  const from = new Date(now.getTime() - ALERT_WINDOW_MS);
  const { table } = GetModel(SendModel, tenantId);
  const inHour = (rows: Stream<MailingSend>) =>
    rows
      .filter((row) => row.key("createdAt").ge(from))
      .filter((row) => row.key("isTest").ne(true));
  const problems = await inHour(table.getAll(PROBLEM_STATUSES, "status"))
    .filter((row) => row.key("templateSlug").eq(templateSlug))
    .count()
    .run();
  if (problems < ALERT_MIN_PROBLEMS) return undefined;
  const sends = await inHour(table.getAll(templateSlug, "templateSlug"))
    .slice(0, mostSendsAlerting(problems) + 1)
    .count()
    .run();
  const window = { sends, problems };
  return crossesThreshold(window) ? window : undefined;
}

async function sendProblemsNotification(
  tenantId: string,
  input: ProblemNotificationInput,
  now: Date,
): Promise<void> {
  const window = await alertingHourOf(tenantId, input.templateSlug, now);
  if (!window) return;
  const userIds = await tenantOwnerIds(tenantId);
  if (userIds.length === 0) return;
  const data = problemsNotification(input, window);
  const notification = Notification()
    .icon(data.icon)
    .title(data.title)
    .description(data.description)
    .subject(data.subject)
    .linkTo(data.linkTo)
    .params(data.params)
    .build();
  await notification.toUsersIdempotently(
    userIds,
    problemsIdempotencyKey(tenantId, input, now),
  );
}

/**
 * Tells the tenant's owners once a template's real sends keep failing: one
 * aggregated notification per template and hour, past a threshold, never one
 * per bounce.
 */
export async function notifyProblems(
  tenantId: string,
  input: ProblemNotificationInput,
  now: Date = new Date(),
): Promise<void> {
  if (!shouldNotify(input)) return;
  try {
    await sendProblemsNotification(tenantId, input, now);
  } catch (error) {
    Logging.Error(
      `[dms-mailing] Failed to notify the problems of "${input.templateSlug}": ${String(error)}`,
    );
  }
}
