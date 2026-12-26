import { expect } from "chai";
import { batchedRead } from "../../batched-read";

describe("[unit] batched read", () => {
  it("reads the keys of one turn at once, each a single time, and a later key on its own", async () => {
    const reads: string[][] = [];
    const lengthOf = batchedRead(async (keys) => {
      reads.push(keys);
      return new Map(keys.map((key) => [key, key.length]));
    });
    const ask = async (key: string) => (await lengthOf(key)).get(key);
    expect(await Promise.all(["a", "bb", "a"].map(ask))).to.deep.equal([
      1, 2, 1,
    ]);
    expect(await ask("ccc")).to.equal(3);
    expect(reads).to.deep.equal([["a", "bb"], ["ccc"]]);
  });

  it("reads again after a read that failed", async () => {
    let isDown = true;
    const read = batchedRead(async (keys) => {
      if (isDown) throw new Error("store down");
      return keys;
    });
    const refusals = await Promise.allSettled([read("a"), read("b")]);
    expect(refusals.map((refusal) => refusal.status)).to.deep.equal([
      "rejected",
      "rejected",
    ]);
    isDown = false;
    expect(await read("a")).to.deep.equal(["a"]);
  });
});
