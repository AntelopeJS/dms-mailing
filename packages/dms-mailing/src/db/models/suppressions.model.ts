import { createHash } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { batchedRead } from "../../batched-read";
import { MAILING_SUPPRESSIONS_TABLE_NAME, MailingSuppression } from "../tables";
import {
  type ErasedAddress,
  namesAddress,
  normalizeAddress,
  otherAddresses,
  quotesAddress,
} from "./address-text";
import { literalPattern } from "./literal-pattern";

type NewSuppression = Omit<MailingSuppression, "_id" | "createdAt">;

const ID_LENGTH = 32;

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

  /** The entries of the addresses given, by normalized address. */
  async mapByEmails(
    emails: string[],
  ): Promise<Map<string, MailingSuppression>> {
    const ids = new Map(
      emails.map((email) => [suppressionIdOf(email), normalizeAddress(email)]),
    );
    if (!ids.size) return new Map();
    const rows = await this.table.getAll([...ids.keys()]).run();
    return new Map(rows.map((row) => [ids.get(row._id) ?? row.email, row]));
  }

  /**
   * Takes a person's address out of the list's text: `replacement` stands for
   * it, and a detail that quotes it goes. Their entry still stops every send
   * to the address, which only its id, a digest, tells.
   */
  async forgetAddress({ email, replacement }: ErasedAddress): Promise<void> {
    const pattern = literalPattern(email);
    const candidates = await this.table
      .filter((row) =>
        row
          .key("email")
          .downcase()
          .match(pattern)
          .or(row.key("detail").default("").downcase().match(pattern)),
      )
      .run();
    for (const row of candidates) {
      const isTheirs = namesAddress(row.email, email);
      if (!isTheirs && !quotesAddress(row.detail ?? "", email)) continue;
      const others = otherAddresses(row.email, email).join(", ");
      await this.table
        .get(row._id)
        .update({
          email: isTheirs ? others || replacement : row.email,
          detail: "",
        })
        .run();
    }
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
