import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  MAILING_TEMPLATE_VERSIONS_TABLE_NAME,
  type MailingTemplate,
  MailingTemplateVersion,
} from "../tables";
import {
  parseStored,
  storedVersionRowSchema,
} from "../../validation/stored.schema";
import { literalPattern } from "./literal-pattern";
import { TemplateModel } from "./templates.model";

/** The latest committed history row, even before its separate insert completes. */
export function committedVersionOf(
  template: Pick<MailingTemplate, "json_published_version">,
): MailingTemplateVersion | undefined {
  if (!template.json_published_version) return undefined;
  return parseStored(
    template.json_published_version,
    storedVersionRowSchema,
    "a version row",
  );
}

export class TemplateVersionModel extends BasicDataModel(
  MailingTemplateVersion,
  MAILING_TEMPLATE_VERSIONS_TABLE_NAME,
) {
  /** Must complete before replacing the only recoverable snapshot of this version. */
  async materialize(
    template: Pick<MailingTemplate, "json_published_version">,
  ): Promise<void> {
    const version = committedVersionOf(template);
    if (!version) return;
    if (await this.get(version._id)) return;
    try {
      await this.insert(version);
    } catch (error) {
      const stored = await this.get(version._id);
      if (!stored) throw error;
      const storedFields = new Map(Object.entries(stored));
      if (
        Object.entries(version).some(
          ([key, value]) =>
            JSON.stringify(storedFields.get(key)) !== JSON.stringify(value),
        )
      )
        throw error;
    }
  }

  /** Replaces `author` where a version names them as its publisher, whatever the case. */
  async replaceAuthor(author: string, replacement: string): Promise<void> {
    const lowered = author.toLowerCase();
    const stored = await this.table
      .filter((row) =>
        row.key("publishedBy").downcase().match(literalPattern(author)),
      )
      .pluck("publishedBy")
      .run();
    for (const spelling of new Set(stored.map((row) => row.publishedBy)))
      if (spelling.toLowerCase() === lowered)
        await this.table
          .filter((row) => row.key("publishedBy").eq(spelling))
          .update({ publishedBy: replacement })
          .run();
  }

  /**
   * The published versions of a template, newest first. It reads the
   * template's publication before the version rows: any later publication
   * must have materialized the version that read names.
   */
  async listForTemplate(templateId: string): Promise<MailingTemplateVersion[]> {
    const template = await new TemplateModel(this.database).get(templateId);
    if (!template) return [];
    const rows = await this.getBy("templateId", templateId);
    const current = committedVersionOf(template);
    const history = rows.filter(
      (row) => row.version <= template.publishedVersion,
    );
    if (current && !history.some((row) => row.version === current.version))
      history.push(current);
    return history.sort((left, right) => right.version - left.version);
  }

  async getVersion(
    templateId: string,
    version: number,
  ): Promise<MailingTemplateVersion | undefined> {
    const rows = await this.listForTemplate(templateId);
    return rows.find((row) => row.version === version);
  }
}
