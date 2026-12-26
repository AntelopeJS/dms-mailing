import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { type MailingSuppression, SendModel, SuppressionModel } from "../../db";
import {
  pseudonymiseDeletedUser,
  pseudonymOf,
} from "../../hooks/user-deletion";
import { recordEmailEvent } from "../../services/events";
import {
  liftSuppression,
  mergeSuppressionTwins,
  suppressAddress,
  suppressionsOf,
} from "../../services/suppressions";
import { insertSend, releasedSuppressionIdOf, sendRow } from "../helpers/rows";

const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const AFTER = new Date("2026-02-01T00:00:00.000Z");

const newAddress = () => `listed-${randomUUID()}@example.test`;

const listOf = (tenantId: string) => GetModel(SuppressionModel, tenantId).table;

/** The entry as a backend on release 0.16 writes it. */
async function addAsReleased(
  tenantId: string,
  email: string,
  fields: Partial<MailingSuppression> = {},
): Promise<string> {
  const _id = releasedSuppressionIdOf(email);
  await listOf(tenantId)
    .insert({ _id, email, reason: "manual", createdAt: BEFORE, ...fields })
    .run();
  return _id;
}

/** Whether a backend on release 0.16 finds the entry it lifts or erases. */
const isFoundAsReleased = async (tenantId: string, email: string) =>
  Boolean(await listOf(tenantId).get(releasedSuppressionIdOf(email)).run());

const reasonOf = async (tenantId: string, email: string) =>
  (await suppressionsOf(tenantId, [email])).get(email)?.reason;

const eraseAccountOf = (tenantId: string, email: string) =>
  pseudonymiseDeletedUser({
    userId: email,
    email,
    tenantIds: [tenantId],
    reason: "self",
  });

/** A hard bounce or a complaint the provider reports on a send to `email`. */
async function report(
  tenantId: string,
  email: string,
  type: "bounced" | "spam",
): Promise<void> {
  const messageId = randomUUID();
  await insertSend(
    GetModel(SendModel, tenantId),
    sendRow({ recipientEmail: email, providerMessageId: messageId }),
  );
  await recordEmailEvent(tenantId, {
    messageId,
    provider: "fixture",
    type,
    details: { bounceType: "hard", reason: `550 <${email}> unknown` },
  });
}

describe("[integration] one address on the lists of several workspaces", () => {
  it("lists it in each, for a bounce, a complaint and an entry by hand", async () => {
    const [bounced, complained, manual] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    const email = newAddress();
    await report(bounced, email, "bounced");
    await report(complained, email, "spam");
    expect(await suppressAddress(manual, { email, reason: "manual" })).to.equal(
      true,
    );

    expect(await reasonOf(bounced, email)).to.equal("hard_bounce");
    expect(await reasonOf(complained, email)).to.equal("complaint");
    expect(await reasonOf(manual, email)).to.equal("manual");
    expect(await reasonOf(randomUUID(), email)).to.equal(undefined);
  });

  for (const isStoredBefore of [false, true])
    it(`erases and lifts it in one without a change in another${isStoredBefore ? ", when the other's entry is from release 0.16" : ""}`, async () => {
      const [kept, changed] = [randomUUID(), randomUUID()];
      const email = newAddress();
      if (isStoredBefore) await addAsReleased(kept, email, { detail: "Asked" });
      else
        await suppressAddress(kept, {
          email,
          reason: "manual",
          detail: "Asked",
        });
      const before = await listOf(kept).run();

      await report(changed, email, "spam");
      await eraseAccountOf(changed, email);
      const [erased] = await listOf(changed).run();
      expect(erased).to.include({
        email: pseudonymOf(email),
        reason: "complaint",
      });
      expect(await listOf(kept).run()).to.deep.equal(before);

      const lifted = await liftSuppression(changed, { email }, "someone");
      expect(lifted.removed).to.equal(true);
      expect(await reasonOf(changed, email)).to.equal(undefined);
      expect(await listOf(kept).run()).to.deep.equal(before);
    });
});

describe("[integration] a suppression entry stored by release 0.16", () => {
  it("goes on stopping sends after repeated starts, is not listed twice, and is found by a backend on that release", async () => {
    const tenantId = randomUUID();
    const [named, erased] = [newAddress(), newAddress()];
    await addAsReleased(tenantId, named, { reason: "hard_bounce" });
    await addAsReleased(tenantId, erased, { reason: "complaint" });
    await eraseAccountOf(tenantId, erased);
    const stored = await listOf(tenantId).orderBy("_id").run();
    expect(JSON.stringify(stored)).to.not.contain(erased);

    await mergeSuppressionTwins(tenantId);
    await mergeSuppressionTwins(tenantId);

    for (const email of [named, erased]) {
      expect(
        await suppressAddress(tenantId, { email, reason: "manual" }),
      ).to.equal(false);
      expect(await isFoundAsReleased(tenantId, email)).to.equal(true);
    }
    expect(await reasonOf(tenantId, named)).to.equal("hard_bounce");
    expect(await reasonOf(tenantId, erased)).to.equal("complaint");
    expect(await listOf(tenantId).orderBy("_id").run()).to.deep.equal(stored);
  });

  it("is lifted by its address and by its id", async () => {
    const tenantId = randomUUID();
    const [byAddress, byId] = [newAddress(), newAddress()];
    await addAsReleased(tenantId, byAddress);
    const id = await addAsReleased(tenantId, byId);
    await eraseAccountOf(tenantId, byId);

    await liftSuppression(tenantId, { email: byAddress }, "someone");
    await liftSuppression(tenantId, { id }, "someone");

    expect(await listOf(tenantId).run()).to.deep.equal([]);
  });
});

describe("[integration] an address listed again by a backend on release 0.16", () => {
  async function twins(at: Date, options: { isErased?: boolean } = {}) {
    const tenantId = randomUUID();
    const email = newAddress();
    await suppressAddress(tenantId, {
      email,
      reason: "complaint",
      sendId: "send",
      detail: `<${email}> complained`,
    });
    if (options.isErased) await eraseAccountOf(tenantId, email);
    const [own] = await listOf(tenantId).run();
    await listOf(tenantId).get(own._id).update({ createdAt: at }).run();
    await addAsReleased(tenantId, email, { createdAt: new Date("2026-01-15") });
    return { tenantId, email, ownId: own._id };
  }

  for (const [at, first] of [
    [BEFORE, "complaint"],
    [AFTER, "manual"],
  ] as const)
    it(`keeps one entry that both releases read, with the first reason (${first})`, async () => {
      const { tenantId, email } = await twins(at);
      expect(await reasonOf(tenantId, email)).to.equal(first);

      await mergeSuppressionTwins(tenantId);
      const merged = await listOf(tenantId).run();
      await mergeSuppressionTwins(tenantId);

      expect(await listOf(tenantId).run()).to.deep.equal(merged);
      expect(merged).to.have.length(1);
      expect(merged[0]).to.include({
        _id: releasedSuppressionIdOf(email),
        email,
        reason: first,
      });
      expect(await reasonOf(tenantId, email)).to.equal(first);
    });

  it("ends the merge an earlier start left half done, without a moment when the address is free", async () => {
    const { tenantId, email } = await twins(BEFORE);
    const update = mock.method(
      SuppressionModel.prototype,
      "update",
      async (id: string, patch: Partial<MailingSuppression>) => {
        await listOf(tenantId).get(id).update(patch).run();
        throw new Error("The backend stopped");
      },
    );
    try {
      await mergeSuppressionTwins(tenantId);
      expect.fail("The merge was not interrupted");
    } catch (error) {
      expect(String(error)).to.contain("The backend stopped");
    } finally {
      update.mock.restore();
    }
    expect(await listOf(tenantId).run()).to.have.length(2);
    expect(await reasonOf(tenantId, email)).to.equal("complaint");
    expect(await isFoundAsReleased(tenantId, email)).to.equal(true);

    await mergeSuppressionTwins(tenantId);

    expect(await listOf(tenantId).run()).to.have.length(1);
    expect(await reasonOf(tenantId, email)).to.equal("complaint");
    expect(await isFoundAsReleased(tenantId, email)).to.equal(true);
  });

  it("merges the pseudonymised entry of a deleted account, whose address nothing tells", async () => {
    const { tenantId, email } = await twins(BEFORE, { isErased: true });
    await eraseAccountOf(tenantId, email);

    await mergeSuppressionTwins(tenantId);

    const list = await listOf(tenantId).run();
    expect(list).to.have.length(1);
    expect(JSON.stringify(list)).to.not.contain(email);
    expect(await reasonOf(tenantId, email)).to.equal("complaint");
  });

  it("lets a lift win over a merge, whichever of the two entries is lifted", async () => {
    for (const pick of ["own", "released"] as const) {
      const { tenantId, email, ownId } = await twins(BEFORE);
      const id = pick === "own" ? ownId : releasedSuppressionIdOf(email);
      const get = mock.method(
        SuppressionModel.prototype,
        "update",
        async (_id: string, patch: Partial<MailingSuppression>) => {
          get.mock.restore();
          await liftSuppression(tenantId, { id }, "someone");
          return GetModel(SuppressionModel, tenantId).update(_id, patch);
        },
      );
      await mergeSuppressionTwins(tenantId);
      expect(await listOf(tenantId).run()).to.deep.equal([]);
    }
  });
});
