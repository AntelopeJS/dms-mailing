/** The items in order, `size` at a time. */
export function* chunksOf<T>(
  items: readonly T[],
  size: number,
): Generator<T[]> {
  for (let start = 0; start < items.length; start += size)
    yield items.slice(start, start + size);
}

/** What `run` answers for each item, in order, with at most `size` running at once. */
export async function mapInChunks<T, Result>(
  items: readonly T[],
  size: number,
  run: (item: T) => Promise<Result>,
): Promise<Result[]> {
  const results: Result[] = [];
  for (const chunk of chunksOf(items, size))
    results.push(...(await Promise.all(chunk.map(run))));
  return results;
}
