import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { RETENTION_JOB } from "../../crons/retention";
import { SendModel } from "../../db";
import { getSettings, saveSettings } from "../../services/settings";
import { newTenant, seedSend } from "../helpers/automation";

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
