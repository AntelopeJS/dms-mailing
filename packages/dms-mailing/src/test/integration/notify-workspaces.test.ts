import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { type MailingSend, SendModel } from "../../db";
import { recordEmailEvent } from "../../services/events";
import { newTenant, seedSend } from "../helpers/automation";
import { notificationsTable } from "../helpers/journeys/workspace";
import { sendRow } from "../helpers/rows";

/** The problems a template needs in the hour before its owners are told. */
const ALERTING_BOUNCES = 3;
const HOUR_MS = 3_600_000;
/** How many tests, and how many older sends, stand beside a template's hour. */
const LEFT_OUT = 5;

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

/**
 * Gives `templateSlug` that many real sends in the hour, two of them exactly an
 * hour old, beside tests and sends a millisecond older that all bounced. Two
 * real sends are problems, one dealt with; the provider then reports a third.
 */
async function reportThirdProblem(
  tenantId: string,
  templateSlug: string,
  sends: number,
): Promise<void> {
  const now = Date.now();
  const recent = { createdAt: new Date(now - 1) };
  const hourOld = { createdAt: new Date(now - HOUR_MS) };
  const older = { createdAt: new Date(now - HOUR_MS - 1) };
  const problem = { status: "bounced", stage: "problem" } as const;
  const messageId = randomUUID();
  const real = [
    { ...hourOld, providerMessageId: messageId },
    { ...recent, status: "spam", stage: "problem" } as const,
    { ...recent, status: "failed", stage: "resolved" } as const,
    hourOld,
  ];
  const rows: Partial<MailingSend>[] = [
    ...real,
    ...Array.from({ length: sends - real.length }, () => recent),
    ...Array.from({ length: LEFT_OUT }, () => ({
      ...recent,
      ...problem,
      isTest: true,
    })),
    ...Array.from({ length: LEFT_OUT }, () => ({ ...older, ...problem })),
  ];
  await GetModel(SendModel, tenantId).insertSends(
    rows.map((row) => sendRow({ ...row, _id: randomUUID(), templateSlug })),
  );
  mock.timers.enable({ apis: ["Date"], now });
  try {
    await recordEmailEvent(tenantId, {
      messageId,
      provider: "fixture",
      type: "bounced",
    });
  } finally {
    mock.timers.reset();
  }
}

async function alertFiguresOf(userId: string): Promise<string[]> {
  const rows = await notificationsTable()
    .filter((row) => row.key("userId").eq(userId))
    .run();
  return rows
    .map(({ params }) => `${params.slug}: ${params.count}, ${params.rate}%`)
    .sort();
}

describe("[integration] problem alerts of a template's last hour", () => {
  it("alerts up to exactly 5% of the hour's real sends, with their own figures", async () => {
    const owner = await newUser();
    const tenantId = await workspaceOwnedBy(owner);
    await reportThirdProblem(tenantId, "within-the-limit", 40);
    await reportThirdProblem(tenantId, "at-the-limit", 60);
    await reportThirdProblem(tenantId, "past-the-limit", 61);
    expect(await alertFiguresOf(owner)).to.deep.equal([
      "at-the-limit: 3, 5%",
      "within-the-limit: 3, 8%",
    ]);
  });
});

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
