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

const SHARED_ID_LENGTH = 32;

const digestOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

/**
 * The id releases up to 0.16 gave an address's entry, the same in every
 * workspace. An entry stored under it stays valid and is never moved: a backend
 * that still runs such a release adds, reads, lifts and erases the entry of an
 * address by this id.
 */
const sharedSuppressionIdOf = (email: string): string =>
  digestOf(normalizeAddress(email)).slice(0, SHARED_ID_LENGTH);

const isSharedId = (id: string): boolean => id.length === SHARED_ID_LENGTH;

/**
 * The id a workspace gives the entry a shared id names. It needs no address,
 * which the entry of a deleted account no longer tells.
 */
const scopedIdOf = (tenantId: string, sharedId: string): string =>
  digestOf(`${tenantId}\nsuppression\n${sharedId}`);

/** The id of an address's entry in a workspace: the same whoever adds it. */
export const suppressionIdOf = (tenantId: string, email: string): string =>
  scopedIdOf(tenantId, sharedSuppressionIdOf(email));

export class SuppressionModel extends BasicDataModel(
  MailingSuppression,
  MAILING_SUPPRESSIONS_TABLE_NAME,
) {
  private readonly readListed = batchedRead(async (ids) => {
    const rows = await this.table.getAll(ids).pluck("_id").run();
    return new Set(rows.map((row) => row._id));
  });

  /** Whether an address is on the list; the rows of a page share one read. */
  async isListed(tenantId: string, email: string): Promise<boolean> {
    const ids = [
      suppressionIdOf(tenantId, email),
      sharedSuppressionIdOf(email),
    ];
    const [listed] = await Promise.all(ids.map((id) => this.readListed(id)));
    return ids.some((id) => listed.has(id));
  }

  async findByEmail(
    tenantId: string,
    email: string,
  ): Promise<MailingSuppression | undefined> {
    const found = await this.mapByEmails(tenantId, [email]);
    return found.get(normalizeAddress(email));
  }

  /**
   * The entries of the addresses given, by normalized address. An address
   * with two entries (see {@link mergeTwins}) answers the older one.
   */
  async mapByEmails(
    tenantId: string,
    emails: string[],
  ): Promise<Map<string, MailingSuppression>> {
    const addresses = new Map<string, string>();
    for (const email of emails.map(normalizeAddress)) {
      addresses.set(suppressionIdOf(tenantId, email), email);
      addresses.set(sharedSuppressionIdOf(email), email);
    }
    if (!addresses.size) return new Map();
    const rows = await this.table.getAll([...addresses.keys()]).run();
    rows.sort(
      (left, right) => Number(right.createdAt) - Number(left.createdAt),
    );
    return new Map(
      rows.map((row) => [addresses.get(row._id) ?? row.email, row]),
    );
  }

  /**
   * Takes an entry off the list, and its twin with it (see
   * {@link mergeTwins}).
   * @returns How many rows this call deleted
   */
  remove(
    tenantId: string,
    { _id, email }: Pick<MailingSuppression, "_id" | "email">,
  ): Promise<number> {
    const shared = isSharedId(_id) ? _id : sharedSuppressionIdOf(email);
    const ids = new Set([_id, shared, scopedIdOf(tenantId, shared)]);
    return this.table
      .getAll([...ids])
      .delete()
      .run();
  }

  /**
   * Leaves one entry to an address with two. A backend on a release up to
   * 0.16 does not see an entry under a workspace's own id, and lists the
   * address again under the shared one. The shared id is kept, because every
   * release reads it, with the reason that came first. The older entry's
   * texts go rather than move: a copy could bring back an address erased in
   * the meantime.
   */
  async mergeTwins(tenantId: string): Promise<void> {
    const ids = new Set(
      (await this.table.pluck("_id").run()).map((row) => row._id),
    );
    for (const id of ids) {
      const twinId = isSharedId(id) ? scopedIdOf(tenantId, id) : "";
      if (ids.has(twinId)) await this.mergeTwin(id, twinId);
    }
  }

  private async mergeTwin(id: string, twinId: string): Promise<void> {
    const kept = await this.get(id);
    const twin = await this.get(twinId);
    if (!kept || !twin) return;
    if (twin.createdAt < kept.createdAt) {
      const { reason, sendId = "", createdAt } = twin;
      const patch = { reason, sendId, createdAt, detail: "", createdBy: "" };
      if (!(await this.update(id, patch))) return;
    }
    await this.table
      .getAll([twinId])
      .filter((row) => row.key("createdAt").eq(twin.createdAt))
      .delete()
      .run();
  }

  /**
   * Takes a person's address out of the list's text: `replacement` stands for
   * it, and a detail that quotes it goes. Their entry still stops every send
   * to the address, which only its id, a digest, tells.
   */
  async forgetAddress(
    { email, replacement }: ErasedAddress,
    addedUntil?: Date,
  ): Promise<void> {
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
      if (addedUntil && row.createdAt > addedUntil) continue;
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
  async add(tenantId: string, entry: NewSuppression): Promise<boolean> {
    const email = normalizeAddress(entry.email);
    if (await this.findByEmail(tenantId, email)) return false;
    try {
      const _id = suppressionIdOf(tenantId, email);
      await this.insert({ ...entry, email, _id });
      return true;
    } catch (error) {
      if (await this.findByEmail(tenantId, email)) return false;
      throw error;
    }
  }
}
