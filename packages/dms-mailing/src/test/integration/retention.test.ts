import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { expect } from "chai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { AtomicMutationQuery } from "@antelopejs/interface-database/atomic";
import { ApplyEventRetention } from "@antelopejs/interface-event-store";
import {
  purgeInPages,
  purgeOrphanEvents,
  purgeSends,
} from "../../crons/retention";
import {
  type MailingSend,
  type RetirableSend,
  SendEventModel,
  SendModel,
} from "../../db";
import { recordEmailEvent } from "../../services/events";
import { checkedRow } from "../helpers/checked";
import { insertSend } from "../helpers/rows";
import { allEvents } from "../helpers/send-events";

const OLD = new Date("2020-01-01T00:00:00Z");
const CUTOFF = new Date("2021-01-01T00:00:00Z");
const PAGE_SIZE = 2;
const MAX_ROWS = 10;
const AT_ONCE = 40;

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

async function seed(
  f: Fixture,
  changes: Partial<MailingSend> = {},
): Promise<string> {
  const id = await insertSend(f.sends, {
    templateId: "template",
    templateSlug: "retention",
    locale: "en",
    requestedLocale: "",
    templateVersion: 1,
    recipientEmail: "retention@example.test",
    status: "delivered",
    stage: "delivered",
    providerMessageId: randomUUID(),
    latencyMs: 1,
    json_variables: "{}",
    opens: 0,
    clicks: 0,
    isTest: true,
  });
  await f.sends.table
    .get(id)
    .update({ createdAt: OLD, ...changes })
    .run();
  await f.events.stream.append([
    { sendId: id, type: "delivered", at: OLD, json_details: "{}" },
  ]);
  return id;
}

async function sweep(f: Fixture): Promise<number> {
  const { purged } = await purgeInPages(
    {
      loadPage: (size) => f.sends.listOlderThan(CUTOFF, size),
      purgePage: (page) => purgeSends(f.tenantId, page),
    },
    { pageSize: PAGE_SIZE, maxRows: MAX_ROWS },
  );
  return purged;
}

/** The send as a sweep lists it, before anything else happens to it. */
async function listed(f: Fixture, sendId: string): Promise<RetirableSend> {
  const candidates = await f.sends.listOlderThan(CUTOFF, MAX_ROWS);
  return checkedRow(candidates.find((send) => send._id === sendId));
}

/** Whether `value` is callable, as the `run` method read off the prototype is. */
function isRun(value: unknown): value is AtomicMutationQuery["run"] {
  return typeof value === "function";
}

async function loseAcknowledgement(
  action: () => Promise<void>,
): Promise<number> {
  const original: unknown = Object.getOwnPropertyDescriptor(
    AtomicMutationQuery.prototype,
    "run",
  )?.value;
  if (!isRun(original)) {
    throw new TypeError("AtomicMutationQuery has no run method");
  }
  let calls = 0;
  const run = mock.method(AtomicMutationQuery.prototype, "run");
  run.mock.mockImplementation(async function (this: AtomicMutationQuery) {
    calls++;
    await original.call(this);
    return "unknown";
  });
  try {
    await action().then(
      () => {
        throw new Error("expected unknown outcome failure");
      },
      (error: unknown) =>
        expect(error)
          .to.have.property("message")
          .that.includes("outcome is unknown; not retrying"),
    );
  } finally {
    run.mock.restore();
  }
  return calls;
}

describe("[integration] replay-safe Mongo retention sweeps", () => {
  it("initializes a fresh revision on every send", async () => {
    const f = fixture();
    const sourceId = await seed(f);
    const source = checkedRow(await f.sends.getSnapshot(sourceId));
    expect(source.revision).to.be.a("string");
    const first = await insertSend(f.sends, source);
    const second = await insertSend(f.sends, source);
    const firstSend = checkedRow(await f.sends.getSnapshot(first));
    const secondSend = await f.sends.getSnapshot(second);
    expect(new Set([sourceId, first, second]).size).to.equal(3);
    expect(firstSend.revision).to.be.a("string").and.not.equal(source.revision);
    expect(secondSend?.revision)
      .to.be.a("string")
      .and.not.equal(firstSend.revision);
    expect(firstSend.createdAt.getTime()).to.be.greaterThan(CUTOFF.getTime());
    expect(await f.sends.retire([source])).to.equal(1);
    expect((await f.sends.getSnapshot(sourceId))?.revision)
      .to.be.a("string")
      .and.not.equal(source.revision);
    expect(await sweep(f)).to.equal(1);
    expect(await f.sends.getAll()).to.have.length(2);
  });

  it("overlapping paged sweeps count each deleted send once", async () => {
    const f = fixture();
    const ids = await Promise.all(Array.from({ length: 5 }, () => seed(f)));
    const counts = await Promise.all([sweep(f), sweep(f)]);
    expect(counts[0] + counts[1]).to.equal(ids.length);
    expect(await f.sends.getAll()).to.deep.equal([]);
    await ApplyEventRetention();
    expect(await allEvents(f.events)).to.deep.equal([]);
    expect(await sweep(f)).to.equal(0);
  });

  it("preserves new, queued, cutoff-boundary and recently active sends and their events", async () => {
    const f = fixture();
    const changes: Partial<MailingSend>[] = [
      { createdAt: new Date() },
      { createdAt: CUTOFF },
      { status: "queued" },
      { lastEventAt: CUTOFF },
      { lastActivityAt: CUTOFF },
    ];
    const ids = await Promise.all(changes.map((change) => seed(f, change)));
    expect(await f.sends.listOlderThan(CUTOFF, MAX_ROWS)).to.deep.equal([]);
    expect(await sweep(f)).to.equal(0);
    expect(await f.sends.getAll()).to.have.length(ids.length);
    expect(await allEvents(f.events)).to.have.length(ids.length);
  });
});

describe("[integration] replay-safe Mongo retention against webhook activity", () => {
  it("rechecks stale candidates after a backdated webhook activates the send", async () => {
    const f = fixture();
    const id = await seed(f);
    const candidate = await listed(f, id);
    const send = checkedRow(await f.sends.get(id));
    expect(
      await recordEmailEvent(f.tenantId, {
        messageId: checkedRow(send.providerMessageId),
        provider: "fixture",
        type: "opened",
        at: OLD,
      }),
    ).to.equal(true);
    expect(await purgeSends(f.tenantId, [candidate])).to.equal(0);
    expect((await f.sends.get(id))?.opens).to.equal(1);
    expect(await f.events.getBySend(id)).to.have.length(2);
  });

  it("keeps a send sent again after it was listed, and deletes the rest of its page", async () => {
    const f = fixture();
    const [changed, ...rest] = await Promise.all(
      Array.from({ length: 3 }, () => seed(f)),
    );
    const page = await f.sends.listOlderThan(CUTOFF, MAX_ROWS);
    expect(page).to.have.length(3);
    expect(await f.sends.claimResolution(changed, "user")).to.equal(true);
    expect(await purgeSends(f.tenantId, page)).to.equal(rest.length);
    expect(await f.sends.listExistingIds([changed, ...rest])).to.deep.equal([
      changed,
    ]);
  });

  it("refuses an event that read its send before the retirement and writes after it", async () => {
    const f = fixture();
    const id = await seed(f);
    const read = checkedRow(await f.sends.get(id));
    expect(await f.sends.retire([await listed(f, id)])).to.equal(1);
    expect(
      await f.sends.recordActivity(read, {
        status: "opened",
        opens: 1,
        clicks: 0,
        lastEventAt: OLD,
      }),
    ).to.equal(false);
    expect((await f.sends.get(id))?.opens).to.equal(0);
  });

  it("serializes retirement against concurrent activity at the send document", async () => {
    const f = fixture();
    const id = await seed(f);
    const candidate = checkedRow(await f.sends.get(id));
    const [retired, accepted] = await Promise.all([
      f.sends.retire([candidate]),
      f.sends.recordActivity(candidate, {
        status: "opened",
        opens: 1,
        clicks: 0,
        lastEventAt: OLD,
      }),
    ]);
    expect(retired + Number(accepted)).to.equal(1);
    const send = await f.sends.get(id);
    expect(Number(send?.isRetiring === true)).to.equal(retired);
    expect(send?.opens).to.equal(Number(accepted));
  });

  it("retries known conflicts and counts every one of many opened webhooks at once", async () => {
    const f = fixture();
    const id = await seed(f);
    const send = checkedRow(await f.sends.get(id));
    const accepted = await Promise.all(
      Array.from({ length: AT_ONCE }, () =>
        recordEmailEvent(f.tenantId, {
          messageId: checkedRow(send.providerMessageId),
          provider: "fixture",
          type: "opened",
        }),
      ),
    );
    expect(accepted).to.deep.equal(accepted.map(() => true));
    expect((await f.sends.get(id))?.opens).to.equal(AT_ONCE);
    expect(await f.events.getBySend(id)).to.have.length(AT_ONCE + 1);
    expect(await sweep(f)).to.equal(0);
  });
});

describe("[integration] replay-safe Mongo retention with uncertain writes", () => {
  it("does not retry an uncertain webhook write or emit an unacknowledged event", async () => {
    const f = fixture();
    const id = await seed(f);
    const send = checkedRow(await f.sends.get(id));
    const calls = await loseAcknowledgement(async () => {
      await recordEmailEvent(f.tenantId, {
        messageId: checkedRow(send.providerMessageId),
        provider: "fixture",
        type: "opened",
      });
    });
    expect(calls).to.equal(1);
    expect((await f.sends.get(id))?.opens).to.equal(1);
    expect(await f.events.getBySend(id)).to.have.length(1);
  });

  it("does not delete on an uncertain retirement, and leaves it to the next sweep", async () => {
    const f = fixture();
    const id = await seed(f);
    mock.method(
      SendModel.prototype,
      "retire",
      async function (this: SendModel, page: RetirableSend[]) {
        await this.retire(page);
        throw new Error("connection lost");
      },
      { times: 1 },
    );
    await sweep(f).then(
      () => {
        throw new Error("expected a retirement failure");
      },
      (error: unknown) =>
        expect(error).to.have.property("message", "connection lost"),
    );
    expect((await f.sends.get(id))?.isRetiring).to.equal(true);
    expect(await f.events.getBySend(id)).to.have.length(1);
    expect(await sweep(f)).to.equal(1);
    expect(await f.sends.get(id)).to.equal(undefined);
    await ApplyEventRetention();
    expect(await f.events.getBySend(id)).to.deep.equal([]);
    expect(await sweep(f)).to.equal(0);
  });

  it("rejects a webhook after retirement and removes an already-paused writer's late event", async () => {
    const f = fixture();
    const id = await seed(f);
    const send = checkedRow(await f.sends.get(id));
    expect(await f.sends.retire([send])).to.equal(1);
    expect(
      await recordEmailEvent(f.tenantId, {
        messageId: checkedRow(send.providerMessageId),
        provider: "fixture",
        type: "opened",
      }),
    ).to.equal(false);
    expect(
      await f.events.insertForActiveSend({
        sendId: id,
        type: "opened",
        at: new Date(),
        json_details: "{}",
      }),
    ).to.equal(false);
    expect(await f.events.getBySend(id)).to.have.length(1);
    expect(await sweep(f)).to.equal(1);
    expect(
      await f.events.insertForActiveSend({
        sendId: id,
        type: "clicked",
        at: new Date(),
        json_details: "{}",
      }),
    ).to.equal(false);
    await ApplyEventRetention();
    expect(await f.events.getBySend(id)).to.deep.equal([]);
  });
});

describe("[integration] replay-safe Mongo retention cleanup failures and orphans", () => {
  it("retries parent deletion failures after marking", async () => {
    const f = fixture();
    const id = await seed(f);
    const deletion = mock.method(
      SendModel.prototype,
      "deleteRetired",
      async () => {
        throw new Error("delete unavailable");
      },
    );
    try {
      await sweep(f).then(
        () => {
          throw new Error("expected delete failure");
        },
        (error: unknown) =>
          expect(error).to.have.property("message", "delete unavailable"),
      );
    } finally {
      deletion.mock.restore();
    }
    expect((await f.sends.get(id))?.isRetiring).to.equal(true);
    expect(await sweep(f)).to.equal(1);
    expect(await sweep(f)).to.equal(0);
  });

  it("reconciles crash-orphaned events across pages without removing active history", async () => {
    const f = fixture();
    const active = await seed(f, { createdAt: new Date() });
    const retired = await seed(f);
    expect(await sweep(f)).to.equal(1);
    await f.events.stream.append(
      Array.from({ length: 5 }, (_value, index) => ({
        sendId: index === 0 ? retired : randomUUID(),
        type: "opened" as const,
        at: new Date(),
        json_details: "{}",
      })),
    );
    await Promise.all([
      purgeOrphanEvents(f.tenantId, PAGE_SIZE),
      purgeOrphanEvents(f.tenantId, PAGE_SIZE),
    ]);
    expect(await f.events.getBySend(active)).to.have.length(1);
    expect(await allEvents(f.events)).to.have.length(1);
    expect(await f.events.getBySend(retired)).to.deep.equal([]);
    await f.events.stream.append([
      {
        sendId: retired,
        type: "clicked",
        at: new Date(),
        json_details: "{}",
      },
    ]);
    await purgeOrphanEvents(f.tenantId, PAGE_SIZE);
    await purgeOrphanEvents(f.tenantId, PAGE_SIZE);
    expect(await f.events.getBySend(active)).to.have.length(1);
    expect(await allEvents(f.events)).to.have.length(1);
  });
});

describe("[integration] orphan pass in date order", () => {
  const NEXT_DAY = new Date("2021-01-02T00:00:00Z");
  const DAY_AFTER = new Date("2021-01-03T00:00:00Z");

  async function appendOrphans(
    f: Fixture,
    dates: Record<string, Date>,
  ): Promise<void> {
    await f.events.stream.append(
      Object.entries(dates).map(([name, at]) => ({
        _id: `${f.tenantId}-${name}`,
        sendId: randomUUID(),
        type: "opened" as const,
        at,
        json_details: "{}",
      })),
    );
  }

  it("drops the orphans that share one date across pages", async () => {
    const f = fixture();
    const active = await seed(f, { createdAt: new Date() });
    await appendOrphans(f, { a: CUTOFF, b: CUTOFF, c: CUTOFF, d: CUTOFF });

    await purgeOrphanEvents(f.tenantId, PAGE_SIZE);

    expect(
      (await allEvents(f.events)).map((event) => event.sendId),
    ).to.deep.equal([active]);
  });

  it("drops the orphans whose ids sort before those of the pages read", async () => {
    const f = fixture();
    const active = await seed(f, { createdAt: new Date() });
    await appendOrphans(f, { c: CUTOFF, b: NEXT_DAY, a: DAY_AFTER });

    await purgeOrphanEvents(f.tenantId, PAGE_SIZE);

    expect(
      (await allEvents(f.events)).map((event) => event.sendId),
    ).to.deep.equal([active]);
  });

  it("leaves the orphans dated before since to the event store", async () => {
    const f = fixture();
    await appendOrphans(f, { old: OLD, late: CUTOFF, later: NEXT_DAY });

    await purgeOrphanEvents(f.tenantId, PAGE_SIZE, CUTOFF);

    expect((await allEvents(f.events)).map((event) => event._id)).to.deep.equal(
      [`${f.tenantId}-old`],
    );
  });
});
