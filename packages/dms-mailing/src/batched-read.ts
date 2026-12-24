import { setImmediate as nextTurn } from "node:timers/promises";

interface Batch<Found> {
  keys: Set<string>;
  found: Promise<Found>;
}

/**
 * Reads the keys asked for in the same turn of the event loop at once, such
 * as one per row of a page. Each caller gets what the whole read found, and
 * looks its own key up in it.
 */
export function batchedRead<Found>(
  read: (keys: string[]) => Promise<Found>,
): (key: string) => Promise<Found> {
  let batch: Batch<Found> | undefined;
  const open = (): Batch<Found> => {
    const keys = new Set<string>();
    const found = nextTurn().then(() => {
      batch = undefined;
      return read([...keys]);
    });
    return { keys, found };
  };
  return (key) => {
    batch ??= open();
    batch.keys.add(key);
    return batch.found;
  };
}
