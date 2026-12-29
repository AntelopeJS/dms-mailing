import type {
  BlockType,
  VariableDefinition,
  VariableType,
} from "@antelopejs/interface-dms-mailing";
import type { ProcedureOrigin } from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import type { MailingTemplateVersion } from "../db/tables";
import type { TemplateChange, TemplateChangeKind } from "../engine/changes";
import type { TemplateCategory } from "../types";
import { oneOf, type StoredSchema } from "./stored-content.schema";

export {
  CONTENT_FORMAT_VERSION,
  LEGACY_LOGO_BLOCK_ID,
  serializeContent,
  storedContentSchema,
  upgradeStoredContent,
} from "./stored-content.schema";

/**
 * `text`, a stored JSON column, parsed and read with `schema`: a
 * `SyntaxError` when it is not JSON, a `TypeError` naming `what` when it does
 * not hold one, as `parseJsonObject` refuses.
 */
export function parseStored<T>(
  text: string,
  schema: StoredSchema<T>,
  what: string,
): T {
  const value: unknown = JSON.parse(text);
  const read = schema.safeParse(value);
  if (!read.success) throw new TypeError(`expected ${what}`);
  return read.data;
}

const variableTypes = {
  string: true,
  text: true,
  number: true,
  money: true,
  date: true,
  url: true,
  boolean: true,
  array: true,
} satisfies Record<VariableType, true>;

const blockTypes = {
  logo: true,
  hero: true,
  heading: true,
  paragraph: true,
  code: true,
  list: true,
  total: true,
  button: true,
  if: true,
  divider: true,
  footer: true,
} satisfies Record<BlockType, true>;

const changeKinds = {
  locale_added: true,
  locale_removed: true,
  subject: true,
  preheader: true,
  block_added: true,
  block_removed: true,
  block_changed: true,
  blocks_reordered: true,
  variable_added: true,
  variable_removed: true,
  variable_changed: true,
} satisfies Record<TemplateChangeKind, true>;

/** Stored declarations: `json_variables`, `json_variables_draft`, a version's. */
export const storedVariablesSchema: StoredSchema<VariableDefinition[]> =
  z.array(
    z
      .object({
        path: z.string(),
        type: oneOf(variableTypes),
        required: z.boolean(),
      })
      .passthrough(),
  );

/** A send's `json_cc` or `json_reply_to`: addresses the e-mail carried. */
export const storedAddressesSchema: StoredSchema<string[]> = z.array(
  z.string(),
);

/** A send's `json_date_paths`: where its variables held a `Date`. */
export const storedDatePathsSchema: StoredSchema<string[][]> = z.array(
  z.array(z.string()),
);

/** A send's `json_recent_events`: the ids of the last events it took. */
export const storedEventIdsSchema: StoredSchema<string[]> = z.array(z.string());

/** A version's `json_changes`, as {@link TemplateChange} lists them. */
export const storedChangesSchema: StoredSchema<TemplateChange[]> = z.array(
  z
    .object({
      locale: z.string(),
      kind: oneOf(changeKinds),
      blockId: z.string().optional(),
      blockType: oneOf(blockTypes).optional(),
      variable: z.string().optional(),
    })
    .passthrough(),
);

/**
 * A template's `json_published_version`: the version row it inserts, whose
 * `publishedAt` JSON wrote as a string.
 */
export const storedVersionRowSchema: StoredSchema<MailingTemplateVersion> = z
  .object({
    _id: z.string(),
    templateId: z.string(),
    version: z.number(),
    json_content: z.string(),
    json_variables: z.string(),
    locales: z.string(),
    publishedAt: z.string().transform((at) => new Date(at)),
    publishedBy: z.string(),
    json_changes: z.string(),
  })
  .passthrough();

/**
 * A send's `json_origin`: the procedure run whose step made the send. A row
 * written before `procedureName` existed lacks it and reads back with the
 * procedure's id as its name.
 */
export const storedOriginSchema: StoredSchema<ProcedureOrigin> = z
  .object({
    procedureId: z.string(),
    procedureName: z.string().optional(),
    runId: z.string(),
    chain: z.array(z.string()),
  })
  .transform(({ procedureId, procedureName, runId, chain }) => ({
    procedureId,
    procedureName: procedureName ?? procedureId,
    runId,
    chain,
  }));

/** The settings' `json_categories`, each label one text per language. */
export const storedCategoriesSchema: StoredSchema<TemplateCategory[]> = z.array(
  z
    .object({
      id: z.string(),
      label: z.record(z.string(), z.string()),
      icon: z.string(),
    })
    .passthrough(),
);
