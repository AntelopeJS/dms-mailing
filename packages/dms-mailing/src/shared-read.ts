import { setTimeout as delay } from "node:timers/promises";

const SHARING_WINDOW_MS = 5;

/**
 * Runs `read` once for the callers who give it equal arguments, compared as
 * JSON, within a few milliseconds, such as the cards of a page. The read
 * starts after the last of them asked, and neither its answer nor its failure
 * is kept: nobody gets an answer older than their request. They all get the
 * same answer, which none of them may change.
 */
export function sharedRead<Asked extends unknown[], Found>(
  read: (...asked: Asked) => Promise<Found>,
): (...asked: Asked) => Promise<Found> {
  const open = new Map<string, Promise<Found>>();
  return (...asked) => {
    const key = JSON.stringify(asked);
    const joined = open.get(key);
    if (joined) return joined;
    const found = delay(SHARING_WINDOW_MS).then(() => {
      open.delete(key);
      return read(...asked);
    });
    open.set(key, found);
    return found;
  };
}
