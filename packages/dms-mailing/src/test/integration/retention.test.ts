import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { expect } from "chai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { AtomicMutationQuery } from "@antelopejs/interface-database/atomic";
import { ApplyEventRetention } from "@antelopejs/interface-event-store";
import { retentionPurgedTrigger } from "../../automation/retention-purged-trigger";
import { clearTriggerSubscriptions } from "../../automation/emitter";
import {
  purgeInPages,
  purgeOrphanEvents,
  purgeSends,
  purgeTenant,
} from "../../crons/retention";
import {
  type MailingSend,
  type RetirableSend,
  RetentionRunModel,
  retentionRunIdOf,
  SendEventModel,
  SendModel,
} from "../../db";
import { getSettings, saveSettings } from "../../services/settings";
import { capture } from "../helpers/automation";
import { recordEmailEvent } from "../../services/events";
import { checkedRow } from "../helpers/checked";
import { insertSend } from "../helpers/rows";
import { allEvents } from "../helpers/send-events";

const OLD = new Date("2020-01-01T00:00:00Z");
const CUTOFF = new Date("2021-01-01T00:00:00Z");
const PAGE_SIZE = 2;
const MAX_ROWS = 10;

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
    expect(await f.sends.retire(source)).to.equal(true);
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

  it("serializes retirement against concurrent activity at the send document", async () => {
    const f = fixture();
    const id = await seed(f);
    const candidate = checkedRow(await f.sends.get(id));
    const [retired, accepted] = await Promise.all([
      f.sends.retire(candidate),
      f.sends.recordActivity(candidate, {
        status: "opened",
        opens: 1,
        clicks: 0,
        lastEventAt: OLD,
      }),
    ]);
    expect(Number(retired) + Number(accepted)).to.equal(1);
    const send = await f.sends.get(id);
    expect(send?.isRetiring === true).to.equal(retired);
    expect(send?.opens).to.equal(Number(accepted));
  });

  it("retries known conflicts and counts both concurrent opened webhooks", async () => {
    const f = fixture();
    const id = await seed(f);
    const send = checkedRow(await f.sends.get(id));
    const accepted = await Promise.all(
      Array.from({ length: 2 }, () =>
        recordEmailEvent(f.tenantId, {
          messageId: checkedRow(send.providerMessageId),
          provider: "fixture",
          type: "opened",
        }),
      ),
    );
    expect(accepted).to.deep.equal([true, true]);
    expect((await f.sends.get(id))?.opens).to.equal(2);
    expect(await f.events.getBySend(id)).to.have.length(3);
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
    expect(
      await loseAcknowledgement(async () => {
        await sweep(f);
      }),
    ).to.equal(1);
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
    expect(await f.sends.retire(send)).to.equal(true);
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

describe("[integration] one retention claimant per workspace and night", () => {
  const NOW = new Date("2026-11-20T03:15:00.000Z");
  const DAY_MS = 86_400_000;

  afterEach(() => {
    clearTriggerSubscriptions();
  });

  async function retainedFixture(days: number | null): Promise<Fixture> {
    const f = fixture();
    if (days !== null) {
      const settings = await getSettings(f.tenantId);
      await saveSettings(f.tenantId, { ...settings, logRetentionDays: days });
    }
    return f;
  }

  it("purges a workspace once when two instances run the night together, and fires once with the total", async () => {
    const f = await retainedFixture(30);
    await Promise.all(Array.from({ length: 3 }, () => seed(f)));
    const { received } = await capture(retentionPurgedTrigger, {});

    const counts = await Promise.all([
      purgeTenant(f.tenantId, NOW),
      purgeTenant(f.tenantId, NOW),
    ]);

    expect(counts.toSorted((left, right) => left - right)).to.deep.equal([
      0, 3,
    ]);
    expect(received).to.have.length(1);
    expect(received[0]).to.deep.include({
      tenantId: f.tenantId,
      purged: 3,
      capped: false,
      retentionDays: 30,
      runDay: "2026-11-20",
      deliveryId: `${f.tenantId}:retention:2026-11-20`,
    });
    expect(await f.sends.getAll()).to.deep.equal([]);
  });

  it("does not run a workspace again the same day, and runs it the next day", async () => {
    const f = await retainedFixture(30);
    await purgeTenant(f.tenantId, NOW);
    await seed(f);
    const { received } = await capture(retentionPurgedTrigger, {});

    expect(await purgeTenant(f.tenantId, NOW)).to.equal(0);
    expect(await f.sends.getAll()).to.have.length(1);
    expect(
      await purgeTenant(f.tenantId, new Date(NOW.getTime() + DAY_MS)),
    ).to.equal(1);
    expect(received.map((payload) => payload.runDay)).to.deep.equal([
      "2026-11-21",
    ]);
  });

  it("fires nothing for a night that deleted nothing", async () => {
    const f = await retainedFixture(30);
    const { received } = await capture(retentionPurgedTrigger, {});

    expect(await purgeTenant(f.tenantId, NOW)).to.equal(0);

    expect(received).to.deep.equal([]);
    expect(
      await GetModel(RetentionRunModel, f.tenantId).get(
        retentionRunIdOf(f.tenantId, "2026-11-20"),
      ),
    ).to.have.property("purged", 0);
  });

  it("claims each workspace's night apart: one workspace's claim does not refuse another's", async () => {
    const first = await retainedFixture(30);
    const second = await retainedFixture(30);
    await seed(second);

    await purgeTenant(first.tenantId, NOW);

    expect(await purgeTenant(second.tenantId, NOW)).to.equal(1);
  });

  it("skips a workspace without a retention setting without claiming it", async () => {
    const f = await retainedFixture(null);
    await seed(f);

    expect(await purgeTenant(f.tenantId, NOW)).to.equal(0);

    expect(
      await GetModel(RetentionRunModel, f.tenantId).getAll(),
    ).to.deep.equal([]);
    expect(await f.sends.getAll()).to.have.length(1);
  });

  it("drops the claims older than 30 days and keeps the recent ones", async () => {
    const f = await retainedFixture(30);
    const runs = GetModel(RetentionRunModel, f.tenantId);
    await runs.insert(
      ["2026-10-01", "2026-11-10"].map((day) => ({
        _id: retentionRunIdOf(f.tenantId, day),
        day,
      })),
    );

    await purgeTenant(f.tenantId, NOW);

    expect(
      (await runs.getAll())
        .map((run) => run.day)
        .toSorted((left, right) => left.localeCompare(right)),
    ).to.deep.equal(["2026-11-10", "2026-11-20"]);
  });
});
