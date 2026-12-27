import { randomBytes } from "node:crypto";
import { HTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { HTTP_CONFLICT } from "../constants";
import { type MailingSettings, SettingsModel } from "../db";
import {
  MODULE_DEFAULT_SETTINGS,
  type MailingSettingsValues,
  type TemplateCategory,
  WEBHOOK_SECRET_SOURCES,
  type WebhookSecretSource,
} from "../types";
import type { JsonObject } from "@antelopejs/interface-dms-mailing";
import type { SettingsPatch } from "../validation/settings.schema";
import {
  parseStored,
  storedCategoriesSchema,
} from "../validation/stored.schema";
import { categoriesRevision } from "./categories";

/** The answer to a list made from another one than the stored, for its field. */
const CATEGORIES_CONFLICT = {
  field: "categories",
  message: "$dms_mailing.errors.categories_conflict",
};

export const WEBHOOK_SECRET_BYTES = 24;

const GENERATED_SECRET: WebhookSecretSource = "generated";
const OPERATOR_SECRET: WebhookSecretSource = "operator";

function defaults(): MailingSettingsValues {
  return {
    ...MODULE_DEFAULT_SETTINGS,
    senderName: "",
    senderEmail: "",
    replyTo: "",
    webhookSecret: randomBytes(WEBHOOK_SECRET_BYTES).toString("hex"),
    webhookSecretSource: GENERATED_SECRET,
  };
}

/**
 * The stored source, or `operator` for a row written before the source was
 * kept: a secret of unknown origin is the workspace's until proven otherwise.
 */
function storedSecretSource(stored: string | undefined): WebhookSecretSource {
  return (
    WEBHOOK_SECRET_SOURCES.find((source) => source === stored) ??
    OPERATOR_SECRET
  );
}

function toValues(row: MailingSettings): MailingSettingsValues {
  return {
    fallbackLocale: row.fallbackLocale,
    logRetentionDays: row.logRetentionDays,
    blockOnMissingVariables: row.blockOnMissingVariables,
    senderName: row.senderName,
    senderEmail: row.senderEmail,
    replyTo: row.replyTo,
    webhookSecret: row.webhookSecret,
    webhookSecretSource: storedSecretSource(row.webhookSecretSource),
    categories: parseStored(
      row.json_categories,
      storedCategoriesSchema,
      "template categories",
    ),
  };
}

function toRow(
  values: Partial<MailingSettingsValues>,
): Partial<MailingSettings> {
  const { categories, ...rest } = values;
  return {
    ...rest,
    ...(categories && { json_categories: JSON.stringify(categories) }),
  };
}

/** What a save writes: the secret has its own writer, {@link saveWebhookSecret}. */
function withoutSecret(
  row: Partial<MailingSettings>,
): Partial<MailingSettings> {
  const {
    webhookSecret: _secret,
    webhookSecretSource: _source,
    ...others
  } = row;
  return others;
}

/** The tenant's stored settings, without creating them when there are none. */
export async function findSettings(
  tenantId: string,
): Promise<MailingSettingsValues | undefined> {
  const existing = await GetModel(SettingsModel, tenantId).get(tenantId);
  return existing ? toValues(existing) : undefined;
}

/**
 * The tenant's settings, or the defaults when it has none, without storing
 * anything: what a read that must not write (a test run, a preview) uses.
 */
export async function readSettings(
  tenantId: string,
): Promise<MailingSettingsValues> {
  return (await findSettings(tenantId)) ?? defaults();
}

/**
 * Creates the tenant's row under its tenant id, so two concurrent first
 * readers cannot both insert one: the loser's insert is refused on the key.
 * A new workspace stores its authors by id: none is left to adopt.
 * Resolves false when another writer created the row first.
 */
async function insertKeyedSettings(
  tenantId: string,
  values: MailingSettingsValues,
): Promise<boolean> {
  const model = GetModel(SettingsModel, tenantId);
  try {
    await model.insert({
      ...toRow(values),
      _id: tenantId,
      areAuthorsAdopted: true,
    });
    return true;
  } catch (error) {
    if (await model.get(tenantId)) return false;
    throw error;
  }
}

export async function getSettings(
  tenantId: string,
): Promise<MailingSettingsValues> {
  const existing = await findSettings(tenantId);
  if (existing) return existing;
  const created = defaults();
  if (await insertKeyedSettings(tenantId, created)) return created;
  const winner = await findSettings(tenantId);
  if (!winner)
    throw new Error(
      `The settings of tenant "${tenantId}" disappeared before they were read`,
    );
  return winner;
}

/** Reads a tenant's settings: {@link getSettings}, or a read that stores nothing. */
export type SettingsReader = typeof getSettings;

/**
 * Writes the settings `changes` names and leaves the others as stored, so two
 * writers of different settings both keep theirs. The webhook secret of a
 * stored row stays too: it may have been rotated since the caller read it. Use
 * {@link saveWebhookSecret} to change it.
 * @returns The settings as stored
 */
export async function saveSettings(
  tenantId: string,
  changes: Partial<MailingSettingsValues>,
): Promise<MailingSettingsValues> {
  const model = GetModel(SettingsModel, tenantId);
  const isStored = Boolean(await model.get(tenantId));
  if (
    isStored ||
    !(await insertKeyedSettings(tenantId, { ...defaults(), ...changes }))
  ) {
    const others = withoutSecret(toRow(changes));
    if (Object.keys(others).length) await model.update(tenantId, others);
  }
  return getSettings(tenantId);
}

/**
 * {@link saveSettings} for changes made from the category list `revision`
 * names: a 409, and nothing written, when the stored list is another one by
 * now.
 */
export async function saveSettingsFrom(
  tenantId: string,
  revision: string,
  changes: Partial<MailingSettingsValues>,
): Promise<void> {
  const model = GetModel(SettingsModel, tenantId);
  const row = await model.get(tenantId);
  const isWritten =
    row &&
    categoriesRevision(toValues(row).categories) === revision &&
    (await model.updateIf(
      tenantId,
      "json_categories",
      row.json_categories,
      withoutSecret(toRow(changes)),
    ));
  if (!isWritten) throw new HTTPResult(HTTP_CONFLICT, CATEGORIES_CONFLICT);
}

/**
 * Writes the webhook secret and its source alone, so a concurrent writer of
 * the other settings keeps its fields. The tenant's row must exist: read it
 * with `getSettings` first.
 */
export async function saveWebhookSecret(
  tenantId: string,
  webhookSecret: string,
  webhookSecretSource: WebhookSecretSource,
): Promise<void> {
  await GetModel(SettingsModel, tenantId).update(tenantId, {
    webhookSecret,
    webhookSecretSource,
  });
}

export function findCategory(
  categories: TemplateCategory[],
  id: string,
): TemplateCategory | undefined {
  return categories.find((category) => category.id === id);
}

/** What a send does when a variable it needs is missing. */
export type MissingVariablesPolicy = "refuse" | "send";

const REFUSE_POLICY: MissingVariablesPolicy = "refuse";
const SEND_POLICY: MissingVariablesPolicy = "send";

export function missingVariablesPolicy(
  values: Pick<MailingSettingsValues, "blockOnMissingVariables">,
): MissingVariablesPolicy {
  return values.blockOnMissingVariables ? REFUSE_POLICY : SEND_POLICY;
}

/** The form-only field folded back into `blockOnMissingVariables`. */
const CLEARED_VALUE = "";
/** The patch with each cleared field (`null`) as the empty value it stores. */
export function clearedToEmpty(patch: JsonObject): JsonObject {
  return Object.fromEntries(
    Object.entries(patch).map(([key, value]) => [key, value ?? CLEARED_VALUE]),
  );
}

/**
 * The settings `patch` (the fields a form changed, cleared ones already stored
 * as empty) writes, the missing-variables choice folded back into its boolean.
 */
export function settingsChanges(
  patch: SettingsPatch,
): Partial<MailingSettingsValues> {
  const { missingVariables: policy, categories: _entries, ...written } = patch;
  const isChoice = policy === REFUSE_POLICY || policy === SEND_POLICY;
  const guard =
    isChoice && !("blockOnMissingVariables" in patch)
      ? { blockOnMissingVariables: policy === REFUSE_POLICY }
      : {};
  return { ...written, ...guard };
}

/**
 * The settings once `patch` is laid over the stored ones. A secret the patch
 * changes becomes the workspace owner's.
 */
export function mergeSettingsPatch(
  current: MailingSettingsValues,
  patch: SettingsPatch,
): MailingSettingsValues {
  const merged = { ...current, ...settingsChanges(patch) };
  return merged.webhookSecret === current.webhookSecret
    ? merged
    : { ...merged, webhookSecretSource: OPERATOR_SECRET };
}
