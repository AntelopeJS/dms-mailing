/**
 * Runs the tasks given under one key one after the other, in the order they
 * came, whether the one before succeeded or failed. Tasks of other keys do not
 * wait. It orders the tasks of this process only.
 */
export function keyedQueue(): <Done>(
  key: string,
  task: () => Promise<Done>,
) => Promise<Done> {
  const last = new Map<string, Promise<void>>();
  return (key, task) => {
    const run = (last.get(key) ?? Promise.resolve()).then(task);
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    last.set(key, settled);
    void settled.then(() => {
      if (last.get(key) === settled) last.delete(key);
    });
    return run;
  };
}
