import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { SendModel } from "../../db";
import { recordEmailEvent } from "../../services/events";
import { newTenant, seedSend } from "../helpers/automation";

const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

describe("[integration] an event that arrives late", () => {
  it("leaves the send's last event at the newest one", async () => {
    const tenantId = await newTenant();
    const opened = daysAgo(1);
    const id = await seedSend(tenantId, {
      providerMessageId: `late-${tenantId}`,
    });
    const record = (type: "opened" | "delivered", at: Date) =>
      recordEmailEvent(tenantId, {
        provider: "fixture",
        messageId: `late-${tenantId}`,
        type,
        at,
      });
    await record("opened", opened);
    await record("delivered", daysAgo(2));
    const send = await GetModel(SendModel, tenantId).get(id);
    expect(send?.lastEventAt).to.deep.equal(opened);
  });
});
