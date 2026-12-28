import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { clearTriggerSubscriptions } from "../../automation/emitter";
import { retentionPurgedTrigger } from "../../automation/retention-purged-trigger";
import { purgeTenant, RETENTION_JOB } from "../../crons/retention";
import { RetentionRunModel, retentionRunIdOf, SendModel } from "../../db";
import { getSettings, saveSettings } from "../../services/settings";
import { capture, newTenant, seedSend } from "../helpers/automation";

const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

describe("[integration] nightly retention over several workspaces", () => {
  it("goes on to the other workspaces when one fails", async () => {
    const seeded = await Promise.all(
      [await newTenant(), await newTenant()].map(async (tenantId) => {
        const settings = await getSettings(tenantId);
        await saveSettings(tenantId, { ...settings, logRetentionDays: 30 });
        await seedSend(tenantId, { createdAt: daysAgo(90) });
        return GetModel(SendModel, tenantId);
      }),
    );
    const read = mock.method(SendModel.prototype, "listErasedIds", async () => {
      read.mock.restore();
      throw new Error("This workspace cannot be read");
    });
    await RETENTION_JOB.run();
    const left = await Promise.all(seeded.map((sends) => sends.getAll()));
    expect(left.map((sends) => sends.length)).to.include(0);
  });
});

describe("[integration] one retention claimant per workspace and night", () => {
  const NOW = new Date("2026-11-20T03:15:00.000Z");
  const EXPIRED = { createdAt: new Date("2020-01-01T00:00:00Z") };

  afterEach(() => {
    clearTriggerSubscriptions();
  });

  async function retainedFixture(days: number | null) {
    const tenantId = randomUUID();
    if (days !== null) {
      const settings = await getSettings(tenantId);
      await saveSettings(tenantId, { ...settings, logRetentionDays: days });
    }
    return { tenantId, sends: GetModel(SendModel, tenantId) };
  }

  it("purges a workspace once when two instances run the night together, and fires once with the total", async () => {
    const f = await retainedFixture(30);
    await Promise.all(
      Array.from({ length: 3 }, () => seedSend(f.tenantId, EXPIRED)),
    );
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
    await seedSend(f.tenantId, EXPIRED);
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
    await seedSend(second.tenantId, EXPIRED);

    await purgeTenant(first.tenantId, NOW);

    expect(await purgeTenant(second.tenantId, NOW)).to.equal(1);
  });

  it("skips a workspace without a retention setting without claiming it", async () => {
    const f = await retainedFixture(null);
    await seedSend(f.tenantId, EXPIRED);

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
