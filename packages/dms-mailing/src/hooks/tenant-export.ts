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

export async function* jsonArrayChunks<T extends ExportedRow>(
  load: ExportPageLoader<T>,
  signal: AbortSignal,
  pageSize: number = TENANT_EXPORT_PAGE_SIZE,
): AsyncGenerator<string> {
  yield "[";
  let after = "";
  let separator = "";
  for (;;) {
    signal.throwIfAborted();
    const page = await load(after, pageSize);
    for (const row of page) {
      yield `${separator}${JSON.stringify(row)}`;
      separator = ",";
    }
    if (page.length < pageSize) break;
    after = page[page.length - 1]._id;
  }
  yield "]";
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

/** A template as exported: its name in every language. */
const templateCodec: RowCodec<MailingTemplate> = {
  fromDatabase: (stored) => {
    const row = TemplateModel.fromDatabase(stored);
    row?.localize("*", ["name"]);
    return row;
  },
};

function tableCollection<T extends ExportedRow>(
  entry: string,
  table: Stream<T>,
  codec: RowCodec<T>,
): ExportedCollection {
  return {
    entry,
    load: async (after, size) => {
      const rows = await table
        .cast<ExportedRow>()
        .filter((row) => row.key("_id").gt(after))
        .orderBy("_id", "asc")
        .slice(0, size)
        .cast<T>()
        .run();
      return rows
        .map((row) => codec.fromDatabase(row))
        .filter((row): row is T => row !== undefined);
    },
  };
}

export function exportedCollections(tenantId: string): ExportedCollection[] {
  const events = new SendEventModel(tenantId);
  return [
    tableCollection(
      "templates.json",
      GetModel(TemplateModel, tenantId).table,
      templateCodec,
    ),
    tableCollection(
      "template-versions.json",
      GetModel(TemplateVersionModel, tenantId).table,
      TemplateVersionModel,
    ),
    tableCollection(
      "suppressions.json",
      GetModel(SuppressionModel, tenantId).table,
      SuppressionModel,
    ),
    tableCollection(
      "sends.json",
      GetModel(SendModel, tenantId).table,
      SendModel,
    ),
    {
      entry: "send-events.json",
      load: async (after, limit) =>
        (
          await events.stream.read({
            filter: [{ field: "_id", op: "gt", value: after }],
            sort: { field: "_id", direction: "asc" },
            limit,
          })
        ).events,
    },
    tableCollection(
      "retention-runs.json",
      GetModel(RetentionRunModel, tenantId).table,
      RetentionRunModel,
    ),
    tableCollection(
      "webhook-status.json",
      GetModel(WebhookStatusModel, tenantId).table,
      WebhookStatusModel,
    ),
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
  await archive.addJson("settings.json", await exportedSettings(tenantId));
};

export function registerTenantExport(): void {
  RegisterTenantDataExportContributor(MODULE_ID, contributeTenantExport);
}

export function unregisterTenantExport(): void {
  UnregisterHook(Hook.TENANT_DATA_EXPORT, contributeTenantExport);
}
