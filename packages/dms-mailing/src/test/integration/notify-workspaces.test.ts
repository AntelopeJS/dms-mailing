import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { recordEmailEvent } from "../../services/events";
import { newTenant, seedSend } from "../helpers/automation";
import { notificationsTable } from "../helpers/journeys/workspace";

/** The problems a template needs in the hour before its owners are told. */
const ALERTING_BOUNCES = 3;

async function newUser(): Promise<string> {
  const [id] = await GetModel(UserModel).insert({
    email: `owner-${randomUUID()}@example.test`,
    name: "Ana Owner",
    isValidated: true,
    owner: false,
  });
  return id;
}

async function workspaceOwnedBy(userId: string): Promise<string> {
  const tenantId = await newTenant();
  await GetModel(TenantMemberModel, tenantId).insert({
    userId,
    roleIds: [],
    isTenantOwner: true,
    joinedAt: new Date(),
    invitedBy: null,
  });
  return tenantId;
}

/** Real sends of `templateSlug` the provider reports as bounced, one by one. */
async function bounceSends(
  tenantId: string,
  templateSlug: string,
): Promise<string[]> {
  const sendIds: string[] = [];
  for (let sent = 0; sent < ALERTING_BOUNCES; sent += 1) {
    const messageId = randomUUID();
    sendIds.push(
      await seedSend(tenantId, { templateSlug, providerMessageId: messageId }),
    );
    await recordEmailEvent(tenantId, {
      messageId,
      provider: "fixture",
      type: "bounced",
      details: { bounceType: "hard", reason: "550 unknown" },
    });
  }
  return sendIds;
}

async function alertLinksOf(userId: string): Promise<string[]> {
  const rows = await notificationsTable()
    .filter((row) => row.key("userId").eq(userId))
    .run();
  return rows.map((row) => String(row.linkTo)).sort();
}

describe("[integration] problem alerts of an owner of two workspaces", () => {
  it("alerts for each workspace when both have problems on one slug in the same hour", async () => {
    const owner = await newUser();
    const first = await workspaceOwnedBy(owner);
    const second = await workspaceOwnedBy(owner);
    const links: string[] = [];
    for (const tenantId of [first, second]) {
      const sendIds = await bounceSends(tenantId, "welcome");
      links.push(
        `/modules/mailing/sends?view=problems&record=${sendIds.at(-1)}`,
      );
    }
    expect(await alertLinksOf(owner)).to.deep.equal(links.sort());
  });
});
