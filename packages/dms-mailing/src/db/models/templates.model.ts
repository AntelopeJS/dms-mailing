import { randomUUID } from "node:crypto";
import {
  BasicDataModel,
  triggerEvent,
} from "@antelopejs/interface-database-decorators";
import type { LocalizedText } from "@antelopejs/interface-dms-mailing";
import { MAILING_TEMPLATES_TABLE_NAME, MailingTemplate } from "../tables";
import { isText } from "../../validation/guards";
import { parseJsonObject } from "../../validation/json";
import { literalPattern } from "./literal-pattern";

const AUTHOR_FIELDS = ["updatedBy", "draftUpdatedBy", "publishedBy"] as const;

/** How often a draft write reads the template again when another field moved. */
const DRAFT_WRITE_ATTEMPTS = 5;

const TEMPLATE_FOR_IMPORT_FIELDS = ["_id", "slug", "publishedVersion"] as const;

/** A template as the import of its past sends reads it. */
export type TemplateForImport = Pick<
  MailingTemplate,
  (typeof TEMPLATE_FOR_IMPORT_FIELDS)[number]
>;

/** The attention fields of a template, as the refresh writes them. */
export type TemplateAttentionFields = Pick<
  MailingTemplate,
  "attention" | "needsAttention"
>;

const isLocalizedText = (value: unknown): value is LocalizedText =>
  typeof value === "object" &&
  value !== null &&
  Object.values(value).every(isText);

/** Where a row keeps its modifier-held fields, the localized name among them. */
const MODIFIER_CONTAINER = "_internal";

/**
 * Template fields as code writes them: the name holds every language
 * (`{ en: "Welcome", fr: "Bienvenue" }`).
 */
export type TemplateFields = Omit<Partial<MailingTemplate>, "name"> & {
  name?: LocalizedText;
};

/** A template a conditional write can compare: its revision is stored. */
export type RevisedTemplate = MailingTemplate & { revision: string };

const isRevised = (
  template: MailingTemplate | undefined,
): template is RevisedTemplate => Boolean(template?.revision);

export class TemplateModel extends BasicDataModel(
  MailingTemplate,
  MAILING_TEMPLATES_TABLE_NAME,
) {
  /** The row of `fields`, its name written in every language it holds. */
  static fromFields(fields: TemplateFields): MailingTemplate {
    const row = TemplateModel.fromPlainData(fields);
    row.localize("*", ["name"]);
    return row;
  }

  /**
   * The names of `template`, one per language: unlocked with `"*"`, the
   * localized field holds the whole per-language record.
   */
  static namesOf(template: MailingTemplate): LocalizedText {
    const names: unknown = template.localize("*", ["name"]).name;
    return isLocalizedText(names) ? names : {};
  }

  /** The name of `template` in `locale`, else in the fallback language. */
  static nameIn(template: MailingTemplate, locale: string): string {
    return template.localize(locale, ["name"]).name ?? "";
  }

  /** Inserts a template whose name holds every language. */
  insertFields(fields: TemplateFields) {
    return this.insert(TemplateModel.fromFields(fields));
  }

  /**
   * The stored form of a patch. The row's modifier container (`_internal`,
   * where the localized name lives) comes out empty when the patch has no
   * name, and the database merges a row shallowly, so that empty container
   * would wipe the stored name: it is left out then.
   */
  private static storedPatch(row: MailingTemplate, fields: TemplateFields) {
    const stored = TemplateModel.toDatabase(row);
    if (fields.name === undefined) delete stored[MODIFIER_CONTAINER];
    return stored;
  }

  /**
   * Updates a template, a name given holding every language. Every write of
   * a template goes through here rather than `update`, which would store the
   * patch's empty modifier container over the name.
   */
  updateFields(id: string, fields: TemplateFields): Promise<number> {
    const row = TemplateModel.fromFields(fields);
    triggerEvent(row, "update");
    return this.table
      .get(id)
      .update(TemplateModel.storedPatch(row, fields))
      .run();
  }

  /**
   * Reads a template for a conditional write to inspect. A template no edit
   * touched has no revision, which PostgreSQL cannot compare: it gets one,
   * then is read again so that an edit made in between is inspected too.
   */
  async getRevised(id: string): Promise<RevisedTemplate | undefined> {
    const template = await this.get(id);
    if (!template || isRevised(template)) return template;
    await this.table.get(id).update({ revision: randomUUID() }).run();
    const revised = await this.get(id);
    return isRevised(revised) ? revised : undefined;
  }

  /**
   * Writes a patch only over the exact semantic revision that was inspected,
   * storing `nextRevision` as the new one.
   * @returns Whether the write applied: false when another write came first
   */
  async updateIfCurrent(
    template: RevisedTemplate,
    patch: TemplateFields,
    nextRevision: string = randomUUID(),
  ): Promise<boolean> {
    const stored = TemplateModel.storedPatch(
      TemplateModel.fromFields(patch),
      patch,
    );
    const outcome = await this.table
      .atomicMutation(template._id, {
        type: "update",
        revisionField: "revision",
        expectedRevision: template.revision,
        nextRevision,
        patch: { ...stored, updatedAt: new Date() },
      })
      .run();
    if (outcome === "unknown")
      throw new Error(
        "Mailing template write outcome is unknown; not retrying",
      );
    return outcome === "applied";
  }

  /**
   * Writes a patch over the draft `seen` holds, and no other. A write of
   * another field, the test data say, only makes it read the template again.
   * @returns Whether the write applied: false when another draft came first
   */
  async updateDraft(
    seen: MailingTemplate,
    patch: TemplateFields,
  ): Promise<boolean> {
    for (let attempt = 0; attempt < DRAFT_WRITE_ATTEMPTS; attempt++) {
      const template = await this.getRevised(seen._id);
      if (template?.draftRevision !== seen.draftRevision) return false;
      if (await this.updateIfCurrent(template, patch)) return true;
    }
    return false;
  }

  /** Publishes only over the exact semantic revision that was inspected. */
  publishIfCurrent(
    template: RevisedTemplate,
    patch: TemplateFields,
    nextRevision: string = randomUUID(),
  ): Promise<boolean> {
    return this.updateIfCurrent(template, patch, nextRevision);
  }

  /**
   * Replaces `author` with `replacement` where a template names them, whatever
   * the case: as its last editor, its draft's editor and its publisher, and as
   * the publisher its latest version row carries. The write goes straight to the table: it
   * edits no template, so `updatedAt` and the revision stay where they were.
   */
  async replaceAuthor(author: string, replacement: string): Promise<void> {
    const lowered = author.toLowerCase();
    for (const field of AUTHOR_FIELDS) {
      const stored = await this.table
        .filter((row) =>
          row.key(field).default("").downcase().match(literalPattern(author)),
        )
        .pluck(field)
        .run();
      for (const spelling of new Set(stored.map((row) => row[field] ?? "")))
        if (spelling.toLowerCase() === lowered)
          await this.table
            .filter((row) => row.key(field).default("").eq(spelling))
            .update({ [field]: replacement })
            .run();
    }
    const published = await this.table
      .filter((row) =>
        row
          .key("json_published_version")
          .default("")
          .downcase()
          .match(literalPattern(author)),
      )
      .pluck("_id", "json_published_version")
      .run();
    for (const { _id, json_published_version } of published) {
      if (!json_published_version) continue;
      const version = parseJsonObject(json_published_version);
      const { publishedBy } = version;
      if (!isText(publishedBy) || publishedBy.toLowerCase() !== lowered)
        continue;
      await this.table
        .get(_id)
        .update({
          json_published_version: JSON.stringify({
            ...version,
            publishedBy: replacement,
          }),
        })
        .run();
    }
  }

  /** The template holding `slug`: the unique index keeps it to one. */
  async getBySlug(slug: string): Promise<MailingTemplate | undefined> {
    const [template] = await this.getBy("slug", slug);
    return template;
  }

  /** The templates holding `slugs`, in no set order, without their content. */
  listForImport(slugs: string[]): Promise<TemplateForImport[]> {
    return this.table
      .getAll(slugs, "slug")
      .pluck(...TEMPLATE_FOR_IMPORT_FIELDS)
      .run();
  }

  /** The templates the attention refresh flagged with a reason. */
  listNeedingAttention(): Promise<MailingTemplate[]> {
    return this.getBy("needsAttention", true);
  }

  /**
   * Writes the attention fields straight to the table: they describe the
   * template, they are no edit of it, so `updatedAt` stays where it was.
   */
  async writeAttention(
    id: string,
    fields: TemplateAttentionFields,
  ): Promise<void> {
    await this.table.get(id).update(fields).run();
  }
}
