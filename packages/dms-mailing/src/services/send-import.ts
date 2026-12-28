import { createHash } from "node:crypto";
import type {
  EmailEvent,
  ImportSendsResult,
  SendImport,
  SendEventType,
} from "@antelopejs/interface-dms-mailing";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type NewSend,
  type NewSendEvent,
  SendEventModel,
  SendModel,
  type TemplateForImport,
  TemplateModel,
} from "../db";
import { chunksOf } from "../chunks";
import { stageOf } from "../types";
import {
  type ParsedImportedSend,
  sendImportSchema,
} from "../validation/declarations.schema";
import { DeclarationError, parseDeclared } from "./declaration-error";
import { removeSendsIfWorkspaceDeleted } from "./deleted-workspace";
import {
  applyEvent,
  errorAfter,
  isSameEvent,
  isSoftBounce,
  type SendCounters,
} from "./events";
import { getSettings } from "./settings";
import { refreshTemplateAttention } from "./template-attention";
import { isText } from "../validation/guards";

/** Labels an imported send in the log when its caller gives no source. */
const IMPORT_SOURCE = "import";

const ID_LENGTH = 32;
const SENDS_PER_BATCH = 500;
const SLUGS_PER_READ = 500;
/** What an imported send without any event is taken to have reached. */
const DEFAULT_EVENT: SendEventType = "sent";
const START: SendCounters = { status: "queued", opens: 0, clicks: 0 };

type ImportedEvent = ParsedImportedSend["events"][number];

/** A send's id from its import key: the same on every run of the import. */
function importedSendIdOf(tenantId: string, importId: string): string {
  return createHash("sha256")
    .update(`${tenantId}\nimport\n${importId}`)
    .digest("hex")
    .slice(0, ID_LENGTH);
}

const addressOf = (to: ParsedImportedSend["to"]) =>
  isText(to) ? { email: to } : to;

/** Chronological events, with the webhook's retry deduplication rules. */
function timelineOf(send: ParsedImportedSend): ImportedEvent[] {
  if (!send.events.length) return [{ type: DEFAULT_EVENT, at: send.sentAt }];
  const timeline: ImportedEvent[] = [];
  for (const entry of [...send.events].sort(
    (left, right) => +left.at - +right.at,
  )) {
    const repeated = timeline.some((stored) =>
      isSameEvent(
        {
          type: stored.type,
          at: stored.at,
          json_details: JSON.stringify(stored.details ?? {}),
        },
        entry,
      ),
    );
    if (!repeated) timeline.push(entry);
  }
  return timeline;
}

/** The send's columns once its events are applied, as a webhook would. */
interface FoldedActivity extends SendCounters {
  error?: string;
  isSoftBounce?: boolean;
  lastEventAt: Date;
}

function foldEvents(
  send: ParsedImportedSend,
  timeline: ImportedEvent[],
): FoldedActivity {
  return timeline.reduce<FoldedActivity>(
    (activity, entry) => {
      const event: EmailEvent = {
        provider: send.provider ?? IMPORT_SOURCE,
        messageId: send.providerMessageId ?? "",
        type: entry.type,
        at: entry.at,
        details: entry.details,
      };
      const counters = applyEvent(activity, event.type);
      return {
        ...counters,
        error:
          errorAfter(event, activity.status, counters.status) ?? activity.error,
        isSoftBounce:
          event.type === "bounced"
            ? isSoftBounce(event)
            : activity.isSoftBounce,
        lastEventAt: entry.at,
      };
    },
    { ...START, lastEventAt: send.sentAt },
  );
}

function sendRow(
  id: string,
  send: ParsedImportedSend,
  template: TemplateForImport,
  locale: string,
  activity: FoldedActivity,
): NewSend {
  const recipient = addressOf(send.to);
  return {
    _id: id,
    createdAt: send.sentAt,
    templateId: template._id,
    templateSlug: template.slug,
    locale,
    requestedLocale: send.locale ?? "",
    templateVersion: template.publishedVersion,
    recipientEmail: recipient.email,
    recipientName: recipient.name,
    status: activity.status,
    stage: stageOf(activity.status),
    provider: send.provider,
    providerMessageId: send.providerMessageId,
    latencyMs: null,
    error: activity.error || undefined,
    source: send.source ?? IMPORT_SOURCE,
    json_variables: JSON.stringify(send.variables),
    opens: activity.opens,
    clicks: activity.clicks,
    lastEventAt: activity.lastEventAt,
    isTest: send.isTest,
    isSoftBounce: activity.isSoftBounce,
  };
}

/** The refusal of an import that names a template the workspace lacks. */
const missingTemplate = (slug: string): DeclarationError =>
  new DeclarationError(
    "template_not_found",
    `Imported sends name template "${slug}", which the workspace does not have`,
  );

/** The templates the sends name, by slug; refused before anything is written. */
async function templatesOf(
  tenantId: string,
  sends: ParsedImportedSend[],
): Promise<Map<string, TemplateForImport>> {
  const model = GetModel(TemplateModel, tenantId);
  const slugs = [...new Set(sends.map((send) => send.templateSlug))];
  const templates = new Map<string, TemplateForImport>();
  for (const named of chunksOf(slugs, SLUGS_PER_READ)) {
    for (const template of await model.listForImport(named))
      templates.set(template.slug, template);
    const missing = named.find((slug) => !templates.has(slug));
    if (missing) throw missingTemplate(missing);
  }
  return templates;
}

interface ImportEntry {
  row: NewSend;
  events: NewSendEvent[];
}

function importEntry(
  tenantId: string,
  send: ParsedImportedSend,
  template: TemplateForImport,
  fallbackLocale: string,
): ImportEntry {
  const id = importedSendIdOf(tenantId, send.importId);
  const timeline = timelineOf(send);
  const locale = send.locale ?? fallbackLocale;
  const row = sendRow(id, send, template, locale, foldEvents(send, timeline));
  const events = timeline.map((entry, index) => ({
    _id: `${id}-${index}`,
    sendId: id,
    type: entry.type,
    at: entry.at,
    json_details: JSON.stringify(entry.details ?? {}),
  }));
  return { row, events };
}

/**
 * Writes past sends into the send log with their own dates and events: the
 * Overview, the template stats and the log then count them like any other.
 * An import, not a send: nothing is delivered, and no suppression, realtime
 * update, automation or notification follows. A send whose `importId` was
 * already imported is skipped untouched. The log retention applies to them
 * like to any send: one older than the workspace's retention goes at its next
 * nightly run.
 *
 * A run stopped half-way leaves sends without their history, which the next
 * run completes.
 */
export async function importSends(
  input: SendImport,
): Promise<ImportSendsResult> {
  const { tenantId, sends } = parseDeclared(
    sendImportSchema,
    input,
    "invalid_import",
    "send import",
  );
  const templates = await templatesOf(tenantId, sends);
  const { fallbackLocale } = await getSettings(tenantId);
  const model = GetModel(SendModel, tenantId);
  const result: ImportSendsResult = { imported: 0, skipped: 0, sendIds: [] };
  for (const batch of chunksOf(sends, SENDS_PER_BATCH)) {
    const entries = batch.map((send) => {
      const template = templates.get(send.templateSlug);
      if (!template) throw missingTemplate(send.templateSlug);
      return importEntry(tenantId, send, template, fallbackLocale);
    });
    const ids = entries.map(({ row }) => row._id);
    const taken = new Set(await model.listExistingIds(ids));
    const fresh = entries.flatMap(({ row }) => {
      if (taken.has(row._id)) return [];
      taken.add(row._id);
      return [row];
    });
    const { length: imported } = await model.insertSends(fresh);
    result.sendIds.push(...ids);
    result.imported += imported;
    result.skipped += batch.length - imported;
    await new SendEventModel(tenantId).insertForActiveSends(
      entries.flatMap(({ events }) => events),
    );
    await removeSendsIfWorkspaceDeleted(tenantId, ids);
  }
  if (result.imported) await refreshTemplateAttention(tenantId);
  return result;
}
