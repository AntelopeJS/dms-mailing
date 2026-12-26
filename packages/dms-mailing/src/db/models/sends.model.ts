import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  type AtomicMutationOutcome,
  IsDuplicateKeyError,
  type Stream,
  type ValueProxy,
} from "@antelopejs/interface-database";
import {
  isResolvedStage,
  RESOLVED_STAGE,
  type SendStatus,
  stageOf,
} from "../../types";
import {
  parseStored,
  storedAddressesSchema,
} from "../../validation/stored.schema";
import { batchedRead } from "../../batched-read";
import { MAILING_SENDS_TABLE_NAME, MailingSend } from "../tables";
import { literalPattern } from "./literal-pattern";
import { isPseudonym, PSEUDONYM_DOMAIN } from "./pseudonym";
import { normalizeAddress } from "./suppressions.model";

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

const RETIRABLE_SEND_FIELDS = ["_id", "revision", "isRetiring"] as const;

/** A send the retention may retire, as it was when it was read as inactive. */
export type RetirableSend = Pick<
  MailingSend,
  (typeof RETIRABLE_SEND_FIELDS)[number]
>;

/** Which sends a tally counts: made from `from` until `to`, when it is set. */
export interface SendScope {
  from: Date;
  to?: Date;
  /** Leave test sends out, as the business audience does. */
  isTestLeftOut: boolean;
  /** Only the sends of this template. */
  templateSlug?: string;
}

/**
 * The recipient's domain, lower-cased once the query answered: the database
 * folds ASCII letters only. Two tallies can then share a domain.
 */
interface DomainTallyGroup {
  by: "domain";
}

/** The day of the window, counted from `from` in whole days. */
interface DayTallyGroup {
  by: "day";
  from: Date;
}

/** What a tally splits the sends by, besides the traits every figure reads. */
export type TallyGroup =
  | { by: "none" }
  | { by: "template" }
  | { by: "source" }
  | DomainTallyGroup
  | DayTallyGroup;

/** The value a tally is grouped on: a slug, a domain, a source or a day. */
export type TallyKey = string | number;

/** The traits of a send the figures read, besides its group. */
export interface SendTraits {
  key: TallyKey;
  status: SendStatus;
  /** Opened or clicked at least once. */
  hasOpens: boolean;
  hasClicks: boolean;
  isTest: boolean;
  isResolved: boolean;
}

/** The sends alike in every trait, counted together. */
export interface SendTally extends SendTraits {
  count: number;
  /** When the earliest and the latest of them were made, in epoch ms. */
  firstAtMs: number;
  lastAtMs: number;
}

/** A send's latency and when it was made, what the latency trend reads. */
export type LatencySample = Pick<MailingSend, "createdAt" | "latencyMs">;

/** The sends with one latency, counted together. */
export interface LatencyTally extends Pick<MailingSend, "latencyMs"> {
  count: number;
}

/** Recipients who asked for a locale the template did not carry. */
export interface FallbackTally {
  requested: string;
  used: string;
  count: number;
  firstAtMs: number;
}

const MS_PER_SECOND = 1000;
const MS_PER_DAY = 86_400_000;
const LAST_ELEMENT = -1;

/** When a send was made in whole epoch ms; `epoch()` carries float noise. */
const epochMs = (row: ValueProxy<MailingSend>) =>
  row.key("createdAt").epoch().mul(MS_PER_SECOND).round();

function groupKey(row: ValueProxy<MailingSend>, group: TallyGroup) {
  switch (group.by) {
    case "none":
      return "";
    case "template":
      return row.key("templateSlug");
    case "domain":
      return row.key("recipientEmail").split("@").index(LAST_ELEMENT);
    case "source":
      return row.key("source").default("");
    case "day":
      return epochMs(row).sub(group.from.getTime()).div(MS_PER_DAY).floor();
  }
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
export function takesEvents(send: MailingSend): boolean {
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

  /** Which of the ids still name a send. */
  async listExistingIds(sendIds: string[]): Promise<string[]> {
    const sends = await this.table.getAll(sendIds).pluck("_id").run();
    return sends.map((send) => send._id);
  }

  /** The sends whose recipient was erased. */
  async listErasedIds(): Promise<string[]> {
    const sends = await this.table
      .filter((row) =>
        row
          .key("recipientEmail")
          .match(`@${literalPattern(PSEUDONYM_DOMAIN)}$`),
      )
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
   * not a test, not already sent again. The database filters them, so a long
   * window of other sends is never read.
   */
  listProviderFailures(from: Date, to: Date): Promise<SendFailure[]> {
    return this.table
      .getAll("failed", "status")
      .filter((row) => row.key("createdAt").ge(from))
      .filter((row) => row.key("createdAt").lt(to))
      .filter((row) => row.key("isTest").ne(true))
      .filter((row) => row.key("stage").ne(RESOLVED_STAGE))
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

  private leftForProvider(scope: SendScope): Stream<MailingSend> {
    return this.inScope(scope).filter((row) =>
      row.key("status").ne("suppressed"),
    );
  }

  /** The latency of each send of `scope` that left for the provider. */
  listLatencies(scope: SendScope): Promise<LatencySample[]> {
    return this.leftForProvider(scope).pluck("createdAt", "latencyMs").run();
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

  /** How many real sends were made since `since`. */
  countReal(since: Date): Promise<number> {
    return this.inScope({ from: since, to: new Date(), isTestLeftOut: true })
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
   * Atomically closes a send to new events, unless it changed since it was
   * listed as inactive; retirement is irreversible.
   */
  async retire(send: RetirableSend): Promise<boolean> {
    if (send.isRetiring) return true;
    const outcome = await this.table
      .atomicMutation(send._id, {
        type: "update",
        revisionField: "revision",
        expectedRevision: send.revision,
        nextRevision: randomUUID(),
        patch: { isRetiring: true },
      })
      .run();
    if (wasApplied(outcome)) return true;
    return (await this.get(send._id))?.isRetiring === true;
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
   * Replaces what identifies a person in a send with `replacement`, keeping
   * the row for history. A retiring send is rewritten too: it may still be
   * read until the retention deletes it. `false` when the send is gone.
   */
  pseudonymise(sendId: string, replacement: string): Promise<boolean> {
    return this.mutateLatest(
      sendId,
      (send) => {
        const patch: SendPatch = {
          recipientEmail: replacement,
          recipientName: "",
          json_variables: EMPTY_JSON_OBJECT,
          json_cc: EMPTY_JSON_LIST,
        };
        if (send.resolvedBy) patch.resolvedBy = replacement;
        return patch;
      },
      { isRetiringIncluded: true },
    );
  }

  /**
   * The sends addressed to `email`, whatever its case: they store the address
   * as the caller typed it. It scans the workspace's sends, which an erasure
   * request can afford.
   */
  listToRecipient(email: string): Promise<MailingSend[]> {
    const lowerCased = email.toLowerCase();
    return this.table
      .filter((row) =>
        row
          .key("recipientEmail")
          .downcase()
          .eq(lowerCased)
          .or(row.key("recipientEmail").eq(email)),
      )
      .run();
  }

  /**
   * The sends that copied `email` or were resolved by `userId`, whatever the
   * address they were sent to. The database picks the candidates, a copy
   * list that only contains the address included.
   */
  listCopyingOrResolvedBy(
    userId: string,
    email: string,
  ): Promise<MailingSend[]> {
    const copied = literalPattern(email);
    return this.table
      .filter((row) =>
        row
          .key("resolvedBy")
          .default("")
          .eq(userId)
          .or(row.key("json_cc").default("").downcase().match(copied)),
      )
      .run();
  }

  /**
   * Takes a user out of a send addressed to someone else: `replacement`
   * stands where the user resolved it, and the address leaves the copy list.
   * `false` when the send is gone or names the user no more.
   */
  removeUserFrom(
    sendId: string,
    user: { userId: string; email: string; replacement: string },
  ): Promise<boolean> {
    const address = normalizeAddress(user.email);
    return this.mutateLatest(
      sendId,
      (send) => {
        const patch: SendPatch = {};
        if (send.resolvedBy === user.userId)
          patch.resolvedBy = user.replacement;
        const copied = send.json_cc
          ? parseStored(send.json_cc, storedAddressesSchema, "a copy list")
          : [];
        const kept = copied.filter((cc) => normalizeAddress(cc) !== address);
        if (kept.length !== copied.length) patch.json_cc = JSON.stringify(kept);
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
