import { createHash } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { batchedRead } from "../../batched-read";
import { MAILING_SUPPRESSIONS_TABLE_NAME, MailingSuppression } from "../tables";

type NewSuppression = Omit<MailingSuppression, "_id" | "createdAt">;

const ID_LENGTH = 32;

/** The address as the list keeps it: trimmed and lower-cased. */
export function normalizeAddress(email: string): string {
  return email.trim().toLowerCase();
}

/** The id of an address's entry: the same whoever adds it. */
export function suppressionIdOf(email: string): string {
  return createHash("sha256")
    .update(normalizeAddress(email))
    .digest("hex")
    .slice(0, ID_LENGTH);
}

export class SuppressionModel extends BasicDataModel(
  MailingSuppression,
  MAILING_SUPPRESSIONS_TABLE_NAME,
) {
  private readonly readListed = batchedRead(async (ids) => {
    const rows = await this.table.getAll(ids).pluck("_id").run();
    return new Set(rows.map((row) => row._id));
  });

  /** Whether an address is on the list; the rows of a page share one read. */
  async isListed(email: string): Promise<boolean> {
    const id = suppressionIdOf(email);
    return (await this.readListed(id)).has(id);
  }

  async findByEmail(email: string): Promise<MailingSuppression | undefined> {
    return this.get(suppressionIdOf(email));
  }

  /** The entries of the addresses given, whatever their case. */
  async listByEmails(emails: string[]): Promise<MailingSuppression[]> {
    const unique = [...new Set(emails.map(normalizeAddress))];
    if (!unique.length) return [];
    return this.getBy("email", ...unique);
  }

  /** Takes an address off the list, its entry with it. */
  removeByEmail(email: string): Promise<number> {
    return this.delete(suppressionIdOf(email));
  }

  /** Hands the entries `userId` added by hand to `replacement`. */
  replaceCreator(userId: string, replacement: string): Promise<number> {
    return this.table
      .filter((row) => row.key("createdBy").default("").eq(userId))
      .update({ createdBy: replacement })
      .run();
  }

  /**
   * Puts an address on the list unless it already is.
   * @returns Whether this call added it
   */
  async add(entry: NewSuppression): Promise<boolean> {
    const email = normalizeAddress(entry.email);
    const id = suppressionIdOf(email);
    if (await this.get(id)) return false;
    try {
      await this.insert({ ...entry, email, _id: id });
      return true;
    } catch (error) {
      if (await this.get(id)) return false;
      throw error;
    }
  }
}
