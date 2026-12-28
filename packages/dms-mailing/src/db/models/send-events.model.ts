import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type EventMatch,
  type EventStream,
  GetEventStream,
} from "@antelopejs/interface-event-store";
import { chunksOf } from "../../chunks";
import { MailingSendEvent } from "../streams/send-events.stream";
import { quotesAddress } from "./address-text";
import { SendModel, takesEvents } from "./sends.model";

/**
 * An event to store. Without a date it takes its send's, and without an `_id`
 * the event store gives it one.
 */
export type NewSendEvent = Omit<MailingSendEvent, "_id" | "at"> &
  Partial<Pick<MailingSendEvent, "_id" | "at">>;

const EMPTY_DETAILS = "{}";
const MAX_SENDS_PER_CALL = 500;

/**
 * The events of a workspace's sends. The event store makes an event readable
 * within a few seconds of its write, not at once.
 */
export class SendEventModel {
  readonly stream: EventStream<MailingSendEvent>;

  constructor(private readonly tenantId: string) {
    this.stream = GetEventStream(MailingSendEvent, tenantId);
  }

  /** Every event of a send, oldest first. */
  getBySend(sendId: string): Promise<MailingSendEvent[]> {
    return this.listMatching([{ field: "sendId", op: "eq", value: sendId }]);
  }

  /** The events of a send stored under `id`, or dated `at`. */
  listStoredAs(
    sendId: string,
    id: string,
    at: Date,
  ): Promise<MailingSendEvent[]> {
    return this.listMatching([
      { field: "sendId", op: "eq", value: sendId },
      {
        any: [
          { field: "_id", op: "eq", value: id },
          { field: "at", op: "eq", value: at },
        ],
      },
    ]);
  }

  private listBySends(sendIds: string[]): Promise<MailingSendEvent[]> {
    return this.listMatching([{ field: "sendId", op: "in", value: sendIds }]);
  }

  private async listMatching(
    filter: EventMatch<MailingSendEvent>["filter"],
  ): Promise<MailingSendEvent[]> {
    const events: MailingSendEvent[] = [];
    for await (const page of this.stream.export({ filter }))
      events.push(...page);
    return events;
  }

  /** Which of the sends have an event that still says something. */
  async listWithDetails(sendIds: string[]): Promise<string[]> {
    const found = new Set<string>();
    for (const ids of chunksOf(sendIds, MAX_SENDS_PER_CALL)) {
      for (const event of await this.listBySends(ids))
        if (event.json_details !== EMPTY_DETAILS) found.add(event.sendId);
    }
    return [...found];
  }

  /** Stores an event if its send still takes some, and says whether it did. */
  async insertForActiveSend(event: NewSendEvent): Promise<boolean> {
    return (await this.insertForActiveSends([event])) > 0;
  }

  /**
   * Stores the events whose send still takes some. One stored before under the
   * same `_id` and date is kept as it is.
   * @returns How many events had such a send
   */
  async insertForActiveSends(events: NewSendEvent[]): Promise<number> {
    const sends = await GetModel(SendModel, this.tenantId).listForEvents([
      ...new Set(events.map((event) => event.sendId)),
    ]);
    const dates = new Map(
      sends.filter(takesEvents).map((send) => [send._id, send.createdAt]),
    );
    const accepted = events.flatMap((event) => {
      const sentAt = dates.get(event.sendId);
      return sentAt ? [{ ...event, at: event.at ?? sentAt }] : [];
    });
    await this.stream.append(accepted);
    return accepted.length;
  }

  /** Blanks the provider details of the sends' events (user agents, urls), keeping the rows. */
  async clearDetailsBySends(sendIds: string[]): Promise<void> {
    for (const ids of chunksOf(sendIds, MAX_SENDS_PER_CALL)) {
      await this.stream.rewrite({
        filter: [{ field: "sendId", op: "in", value: ids }],
        set: { json_details: EMPTY_DETAILS },
      });
    }
  }

  /** Blanks the details of the sends' events that quote `address`, the others left as they are. */
  async clearDetailsQuoting(sendIds: string[], address: string): Promise<void> {
    for (const ids of chunksOf(sendIds, MAX_SENDS_PER_CALL)) {
      const quoting = (await this.listBySends(ids)).filter((event) =>
        quotesAddress(event.json_details, address),
      );
      for (const events of chunksOf(quoting, MAX_SENDS_PER_CALL))
        await this.stream.rewrite({
          filter: [
            { field: "_id", op: "in", value: events.map((event) => event._id) },
          ],
          set: { json_details: EMPTY_DETAILS },
        });
    }
  }

  /** Which send each event is of, read on by `_id` from `after`, only what is dated from `since` when it is given. */
  async listAfter(
    after: string,
    size: number,
    since?: Date,
  ): Promise<Pick<MailingSendEvent, "_id" | "sendId">[]> {
    const { events } = await this.stream.read({
      from: since,
      filter: [{ field: "_id", op: "gt", value: after }],
      sort: { field: "_id", direction: "asc" },
      limit: size,
      fields: ["sendId"],
    });
    return events;
  }

  /** Drops the whole history of the sends. */
  async deleteBySends(sendIds: string[]): Promise<void> {
    for (const ids of chunksOf(sendIds, MAX_SENDS_PER_CALL)) {
      await this.stream.purge({
        filter: [{ field: "sendId", op: "in", value: ids }],
      });
    }
  }

  /** Drops every event of the workspace. */
  async deleteAll(): Promise<void> {
    await this.stream.purge({
      filter: [{ field: "sendId", op: "ne", value: null }],
    });
  }
}
