import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { expect } from "chai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { ApplyEventRetention } from "@antelopejs/interface-event-store";
import { GetClient } from "@antelopejs/interface-mongodb";
import { emailEventTrigger } from "../../automation/email-event-trigger";
import { clearTriggerSubscriptions } from "../../automation/emitter";
import { clearErasedDetails } from "../../crons/retention";
import { SendEventModel, SendModel, SuppressionModel } from "../../db";
import {
  pseudonymiseDeletedUser,
  pseudonymOf,
} from "../../hooks/user-deletion";
import { RANK, recordEmailEvent } from "../../services/events";
import { sendDetail } from "../../services/send-detail";
import { getSettings, saveSettings } from "../../services/settings";
import { findSuppression } from "../../services/suppressions";
import { SHARED_MODULE_SOURCES } from "../antelope-modules";
import { checkedRow } from "../helpers/checked";
import { insertSend, sendRow } from "../helpers/rows";
import { storedEvents } from "../helpers/send-events";
import { MONGO_DATABASE, testDatabase } from "../helpers/test-database";

const DAY_MS = 86_400_000;
const LATER_MS = 20;

interface Fixture {
  tenantId: string;
  sends: SendModel;
  events: SendEventModel;
}

function fixture(): Fixture {
  const tenantId = randomUUID();
  return {
    tenantId,
    sends: GetModel(SendModel, tenantId),
    events: new SendEventModel(tenantId),
  };
}

function seed({ sends }: Fixture): Promise<string> {
  return insertSend(sends, sendRow({ providerMessageId: randomUUID() }));
}

describe("[integration] event retention of each workspace", () => {
  async function seedAged(days: number): Promise<Fixture & { id: string }> {
    const f = fixture();
    const settings = await getSettings(f.tenantId);
    await saveSettings(f.tenantId, { ...settings, logRetentionDays: days });
    const id = await seed(f);
    await f.events.stream.append(
      [5, 20, 60].map((age) => ({
        sendId: id,
        type: "opened" as const,
        at: new Date(Date.now() - age * DAY_MS),
        json_details: JSON.stringify({ age }),
      })),
    );
    return { ...f, id };
  }

  async function agesOf({ events, id }: Fixture & { id: string }) {
    return (await events.getBySend(id)).map((event) => event.json_details);
  }

  it("keeps the events each workspace's own setting keeps, as it is set now", async () => {
    const short = await seedAged(10);
    const long = await seedAged(30);
    const forever = await seedAged(0);

    await ApplyEventRetention();

    expect(await agesOf(short)).to.deep.equal(['{"age":5}']);
    expect(await agesOf(long)).to.deep.equal(['{"age":20}', '{"age":5}']);
    expect(await agesOf(forever)).to.have.length(3);

    const settings = await getSettings(long.tenantId);
    await saveSettings(long.tenantId, { ...settings, logRetentionDays: 10 });
    await ApplyEventRetention();
    expect(await agesOf(long)).to.deep.equal(['{"age":5}']);
  });
});

describe("[integration] opening one send", () => {
  const OTHER_EVENTS = 300;
  const MAX_DOCUMENTS_READ = 5;
  const PROFILE_OFF = 0;
  const PROFILE_ALL = 2;

  it("reads that send's events, not the workspace's whole history", async function () {
    if (testDatabase.source !== SHARED_MODULE_SOURCES.mongodb) this.skip();
    const f = fixture();
    const id = await seed(f);
    const others = Array.from({ length: OTHER_EVENTS }, () => randomUUID());
    await f.events.stream.append(
      [id, ...others].map((sendId) => ({
        sendId,
        type: "opened" as const,
        at: new Date(),
        json_details: "{}",
      })),
    );
    const database = (await GetClient()).db(MONGO_DATABASE);
    await database.command({ profile: PROFILE_ALL });
    const detail = await sendDetail(f.tenantId, id).finally(() =>
      database.command({ profile: PROFILE_OFF }),
    );
    const reads = await database
      .collection<{ ns: string; docsExamined: number }>("system.profile")
      .find({ ns: /mailing_send_events$/ })
      .toArray();
    await database.dropCollection("system.profile");

    expect(detail?.events.map((event) => event.sendId)).to.deep.equal([id]);
    expect(reads).to.not.deep.equal([]);
    const documents = reads.reduce((sum, read) => sum + read.docsExamined, 0);
    expect(documents).to.be.at.most(MAX_DOCUMENTS_READ);
  });
});

describe("[integration] events of an erased recipient", () => {
  it("stores no event for one, and blanks one written during the erasure", async () => {
    const f = fixture();
    const id = await seed(f);
    const other = await seed(f);
    const foreign = await insertSend(
      f.sends,
      sendRow({ recipientEmail: "anon-42@pseudonymised.invalid" }),
    );
    const personal = JSON.stringify({ userAgent: "Mozilla/5.0" });
    const event = { type: "opened" as const, json_details: personal };
    const messageId = checkedRow((await f.sends.get(id))?.providerMessageId);
    const { recipientEmail } = checkedRow(await f.sends.get(id));
    await f.sends.pseudonymise(id, {
      email: recipientEmail,
      replacement: pseudonymOf("member"),
    });

    expect(
      await recordEmailEvent(f.tenantId, {
        messageId,
        provider: "fixture",
        type: "opened",
        details: { userAgent: "Mozilla/5.0" },
      }),
    ).to.equal(false);
    expect(
      await f.events.insertForActiveSend({ ...event, sendId: id }),
    ).to.equal(false);
    expect(await f.events.getBySend(id)).to.deep.equal([]);

    const at = new Date();
    await f.events.stream.append([
      { ...event, at, sendId: id },
      { ...event, at, sendId: other },
      { ...event, at, sendId: foreign },
    ]);
    await clearErasedDetails(f.tenantId);

    const detailsOf = async (sendId: string) =>
      (await storedEvents(f.events, sendId, 1)).map((row) => row.json_details);
    expect(await detailsOf(id)).to.deep.equal(["{}"]);
    expect(await detailsOf(other)).to.deep.equal([personal]);
    expect(await detailsOf(foreign)).to.deep.equal([personal]);
  });
});

describe("[integration] a bounce handled while its recipient is erased", () => {
  it("leaves the address stopped and named nowhere, whichever writes last", async () => {
    const f = fixture();
    const email = `raced-${randomUUID()}@example.test`;
    const messageId = randomUUID();
    await insertSend(
      f.sends,
      sendRow({ recipientEmail: email, providerMessageId: messageId }),
    );
    const suppressions = GetModel(SuppressionModel, f.tenantId);
    const add = mock.method(
      SuppressionModel.prototype,
      "add",
      async (...args: Parameters<SuppressionModel["add"]>) => {
        add.mock.restore();
        await pseudonymiseDeletedUser({
          userId: "raced",
          email,
          tenantIds: [f.tenantId],
          reason: "self",
        });
        return suppressions.add(...args);
      },
    );
    try {
      await recordEmailEvent(f.tenantId, {
        messageId,
        provider: "fixture",
        type: "bounced",
        details: { bounceType: "hard", reason: `550 <${email}> unknown` },
      });
    } finally {
      add.mock.restore();
    }
    const [entry, ...others] = await suppressions.table.run();
    expect(others).to.deep.equal([]);
    expect(entry).to.deep.include({
      email: pseudonymOf("raced"),
      reason: "hard_bounce",
      detail: "",
    });
    expect(await findSuppression(f.tenantId, email)).to.not.equal(null);
  });
});

describe("[integration] a repeat among a send's events", () => {
  const at = new Date("2020-01-02T03:04:05.678Z");
  const opened = (eventId: string, date?: Date) => ({
    provider: "fixture",
    type: "opened" as const,
    at: date,
    details: { eventId },
  });

  it("recognises an event stored under another id, with a date or without", async () => {
    const f = fixture();
    const id = await seed(f);
    const { providerMessageId } = checkedRow(await f.sends.get(id));
    const messageId = checkedRow(providerMessageId);
    await f.events.stream.append(
      ["old", "older"].map((eventId) => ({
        sendId: id,
        type: "opened" as const,
        at,
        json_details: JSON.stringify({ eventId }),
      })),
    );
    const deliver = (event: ReturnType<typeof opened>) =>
      recordEmailEvent(f.tenantId, { messageId, ...event });
    expect(await deliver(opened("old", at))).to.equal(false);
    expect(await deliver(opened("older"))).to.equal(false);
    expect(await deliver(opened("new", at))).to.equal(true);
    expect(checkedRow(await f.sends.get(id)).opens).to.equal(1);
  });

  it("does not read the whole history for a dated one", async () => {
    const f = fixture();
    const id = await seed(f);
    const { providerMessageId } = checkedRow(await f.sends.get(id));
    const history = mock.method(SendEventModel.prototype, "getBySend");
    try {
      const isCounted = await recordEmailEvent(f.tenantId, {
        messageId: checkedRow(providerMessageId),
        ...opened("fresh", at),
      });
      expect(isCounted).to.equal(true);
      expect(history.mock.callCount()).to.equal(0);
    } finally {
      history.mock.restore();
    }
  });
});

describe("[integration] a webhook delivered again", () => {
  const AT = new Date("2020-01-02T03:04:05.678Z");
  const DELIVERIES = {
    "an id and a date": { at: AT, details: { eventId: "evt-1" } },
    "an id alone": { details: { eventId: "evt-1" } },
    "a date alone": { at: AT, details: { url: "https://example.test" } },
  };

  for (const [carried, delivery] of Object.entries(DELIVERIES)) {
    it(`is stored, counted and announced once with ${carried}, before the store shows the first and at the same time`, async () => {
      const f = fixture();
      const deliver = async (id: string) =>
        recordEmailEvent(f.tenantId, {
          messageId: checkedRow((await f.sends.get(id))?.providerMessageId),
          provider: "fixture",
          type: "opened",
          ...delivery,
        });
      const [inTurn, together] = [await seed(f), await seed(f)];
      const announced: string[] = [];
      await emailEventTrigger.activate({ tenantId: f.tenantId }, (payload) => {
        announced.push(payload.sendId);
      });
      const unread = (["getBySend", "listStoredAs"] as const).map((read) =>
        mock.method(SendEventModel.prototype, read, async () => []),
      );
      await delay(LATER_MS);
      try {
        await deliver(inTurn);
        await delay(LATER_MS);
        await deliver(inTurn);
        await Promise.all([deliver(together), deliver(together)]);
      } finally {
        for (const read of unread) read.mock.restore();
        clearTriggerSubscriptions();
      }
      expect(announced).to.have.members([inTurn, together]);
      for (const id of [inTurn, together]) {
        const { createdAt, opens } = checkedRow(await f.sends.get(id));
        expect(opens).to.equal(1);
        const sentAt = new Date(createdAt.getTime() + RANK.opened);
        const stored = await storedEvents(f.events, id, 1);
        expect(stored.map((event) => event.at)).to.deep.equal([
          "at" in delivery ? delivery.at : sentAt,
        ]);
      }
      expect(await deliver(inTurn)).to.equal(false);
    });
  }

  it("is counted and announced once, and stored by the retry, when the event store refused the first", async () => {
    const f = fixture();
    const id = await seed(f);
    const { providerMessageId, recipientEmail } = checkedRow(
      await f.sends.get(id),
    );
    const announced: string[] = [];
    await emailEventTrigger.activate({ tenantId: f.tenantId }, (payload) => {
      announced.push(payload.type);
    });
    for (const type of ["opened", "bounced"] as const) {
      const deliver = () =>
        recordEmailEvent(f.tenantId, {
          messageId: checkedRow(providerMessageId),
          provider: "fixture",
          type,
          at: AT,
        });
      const refused = mock.method(
        SendEventModel.prototype,
        "insertForActiveSend",
        () => Promise.reject(new Error("event store down")),
      );
      const failure = await deliver().catch((error: unknown) => error);
      refused.mock.restore();
      expect(failure).to.have.property("message", "event store down");
      await deliver();
    }
    clearTriggerSubscriptions();

    expect(announced).to.deep.equal(["opened", "bounced"]);
    expect((await f.sends.get(id))?.opens).to.equal(1);
    const stored = await storedEvents(f.events, id, 2);
    expect(stored.map((event) => event.type)).to.have.members([
      "opened",
      "bounced",
    ]);
    expect(await findSuppression(f.tenantId, recipientEmail)).to.include({
      reason: "hard_bounce",
    });
  });
});
