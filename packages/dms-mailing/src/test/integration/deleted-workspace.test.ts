import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { SendEventModel, SendModel, SuppressionModel } from "../../db";
import { purgeTenantMailingData } from "../../hooks/tenant-deletion";
import { sendUnlessSuppressed } from "../../services/checked-send";
import { recordEmailEvent } from "../../services/events";
import { importSends } from "../../services/send-import";
import { suppressAddress } from "../../services/suppressions";
import { declaration, mailing } from "../helpers/declarations";
import { insertSend, sendRow } from "../helpers/rows";

const EMAIL = "gone@example.test";
const SLUG = "gone";

/** Deletes the workspace just before the next write of a send row. */
function deleteBeforeSends(tenantId: string): void {
  mock.method(
    SendModel.prototype,
    "insertSends",
    async (...args: Parameters<SendModel["insertSends"]>) => {
      mock.restoreAll();
      await purgeTenantMailingData(tenantId);
      return GetModel(SendModel, tenantId).insertSends(...args);
    },
  );
}

/** Deletes the workspace just before the next write of a suppression entry. */
function deleteBeforeEntry(tenantId: string): void {
  mock.method(
    SuppressionModel.prototype,
    "add",
    async (...args: Parameters<SuppressionModel["add"]>) => {
      mock.restoreAll();
      await purgeTenantMailingData(tenantId);
      return GetModel(SuppressionModel, tenantId).add(...args);
    },
  );
}

/** Deletes the workspace once an event has read its send, before it is stored. */
function deleteBeforeEvent(tenantId: string): void {
  mock.method(
    SendModel.prototype,
    "listForEvents",
    async (...args: Parameters<SendModel["listForEvents"]>) => {
      mock.restoreAll();
      const sends = await GetModel(SendModel, tenantId).listForEvents(...args);
      await purgeTenantMailingData(tenantId);
      return sends;
    },
  );
}

async function declareTemplate(tenantId: string): Promise<void> {
  const { DeclareTemplate } = await mailing();
  await DeclareTemplate(declaration(SLUG, { tenantId, category: undefined }));
}

async function bounce(
  tenantId: string,
  bounceType: "hard" | "soft",
): Promise<void> {
  const providerMessageId = randomUUID();
  const sends = GetModel(SendModel, tenantId);
  await insertSend(
    sends,
    sendRow({ recipientEmail: EMAIL, providerMessageId }),
  );
  deleteBeforeEvent(tenantId);
  await recordEmailEvent(tenantId, {
    messageId: providerMessageId,
    provider: "fixture",
    type: "bounced",
    details: { bounceType, reason: `<${EMAIL}> refused` },
  });
}

const variables = { customer: { firstName: "Sofie" } };

const WRITERS = {
  "a send": async (tenantId) => {
    await declareTemplate(tenantId);
    deleteBeforeSends(tenantId);
    await sendUnlessSuppressed(SLUG, { tenantId, to: EMAIL, variables });
  },
  "an import": async (tenantId) => {
    await declareTemplate(tenantId);
    deleteBeforeSends(tenantId);
    const past = { templateSlug: SLUG, to: EMAIL, sentAt: new Date() };
    await importSends({ tenantId, sends: [{ ...past, importId: "1" }] });
  },
  "a hard bounce": (tenantId) => bounce(tenantId, "hard"),
  "a soft bounce that quotes the address": (tenantId) =>
    bounce(tenantId, "soft"),
  "an address added by hand or by a step": async (tenantId) => {
    deleteBeforeEntry(tenantId);
    await suppressAddress(tenantId, { email: EMAIL, reason: "manual" });
  },
} satisfies Record<string, (tenantId: string) => Promise<void>>;

describe("[integration] a workspace deleted during a write", () => {
  afterEach(() => mock.restoreAll());

  for (const [writer, write] of Object.entries(WRITERS)) {
    it(`keeps nothing of ${writer}`, async () => {
      const tenantId = randomUUID();
      await write(tenantId);
      const left = await Promise.all([
        GetModel(SendModel, tenantId).table.count().run(),
        new SendEventModel(tenantId).stream.count(),
        GetModel(SuppressionModel, tenantId).table.count().run(),
      ]);
      expect(left).to.deep.equal([0, 0, 0]);
    });
  }
});
