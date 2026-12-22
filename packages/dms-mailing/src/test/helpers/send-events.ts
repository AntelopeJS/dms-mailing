import { setTimeout as delay } from "node:timers/promises";
import type { MailingSendEvent, SendEventModel } from "../../db";

const POLL_MS = 100;
const MAX_POLLS = 50;

/** Every stored event of a workspace, oldest first. */
export async function allEvents(
  events: SendEventModel,
): Promise<MailingSendEvent[]> {
  const found: MailingSendEvent[] = [];
  for await (const page of events.stream.export()) found.push(...page);
  return found;
}

/**
 * The events of a send, read until there are `count` of them: an event store
 * may take a few seconds to show one. Fewer come back when they never show.
 */
export async function storedEvents(
  events: SendEventModel,
  sendId: string,
  count: number,
): Promise<MailingSendEvent[]> {
  let found = await events.getBySend(sendId);
  for (let poll = 0; found.length < count && poll < MAX_POLLS; poll++) {
    await delay(POLL_MS);
    found = await events.getBySend(sendId);
  }
  return found;
}
