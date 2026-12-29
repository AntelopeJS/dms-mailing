import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  type AtomicMutationOutcome,
  IsDuplicateKeyError,
  type Stream,
  ValueProxy,
} from "@antelopejs/interface-database";
import { UNUSABLE_ADDRESS_ERROR } from "../../constants";
import { isResolvedStage, RESOLVED_STAGE, stageOf } from "../../types";
import {
  parseStored,
  storedAddressesSchema,
} from "../../validation/stored.schema";
import { batchedRead } from "../../batched-read";
import { sharedRead } from "../../shared-read";
import { MAILING_SENDS_TABLE_NAME, MailingSend } from "../tables";
import {
  type ErasedAddress,
  namesAddress,
  otherAddresses,
  quotesAddress,
  withoutAddress,
} from "./address-text";
import { literalPattern } from "./literal-pattern";
import { isPseudonym, PSEUDONYM_PATTERN, PSEUDONYM_RANGE } from "./pseudonym";
import {
  type DatedLatencyTally,
  dayOf,
  epochMs,
  type FallbackTally,
  groupKey,
  type LatencyTally,
  type SendTally,
  type TallyGroup,
} from "./send-tallies";

const FIRST_ROW_OFFSET = 0;
const SINGLE_ROW = 1;

/** A send to write, under the id and the date its writer gives it. */
export type NewSend = Omit<
  MailingSend,
  "revision" | "isRetiring" | "lastActivityAt"
>;

const MAX_MUTATION_ATTEMPTS = 5;
const EMPTY_JSON_OBJECT = "{}";
const EMPTY_JSON_LIST = "[]";
/** The fields that list the addresses an e-mail carried besides its recipient. */
const ADDRESS_LISTS = ["json_cc", "json_reply_to"] as const;
/** How the errors the module words itself start; they name nobody. */
const TRANSLATED_ERROR = "$dms_mailing.";

/** A send as the figures read it: only the fields they count. */
export type SendSummary = Pick<
  MailingSend,
  | "_id"
  | "createdAt"
  | "templateSlug"
  | "recipientEmail"
  | "status"
  | "stage"
  | "latencyMs"
  | "opens"
  | "clicks"
  | "isTest"
  | "error"
  | "source"
  | "locale"
  | "requestedLocale"
>;

const SEND_FAILURE_FIELDS = ["_id", "recipientEmail", "error"] as const;

/** A provider failure as the bulk send again and the banner read it. */
export type SendFailure = Pick<
  MailingSend,
  (typeof SEND_FAILURE_FIELDS)[number]
>;

const RETIRABLE_SEND_FIELDS = ["_id", "revision"] as const;

/** A send the retention may retire, as it was when it was read as inactive. */
export type RetirableSend = Pick<
  MailingSend,
  (typeof RETIRABLE_SEND_FIELDS)[number]
>;

const SEND_FOR_EVENTS_FIELDS = [
  "_id",
  "createdAt",
  "isRetiring",
  "recipientEmail",
] as const;

/** A send as the write of its events reads it. */
type SendForEvents = Pick<MailingSend, (typeof SEND_FOR_EVENTS_FIELDS)[number]>;

/** Which sends a tally counts: made from `from` until `to`, when it is set. */
export interface SendScope {
  from: Date;
  to?: Date;
  /** Leave test sends out, as the business audience does. */
  isTestLeftOut: boolean;
  /** Only the sends of this template. */
  templateSlug?: string;
}

type SendActivity = Pick<
  MailingSend,
  | "status"
  | "opens"
  | "clicks"
  | "json_recent_events"
  | "lastEventAt"
  | "provider"
  | "error"
  | "isSoftBounce"
>;

/** Who sent a problem again, and the send that did. */
export interface SendReplay {
  replayedBy: string;
  resolvedBy: string;
}

type SendPatch = Partial<MailingSend>;

/** The change to make to a send's latest row, `null` to leave it alone. */
type PatchOf = (send: MailingSend) => SendPatch | null;

function canRetire(row: ValueProxy<MailingSend>, limit: Date) {
  return row
    .key("createdAt")
    .lt(limit)
    .and(row.key("status").ne("queued"))
    .and(row.key("lastEventAt").default(row.key("createdAt")).lt(limit))
    .and(row.key("lastActivityAt").default(row.key("createdAt")).lt(limit));
}

/**
 * Whether a send still takes events: not once the retention retires it, nor
 * once the person it was sent to is erased.
 */
export function takesEvents(
  send: Pick<MailingSend, "isRetiring" | "recipientEmail">,
): boolean {
  return !send.isRetiring && !isPseudonym(send.recipientEmail);
}

function wasApplied(outcome: AtomicMutationOutcome): boolean {
  if (outcome === "unknown")
    throw new Error("Mailing mutation outcome is unknown; not retrying");
  return outcome === "applied";
}

export class SendModel extends BasicDataModel(
  MailingSend,
  MAILING_SENDS_TABLE_NAME,
) {
  /**
   * Writes sends in one call and initializes their revisions. One stored
   * already under its id is kept as it is. A call that fails may have stored
   * some of them.
   * @returns The ids of the sends this call wrote
   */
  async insertSends(sends: NewSend[]): Promise<string[]> {
    if (!sends.length) return [];
    const rows = sends.map((send) => ({ ...send, revision: randomUUID() }));
    const ids = rows.map((row) => row._id);
    try {
      await this.table.insert(rows).run();
      return ids;
    } catch (error) {
      if (!IsDuplicateKeyError(error)) throw error;
      const stored = await this.listByIds(ids);
      if (!stored.length) throw error;
      const revisions = new Map(stored.map((row) => [row._id, row.revision]));
      const written = rows.filter(
        (row) => revisions.get(row._id) === row.revision,
      );
      const missing = sends.filter((send) => !revisions.has(send._id));
      return [
        ...written.map((row) => row._id),
        ...(await this.insertSends(missing)),
      ];
    }
  }

  /** Reads the stored row, including the revision the mutation contract compares. */
  getSnapshot(sendId: string): Promise<MailingSend | undefined> {
    return this.table.get(sendId).run();
  }

  listByIds(sendIds: string[]): Promise<MailingSend[]> {
    return this.table.getAll(sendIds).run();
  }

  /** The sends new events are for, without the content of their rows. */
  listForEvents(sendIds: string[]): Promise<SendForEvents[]> {
    return this.table
      .getAll(sendIds)
      .pluck(...SEND_FOR_EVENTS_FIELDS)
      .run();
  }

  /** Which of the ids still name a send. */
  async listExistingIds(sendIds: string[]): Promise<string[]> {
    const sends = await this.table.getAll(sendIds).pluck("_id").run();
    return sends.map((send) => send._id);
  }

  /** The sends whose recipient was erased. */
  async listErasedIds(): Promise<string[]> {
    const sends = await this.table
      .between("recipientEmail", ...PSEUDONYM_RANGE)
      .filter((row) => row.key("recipientEmail").match(PSEUDONYM_PATTERN))
      .pluck("_id")
      .run();
    return sends.map((send) => send._id);
  }

  async getByProviderMessageId(
    messageId: string,
  ): Promise<MailingSend | undefined> {
    const rows = await this.table
      .getAll(messageId, "providerMessageId")
      .slice(FIRST_ROW_OFFSET, SINGLE_ROW)
      .run();
    return rows[0];
  }

  /**
   * The provider failures made from `from` until `to`, oldest first: failed,
   * not a test, not already sent again, and handed to the provider: it never
   * saw a send refused over its address. The database filters them, so a long
   * window of other sends is never read.
   */
  listProviderFailures(from: Date, to: Date): Promise<SendFailure[]> {
    return this.table
      .getAll("failed", "status")
      .filter((row) => row.key("createdAt").ge(from))
      .filter((row) => row.key("createdAt").lt(to))
      .filter((row) => row.key("isTest").ne(true))
      .filter((row) => row.key("stage").ne(RESOLVED_STAGE))
      .filter((row) => row.key("error").default("").ne(UNUSABLE_ADDRESS_ERROR))
      .orderBy("createdAt", "asc")
      .pluck(...SEND_FAILURE_FIELDS)
      .run();
  }

  private inScope(scope: SendScope): Stream<MailingSend> {
    const sends = scope.templateSlug
      ? this.table.getAll(scope.templateSlug, "templateSlug")
      : this.table;
    const { to } = scope;
    const since = sends.filter((row) => row.key("createdAt").ge(scope.from));
    const until = to
      ? since.filter((row) => row.key("createdAt").lt(to))
      : since;
    return scope.isTestLeftOut
      ? until.filter((row) => row.key("isTest").ne(true))
      : until;
  }

  /** The sends of `scope`, counted per group and traits in the database. */
  async tally(scope: SendScope, group: TallyGroup): Promise<SendTally[]> {
    const rows = await this.inScope(scope)
      .map((row) => ({
        atMs: epochMs(row),
        traits: {
          key: groupKey(row, group),
          status: row.key("status"),
          hasOpens: row.key("opens").gt(0).or(row.key("clicks").gt(0)),
          hasClicks: row.key("clicks").gt(0),
          isTest: row.key("isTest").eq(true),
          isResolved: row.key("stage").eq(RESOLVED_STAGE),
        },
      }))
      .group("traits", (sends, traits) => ({
        traits,
        count: sends.count(),
        firstAtMs: sends.min("atMs"),
        lastAtMs: sends.max("atMs"),
      }))
      .run();
    return rows.map(({ traits, ...counts }) => ({
      ...traits,
      key:
        group.by === "domain" ? String(traits.key).toLowerCase() : traits.key,
      ...counts,
    }));
  }

  /**
   * The same tally, read once for the requests of this tenant that ask for it
   * together. Waits for them a few milliseconds.
   */
  readonly sharedTally = sharedRead((scope: SendScope, group: TallyGroup) =>
    this.tally(scope, group),
  );

  private leftForProvider(scope: SendScope): Stream<MailingSend> {
    return this.inScope(scope).filter((row) =>
      row.key("status").ne("suppressed"),
    );
  }

  /** The sends of `scope` that left for the provider, counted per latency. */
  tallyLatencies(scope: SendScope): Promise<LatencyTally[]> {
    return this.leftForProvider(scope)
      .group("latencyMs", (sends, latencyMs) => ({
        latencyMs,
        count: sends.count(),
      }))
      .run();
  }

  /**
   * The same counts, with the days of `scope` the sends were made on. Leaves
   * out the sends without a latency, which would all share one list of days.
   */
  tallyDatedLatencies(scope: SendScope): Promise<DatedLatencyTally[]> {
    return this.leftForProvider(scope)
      .filter((row) => row.key("latencyMs").ne(null))
      .group("latencyMs", (sends, latencyMs) => ({
        latencyMs,
        count: sends.count(),
        days: sends.map((send) => dayOf(send, scope.from)),
      }))
      .run();
  }

  /** The sends of `scope` that went out in another locale than they asked. */
  tallyFallbacks(scope: SendScope): Promise<FallbackTally[]> {
    return this.inScope(scope)
      .filter((row) => row.key("requestedLocale").default("").ne(""))
      .filter((row) => row.key("requestedLocale").ne(row.key("locale")))
      .map((row) => ({
        atMs: epochMs(row),
        pair: {
          requested: row.key("requestedLocale"),
          used: row.key("locale"),
        },
      }))
      .group("pair", (sends, pair) => ({
        requested: pair.key("requested"),
        used: pair.key("used"),
        count: sends.count(),
        firstAtMs: sends.min("atMs"),
      }))
      .run();
  }

  /** How many real sends left for the provider since `since`. */
  countReal(since: Date): Promise<number> {
    return this.leftForProvider({
      from: since,
      to: new Date(),
      isTestLeftOut: true,
    })
      .filter((row) => row.key("error").default("").ne(UNUSABLE_ADDRESS_ERROR))
      .count()
      .run();
  }

  /** How many real sends made since `since` are problems nobody dealt with. */
  countProblems(since: Date): Promise<number> {
    return this.inScope({ from: since, to: new Date(), isTestLeftOut: true })
      .filter((row) => row.key("stage").eq("problem"))
      .count()
      .run();
  }

  /** The inactive sends to retire, and the retired ones a stopped run left. */
  listOlderThan(limit: Date, pageSize: number): Promise<RetirableSend[]> {
    return this.table
      .filter((row) => row.key("isRetiring").eq(true).or(canRetire(row, limit)))
      .slice(FIRST_ROW_OFFSET, pageSize)
      .pluck(...RETIRABLE_SEND_FIELDS)
      .run();
  }

  /**
   * Closes sends to new events in one write, except those that changed since
   * they were listed as inactive; retirement is irreversible.
   */
  retire(sends: RetirableSend[]): Promise<number> {
    const listed = ValueProxy.constant(sends.map((send) => send.revision));
    return this.table
      .getAll(sends.map((send) => send._id))
      .filter((row) => listed.includes(row.key("revision")))
      .update({ isRetiring: true, revision: randomUUID() })
      .run();
  }

  /** Returns the number of retired sends actually deleted, including overlapping sweeps. */
  deleteRetired(sendIds: string[]): Promise<number> {
    return this.table
      .getAll(sendIds)
      .filter((row) => row.key("isRetiring").eq(true))
      .delete()
      .run();
  }

  /** Accepts activity only before retirement, using ingestion time rather than provider time. */
  async recordActivity(
    send: MailingSend,
    changes: SendActivity,
  ): Promise<boolean> {
    if (send.isRetiring) return false;
    const patch = Object.fromEntries(
      Object.entries({
        ...changes,
        stage: changes.status
          ? stageOf(changes.status, isResolvedStage(send.stage))
          : undefined,
        lastActivityAt: new Date(),
      }).filter(([, value]) => value !== undefined),
    );
    const outcome = await this.table
      .atomicMutation(send._id, {
        type: "update",
        revisionField: "revision",
        expectedRevision: send.revision,
        nextRevision: randomUUID(),
        patch,
      })
      .run();
    return wasApplied(outcome);
  }

  /**
   * Takes a problem out of the Problems tab before it is sent again, so a
   * second "send the failures again" skips it. `false` when it was already
   * dealt with, or is gone.
   */
  claimResolution(sendId: string, resolvedBy: string): Promise<boolean> {
    return this.mutateLatest(sendId, (send) =>
      isResolvedStage(send.stage)
        ? null
        : {
            resolvedAt: new Date(),
            resolvedBy,
            stage: stageOf(send.status, true),
          },
    );
  }

  /** Puts a claimed problem back when sending it again could not start. */
  releaseResolution(sendId: string): Promise<boolean> {
    return this.mutateLatest(sendId, (send) => ({
      stage: stageOf(send.status),
    }));
  }

  /** Links a send to the one that repeated it; a problem is then resolved. */
  markReplayed(sendId: string, replay: SendReplay): Promise<boolean> {
    return this.mutateLatest(sendId, (send) => ({
      ...replay,
      resolvedAt: new Date(),
      stage: stageOf(send.status, true),
    }));
  }

  /** Links a send again to the send it repeats. */
  linkReplayOf(sendId: string, originalId: string): Promise<boolean> {
    return this.mutateLatest(sendId, () => ({ replayOf: originalId }));
  }

  /**
   * Takes a person out of a send addressed to them, keeping the row for
   * history: `replacement` stands for their address, unless the send went to
   * others in the same message, who stay. A retiring send is rewritten too: it
   * may still be read until the retention deletes it. `false` when the send is
   * gone.
   */
  pseudonymise(sendId: string, user: ErasedAddress): Promise<boolean> {
    return this.mutateLatest(
      sendId,
      (send) => {
        const others = otherAddresses(send.recipientEmail, user.email);
        const patch: SendPatch = {
          recipientEmail: others.join(", ") || user.replacement,
          recipientName: "",
          json_variables: EMPTY_JSON_OBJECT,
        };
        if (send.json_date_paths) patch.json_date_paths = EMPTY_JSON_LIST;
        if (!others.length) {
          patch.json_cc = EMPTY_JSON_LIST;
          if (send.json_reply_to) patch.json_reply_to = EMPTY_JSON_LIST;
          if (send.json_attachments) patch.json_attachments = EMPTY_JSON_LIST;
          if (send.resolvedBy) patch.resolvedBy = user.replacement;
        }
        if (send.error && !send.error.startsWith(TRANSLATED_ERROR))
          patch.error = "";
        return patch;
      },
      { isRetiringIncluded: true },
    );
  }

  /**
   * The sends addressed to `email`, whatever its case and what the caller
   * typed around it. It scans the workspace's sends, which an erasure request
   * can afford.
   */
  async listToRecipient(email: string): Promise<MailingSend[]> {
    const candidates = await this.table
      .filter((row) =>
        row.key("recipientEmail").downcase().match(literalPattern(email)),
      )
      .run();
    return candidates.filter((send) =>
      namesAddress(send.recipientEmail, email),
    );
  }

  /**
   * The sends that copied `email`, took it as a reply-to or were resolved by
   * `userId`, whatever the address they were sent to. The database picks the
   * candidates, a list that only contains the address included.
   */
  listNamingUser(userId: string, email: string): Promise<MailingSend[]> {
    const quoted = literalPattern(email);
    return this.table
      .filter((row) =>
        row
          .key("resolvedBy")
          .default("")
          .eq(userId)
          .or(row.key("json_cc").default("").downcase().match(quoted))
          .or(row.key("json_reply_to").default("").downcase().match(quoted)),
      )
      .run();
  }

  /**
   * Takes a user out of a send addressed to someone else: `replacement`
   * stands where the user resolved it, the address leaves the copies and the
   * reply-to, and a provider error that quotes it goes. `false` when the send is gone or
   * names the user no more.
   */
  removeUserFrom(
    sendId: string,
    user: ErasedAddress & { userId: string },
  ): Promise<boolean> {
    return this.mutateLatest(
      sendId,
      (send) => {
        const patch: SendPatch = {};
        if (send.resolvedBy === user.userId)
          patch.resolvedBy = user.replacement;
        for (const field of ADDRESS_LISTS) {
          const listed = send[field]
            ? parseStored(send[field], storedAddressesSchema, "an address list")
            : [];
          const kept = withoutAddress(listed, user.email);
          if (kept.join() !== listed.join())
            patch[field] = JSON.stringify(kept);
        }
        if (send.error && quotesAddress(send.error, user.email))
          patch.error = "";
        return Object.keys(patch).length ? patch : null;
      },
      { isRetiringIncluded: true },
    );
  }

  private async mutateLatest(
    sendId: string,
    patchOf: PatchOf,
    { isRetiringIncluded = false } = {},
  ): Promise<boolean> {
    for (let attempt = 0; attempt < MAX_MUTATION_ATTEMPTS; attempt++) {
      const send = await this.getSnapshot(sendId);
      if (!send || (send.isRetiring && !isRetiringIncluded)) return false;
      const patch = patchOf(send);
      if (!patch) return false;
      const outcome = await this.table
        .atomicMutation(sendId, {
          type: "update",
          revisionField: "revision",
          expectedRevision: send.revision,
          nextRevision: randomUUID(),
          patch,
        })
        .run();
      if (wasApplied(outcome)) return true;
    }
    return false;
  }

  /** How many sends the retention would delete with this cutoff. */
  countOlderThan(limit: Date): Promise<number> {
    return this.table
      .filter((row) => canRetire(row, limit))
      .count()
      .run();
  }

  private readonly readSentSlugs = batchedRead(async (slugs) => {
    const sent = await this.table
      .getAll(slugs, "templateSlug")
      .distinct("templateSlug")
      .run();
    return new Set(sent);
  });

  /**
   * Whether a template was ever sent, a test included; the rows of a page
   * share one read.
   */
  async wasSent(slug: string): Promise<boolean> {
    return (await this.readSentSlugs(slug)).has(slug);
  }

  /** The slugs of the real sends made from `from` until `to`. */
  listSentSlugs(from: Date, to: Date): Promise<string[]> {
    return this.table
      .filter((row) => row.key("createdAt").ge(from))
      .filter((row) => row.key("createdAt").lt(to))
      .filter((row) => row.key("isTest").ne(true))
      .distinct("templateSlug")
      .run();
  }
}
