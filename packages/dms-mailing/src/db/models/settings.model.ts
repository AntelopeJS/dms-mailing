import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { MAILING_SETTINGS_TABLE_NAME, MailingSettings } from "../tables";

/** The tenant's settings: a single row, keyed by the tenant id. */
export class SettingsModel extends BasicDataModel(
  MailingSettings,
  MAILING_SETTINGS_TABLE_NAME,
) {
  /** Writes `fields` only while `column` still holds `seen`, and says whether it did. */
  async updateIf(
    tenantId: string,
    column: "webhookSecret" | "json_categories",
    seen: string,
    fields: Partial<MailingSettings>,
  ): Promise<boolean> {
    const updated = await this.table
      .getAll([tenantId])
      .filter((row) => row.key(column).default("").eq(seen))
      .update({ ...fields, updatedAt: new Date() })
      .run();
    return updated > 0;
  }
}
