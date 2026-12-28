import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { SendModel, SuppressionModel } from "../../db";
import {
  pseudonymiseDeletedUser,
  pseudonymOf,
} from "../../hooks/user-deletion";
import { newTenant, seedSend } from "../helpers/automation";

const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

describe("[integration] an account erasure run again after its address was reused", () => {
  it("leaves the new account's sends and suppression alone", async () => {
    const tenantId = await newTenant();
    const email = `reused-${tenantId}@example.test`;
    const deletedAt = daysAgo(1);
    const older = await seedSend(tenantId, {
      recipientEmail: email,
      createdAt: daysAgo(2),
    });
    const newer = await seedSend(tenantId, { recipientEmail: email });
    const copied = await seedSend(tenantId, {
      json_cc: JSON.stringify([email]),
    });
    const suppressions = GetModel(SuppressionModel, tenantId);
    await suppressions.add(tenantId, { email, reason: "unsubscribe" });
    await pseudonymiseDeletedUser({
      userId: "first-owner",
      email,
      tenantIds: [tenantId],
      reason: "self",
      deletedAt,
    });
    const sends = GetModel(SendModel, tenantId);
    expect((await sends.get(older))?.recipientEmail).to.equal(
      pseudonymOf("first-owner"),
    );
    expect((await sends.get(newer))?.recipientEmail).to.equal(email);
    expect((await sends.get(copied))?.json_cc).to.contain(email);
    expect((await suppressions.getAll()).map((row) => row.email)).to.deep.equal(
      [email],
    );
  });
});
