import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { MAILING_SETTINGS_TABLE_NAME, MailingSettings } from "../tables";

/** The tenant's settings: a single row, keyed by the tenant id. */
export class SettingsModel extends BasicDataModel(
  MailingSettings,
  MAILING_SETTINGS_TABLE_NAME,
) {
  /** Writes `fields` only while the webhook secret is still `secret`, and says whether it did. */
  async updateIfSecret(
    tenantId: string,
    secret: string,
    fields: Partial<MailingSettings>,
  ): Promise<boolean> {
    const updated = await this.table
      .getAll([tenantId])
      .filter((row) => row.key("webhookSecret").default("").eq(secret))
      .update({ ...fields, updatedAt: new Date() })
      .run();
    return updated > 0;
  }
}
