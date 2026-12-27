import { Readable } from "node:stream";
import type { Stream } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  Hook,
  type HookHandler,
  RegisterTenantDataExportContributor,
  type TenantExportArchive,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { MODULE_ID } from "../constants";
import {
  type MailingTemplate,
  RetentionRunModel,
  SendEventModel,
  SendModel,
  SuppressionModel,
  TemplateModel,
  TemplateVersionModel,
  WebhookStatusModel,
} from "../db";
import { findSettings } from "../services/settings";
import type { MailingSettingsValues } from "../types";

type ExportedSettings = Omit<
  MailingSettingsValues,
  "webhookSecret" | "webhookSecretSource"
> & { _id: string };

interface ExportedRow {
  _id: string;
}

/**
 * Reads the `size` rows whose id follows `after`, in the order of their ids.
 * A page read by its offset would skip a row for each one deleted since.
 */
export type ExportPageLoader<T extends ExportedRow> = (
  after: string,
  size: number,
) => Promise<T[]>;

interface RowCodec<T> {
  fromDatabase(row: T): T | undefined;
}

export interface ExportedCollection {
  entry: string;
  load: ExportPageLoader<ExportedRow>;
}

/** How many rows one archive entry reads at a time while it streams. */
const TENANT_EXPORT_PAGE_SIZE = 200;

const TEMPLATES_ENTRY = "templates.json";
const TEMPLATE_VERSIONS_ENTRY = "template-versions.json";
const SETTINGS_ENTRY = "settings.json";
const SUPPRESSIONS_ENTRY = "suppressions.json";
const SENDS_ENTRY = "sends.json";
const SEND_EVENTS_ENTRY = "send-events.json";
const RETENTION_RUNS_ENTRY = "retention-runs.json";
const WEBHOOK_STATUS_ENTRY = "webhook-status.json";

const ARRAY_OPEN = "[";
const ARRAY_CLOSE = "]";
const ROW_SEPARATOR = ",";
const NO_SEPARATOR = "";
const BEFORE_FIRST_ID = "";

export async function* jsonArrayChunks<T extends ExportedRow>(
  load: ExportPageLoader<T>,
  signal: AbortSignal,
  pageSize: number = TENANT_EXPORT_PAGE_SIZE,
): AsyncGenerator<string> {
  yield ARRAY_OPEN;
  let after = BEFORE_FIRST_ID;
  let separator = NO_SEPARATOR;
  for (;;) {
    signal.throwIfAborted();
    const page = await load(after, pageSize);
    for (const row of page) {
      yield `${separator}${JSON.stringify(row)}`;
      separator = ROW_SEPARATOR;
    }
    if (page.length < pageSize) break;
    after = page[page.length - 1]._id;
  }
  yield ARRAY_CLOSE;
}

async function exportedSettings(
  tenantId: string,
): Promise<ExportedSettings | null> {
  const settings = await findSettings(tenantId);
  if (!settings) return null;
  return {
    _id: tenantId,
    fallbackLocale: settings.fallbackLocale,
    logRetentionDays: settings.logRetentionDays,
    blockOnMissingVariables: settings.blockOnMissingVariables,
    senderName: settings.senderName,
    senderEmail: settings.senderEmail,
    replyTo: settings.replyTo,
    categories: settings.categories,
  };
}

async function loadPage<T extends ExportedRow>(
  following: Stream<T>,
  codec: RowCodec<T>,
  size: number,
): Promise<T[]> {
  const rows = await following.orderBy("_id", "asc").slice(0, size).run();
  return rows
    .map((row) => codec.fromDatabase(row))
    .filter((row): row is T => row !== undefined);
}

/** A template as exported: its name in every language. */
const templateCodec: RowCodec<MailingTemplate> = {
  fromDatabase: (stored) => {
    const row = TemplateModel.fromDatabase(stored);
    row?.localize("*", ["name"]);
    return row;
  },
};

export function exportedCollections(tenantId: string): ExportedCollection[] {
  const templates = GetModel(TemplateModel, tenantId);
  const versions = GetModel(TemplateVersionModel, tenantId);
  const suppressions = GetModel(SuppressionModel, tenantId);
  const sends = GetModel(SendModel, tenantId);
  const events = new SendEventModel(tenantId);
  const retentionRuns = GetModel(RetentionRunModel, tenantId);
  const webhookStatus = GetModel(WebhookStatusModel, tenantId);
  return [
    {
      entry: TEMPLATES_ENTRY,
      load: (after, size) =>
        loadPage(
          templates.table.filter((row) => row.key("_id").gt(after)),
          templateCodec,
          size,
        ),
    },
    {
      entry: TEMPLATE_VERSIONS_ENTRY,
      load: (after, size) =>
        loadPage(
          versions.table.filter((row) => row.key("_id").gt(after)),
          TemplateVersionModel,
          size,
        ),
    },
    {
      entry: SUPPRESSIONS_ENTRY,
      load: (after, size) =>
        loadPage(
          suppressions.table.filter((row) => row.key("_id").gt(after)),
          SuppressionModel,
          size,
        ),
    },
    {
      entry: SENDS_ENTRY,
      load: (after, size) =>
        loadPage(
          sends.table.filter((row) => row.key("_id").gt(after)),
          SendModel,
          size,
        ),
    },
    {
      entry: SEND_EVENTS_ENTRY,
      load: async (after, limit) =>
        (
          await events.stream.read({
            filter: [{ field: "_id", op: "gt", value: after }],
            sort: { field: "_id", direction: "asc" },
            limit,
          })
        ).events,
    },
    {
      entry: RETENTION_RUNS_ENTRY,
      load: (after, size) =>
        loadPage(
          retentionRuns.table.filter((row) => row.key("_id").gt(after)),
          RetentionRunModel,
          size,
        ),
    },
    {
      entry: WEBHOOK_STATUS_ENTRY,
      load: (after, size) =>
        loadPage(
          webhookStatus.table.filter((row) => row.key("_id").gt(after)),
          WebhookStatusModel,
          size,
        ),
    },
  ];
}

export const contributeTenantExport: HookHandler<
  Hook.TENANT_DATA_EXPORT
> = async (tenantId, archive: TenantExportArchive, signal: AbortSignal) => {
  for (const collection of exportedCollections(tenantId)) {
    signal.throwIfAborted();
    await archive.addStream(
      collection.entry,
      Readable.from(jsonArrayChunks(collection.load, signal), {
        objectMode: false,
      }),
    );
  }
  signal.throwIfAborted();
  await archive.addJson(SETTINGS_ENTRY, await exportedSettings(tenantId));
};

export function registerTenantExport(): void {
  RegisterTenantDataExportContributor(MODULE_ID, contributeTenantExport);
}

export function unregisterTenantExport(): void {
  UnregisterHook(Hook.TENANT_DATA_EXPORT, contributeTenantExport);
}
