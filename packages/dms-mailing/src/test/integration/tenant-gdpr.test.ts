import { randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { JsonValue } from "@antelopejs/interface-dms/base/types";
import type {
  TenantExportArchive,
  UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import {
  SendEventModel,
  SendModel,
  SettingsModel,
  SuppressionModel,
  TemplateModel,
  TemplateVersionModel,
  suppressionIdOf,
} from "../../db";
import { contributeTenantExport } from "../../hooks/tenant-export";
import { purgeTenantMailingData } from "../../hooks/tenant-deletion";
import {
  pseudonymiseDeletedUser,
  pseudonymOf,
} from "../../hooks/user-deletion";
import { checkedRow, checkedText } from "../helpers/checked";

const MEMBER_ID = "member-1";
const MEMBER_EMAIL = "Member@Example.test";
const OTHER_EMAIL = "other@example.test";
const SENDS_ENTRY = "sends.json";
const SEND_EVENTS_ENTRY = "send-events.json";
const PERSONAL_VARIABLES = '{"firstName":"Marie"}';
const PERSONAL_DETAILS = '{"userAgent":"Mozilla/5.0"}';
const EMPTY_JSON_OBJECT = "{}";

class CollectingArchive implements TenantExportArchive {
  readonly entries = new Map<string, string>();

  addJson(path: string, data: JsonValue): Promise<void> {
    this.entries.set(path, JSON.stringify(data));
    return Promise.resolve();
  }

  addFile(path: string): Promise<void> {
    return Promise.reject(new Error(`Unexpected file entry "${path}"`));
  }

  async addStream(path: string, stream: Readable): Promise<void> {
    let text = "";
    for await (const chunk of stream) text += String(chunk);
    this.entries.set(path, text);
  }
}

async function seedSend(
  tenantId: string,
  recipientEmail: string,
  changes: Partial<Parameters<SendModel["insertSend"]>[0]> = {},
): Promise<string> {
  const sends = GetModel(SendModel, tenantId);
  const [id] = await sends.insertSend({
    templateId: "template",
    templateSlug: "gdpr",
    locale: "en",
    requestedLocale: "",
    templateVersion: 1,
    recipientEmail,
    recipientName: "Marie Curie",
    status: "delivered",
    stage: "delivered",
    latencyMs: 1,
    json_variables: PERSONAL_VARIABLES,
    json_cc: JSON.stringify(["cc@example.test"]),
    opens: 0,
    clicks: 0,
    isTest: false,
    ...changes,
  });
  await GetModel(SendEventModel, tenantId).insert({
    sendId: id,
    type: "delivered",
    at: new Date(),
    json_details: PERSONAL_DETAILS,
  });
  return id;
}

describe("[integration] mailing GDPR hooks", () => {
  describe("workspace export", () => {
    it("adds the sends and their events to the archive", async () => {
      const tenantId = randomUUID();
      const sendId = await seedSend(tenantId, OTHER_EMAIL);
      const archive = new CollectingArchive();

      await contributeTenantExport(
        tenantId,
        archive,
        new AbortController().signal,
      );

      const sends: unknown = JSON.parse(
        checkedText.parse(archive.entries.get(SENDS_ENTRY)),
      );
      const events: unknown = JSON.parse(
        checkedText.parse(archive.entries.get(SEND_EVENTS_ENTRY)),
      );
      expect(sends).to.have.length(1);
      expect(sends).to.have.nested.property("[0]._id", sendId);
      expect(sends).to.have.nested.property("[0].recipientEmail", OTHER_EMAIL);
      expect(events).to.have.length(1);
      expect(events).to.have.nested.property("[0].sendId", sendId);
    });
  });

  describe("workspace deletion", () => {
    it("purges every mailing row of the workspace and spares the others", async () => {
      const deleted = randomUUID();
      const kept = randomUUID();
      await seedSend(deleted, OTHER_EMAIL);
      await seedSend(kept, OTHER_EMAIL);
      await GetModel(SuppressionModel, deleted).add({
        email: OTHER_EMAIL,
        reason: "manual",
      });
      await GetModel(SettingsModel, deleted).insert({
        _id: deleted,
        senderEmail: "from@example.test",
      });
      await GetModel(TemplateModel, deleted).insert({ slug: "gone" });

      await purgeTenantMailingData(deleted);
      await purgeTenantMailingData(deleted);

      const left = await Promise.all([
        GetModel(SendModel, deleted).table.count().run(),
        GetModel(SendEventModel, deleted).table.count().run(),
        GetModel(SuppressionModel, deleted).table.count().run(),
        GetModel(SettingsModel, deleted).table.count().run(),
        GetModel(TemplateModel, deleted).table.count().run(),
      ]);
      expect(left).to.deep.equal([0, 0, 0, 0, 0]);
      expect(await GetModel(SendModel, kept).table.count().run()).to.equal(1);
      expect(await GetModel(SendEventModel, kept).table.count().run()).to.equal(
        1,
      );
    });
  });

  describe("account deletion", () => {
    it("pseudonymises the member's sends and keeps the rows", async () => {
      const tenantId = randomUUID();
      const sendId = await seedSend(tenantId, MEMBER_EMAIL, {
        resolvedBy: MEMBER_ID,
      });
      const otherId = await seedSend(tenantId, OTHER_EMAIL);

      const payload: UserDeletedHookPayload = {
        userId: MEMBER_ID,
        email: MEMBER_EMAIL.toLowerCase(),
        tenantIds: [tenantId],
        reason: "self",
      };
      await pseudonymiseDeletedUser(payload);
      await pseudonymiseDeletedUser(payload);

      const sends = GetModel(SendModel, tenantId);
      const send = checkedRow(await sends.get(sendId));
      expect(send.recipientEmail).to.equal(pseudonymOf(MEMBER_ID));
      expect(send.resolvedBy).to.equal(pseudonymOf(MEMBER_ID));
      expect(send.recipientName).to.equal("");
      expect(send.json_cc).to.equal("[]");
      expect(send.json_variables).to.equal(EMPTY_JSON_OBJECT);
      expect(send.status).to.equal("delivered");
      const [event] = await GetModel(SendEventModel, tenantId).getBySend(
        sendId,
      );
      expect(checkedRow(event).json_details).to.equal(EMPTY_JSON_OBJECT);

      const other = checkedRow(await sends.get(otherId));
      expect(other.recipientEmail).to.equal(OTHER_EMAIL);
      expect(other.json_variables).to.equal(PERSONAL_VARIABLES);
    });
  });
});

describe("[integration] mailing user erasure", () => {
  it("leaves no trace of the member in other people's sends, suppressions or template authors, and a second run changes nothing", async () => {
    const tenantId = randomUUID();
    const colleague = "colleague@example.test";
    const sendId = await seedSend(tenantId, OTHER_EMAIL, {
      resolvedBy: MEMBER_ID,
      json_cc: JSON.stringify([MEMBER_EMAIL, colleague]),
    });
    const suppressions = GetModel(SuppressionModel, tenantId);
    await suppressions.add({ email: MEMBER_EMAIL, reason: "hard_bounce" });
    await suppressions.add({
      email: OTHER_EMAIL,
      reason: "manual",
      createdBy: MEMBER_ID,
    });
    const [templateId] = await GetModel(TemplateModel, tenantId).insertFields({
      slug: "authored",
      updatedBy: MEMBER_EMAIL,
    });
    const [authoredById] = await GetModel(TemplateModel, tenantId).insertFields(
      {
        slug: "authored-by-id",
        updatedBy: MEMBER_ID,
        draftUpdatedBy: MEMBER_ID,
        publishedBy: MEMBER_ID,
        json_published_version: JSON.stringify({ publishedBy: MEMBER_ID }),
      },
    );
    const versions = GetModel(TemplateVersionModel, tenantId);
    const [versionId] = await versions.insert({
      templateId: authoredById,
      version: 1,
      json_content: "{}",
      json_variables: "[]",
      locales: "en",
      publishedAt: new Date(),
      publishedBy: MEMBER_ID,
      json_changes: "[]",
    });

    const payload: UserDeletedHookPayload = {
      userId: MEMBER_ID,
      email: MEMBER_EMAIL.toLowerCase(),
      tenantIds: [tenantId],
      reason: "self",
    };
    await pseudonymiseDeletedUser(payload);
    await pseudonymiseDeletedUser(payload);

    const send = checkedRow(await GetModel(SendModel, tenantId).get(sendId));
    expect(send.resolvedBy).to.equal(pseudonymOf(MEMBER_ID));
    expect(send.recipientEmail).to.equal(OTHER_EMAIL);
    expect(send.json_cc).to.equal(JSON.stringify([colleague]));
    expect(await suppressions.get(suppressionIdOf(MEMBER_EMAIL))).to.equal(
      undefined,
    );
    const manual = checkedRow(
      await suppressions.get(suppressionIdOf(OTHER_EMAIL)),
    );
    expect(manual.createdBy).to.equal(pseudonymOf(MEMBER_ID));
    const template = checkedRow(
      await GetModel(TemplateModel, tenantId).get(templateId),
    );
    expect(template.updatedBy).to.equal(pseudonymOf(MEMBER_ID));
    const byId = checkedRow(
      await GetModel(TemplateModel, tenantId).get(authoredById),
    );
    expect({
      updatedBy: byId.updatedBy,
      draftUpdatedBy: byId.draftUpdatedBy,
      publishedBy: byId.publishedBy,
      latest: JSON.stringify(JSON.parse(byId.json_published_version ?? "{}")),
      version: checkedRow(await versions.get(checkedText.parse(versionId)))
        .publishedBy,
    }).to.deep.equal({
      updatedBy: pseudonymOf(MEMBER_ID),
      draftUpdatedBy: pseudonymOf(MEMBER_ID),
      publishedBy: pseudonymOf(MEMBER_ID),
      latest: JSON.stringify({ publishedBy: pseudonymOf(MEMBER_ID) }),
      version: pseudonymOf(MEMBER_ID),
    });
  });
});
