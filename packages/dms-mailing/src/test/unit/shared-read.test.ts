import { expect } from "chai";
import { sharedRead } from "../../shared-read";

describe("[unit] shared read", () => {
  it("runs one read for equal calls made together, and keeps other keys separate", async () => {
    let calls = 0;
    const read = sharedRead(async (key: string) => {
      calls++;
      return `${key}:${calls}`;
    });
    expect(await Promise.all([read("a"), read("a"), read("b")])).to.deep.equal([
      "a:1",
      "a:1",
      "b:2",
    ]);
    expect(calls).to.equal(2);
  });

  it("reads again for a request made while a read runs or after it answered", async () => {
    let stored = 1;
    const started = Promise.withResolvers<void>();
    const held = Promise.withResolvers<void>();
    const read = sharedRead(async () => {
      const found = stored;
      started.resolve();
      await held.promise;
      return found;
    });
    const before = read();
    await started.promise;
    stored = 2;
    const during = read();
    held.resolve();
    expect(await Promise.all([before, during])).to.deep.equal([1, 2]);
    stored = 3;
    expect(await read()).to.equal(3);
  });

  it("fails every request that shared a failed read, and reads again for the next", async () => {
    let isDown = true;
    const read = sharedRead(async (key: string) => {
      if (isDown) throw new Error("store down");
      return key;
    });
    const refusals = await Promise.allSettled([read("a"), read("a")]);
    expect(refusals.map((refusal) => refusal.status)).to.deep.equal([
      "rejected",
      "rejected",
    ]);
    isDown = false;
    expect(await read("a")).to.equal("a");
  });
});
