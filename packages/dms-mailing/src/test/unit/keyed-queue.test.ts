import { expect } from "chai";
import { keyedQueue } from "../../keyed-queue";

describe("[unit] keyed queue", () => {
  it("runs the tasks of a key in turn, past one that failed, and those of another key meanwhile", async () => {
    const inQueue = keyedQueue();
    const steps: string[] = [];
    const blocked = Promise.withResolvers<void>();
    const failed = inQueue("a", async () => {
      await blocked.promise;
      steps.push("a1");
      throw new Error("store down");
    }).catch(() => "failed");
    const next = inQueue("a", async () => steps.push("a2"));
    await inQueue("b", async () => steps.push("b1"));
    blocked.resolve();
    expect(await failed).to.equal("failed");
    await next;
    expect(steps).to.deep.equal(["b1", "a1", "a2"]);
  });
});
