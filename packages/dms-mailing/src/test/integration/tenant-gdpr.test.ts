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
  type NewSend,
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
import { suppressionsOf } from "../../services/suppressions";
import { checkedRow, checkedText } from "../helpers/checked";
import { insertSend } from "../helpers/rows";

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
  changes: Partial<NewSend> = {},
): Promise<string> {
  const sends = GetModel(SendModel, tenantId);
  const id = await insertSend(sends, {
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
    json_reply_to: JSON.stringify(["reply-to@example.test"]),
    opens: 0,
    clicks: 0,
    isTest: false,
    ...changes,
  });
  await new SendEventModel(tenantId).stream.append([
    {
      sendId: id,
      type: "delivered",
      at: new Date(),
      json_details: PERSONAL_DETAILS,
    },
  ]);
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
      await GetModel(SuppressionModel, deleted).add(deleted, {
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
        new SendEventModel(deleted).stream.count(),
        GetModel(SuppressionModel, deleted).table.count().run(),
        GetModel(SettingsModel, deleted).table.count().run(),
        GetModel(TemplateModel, deleted).table.count().run(),
      ]);
      expect(left).to.deep.equal([0, 0, 0, 0, 0]);
      expect(await GetModel(SendModel, kept).table.count().run()).to.equal(1);
      expect(await new SendEventModel(kept).stream.count()).to.equal(1);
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
      expect(send.json_reply_to).to.equal("[]");
      expect(send.json_variables).to.equal(EMPTY_JSON_OBJECT);
      expect(send.status).to.equal("delivered");
      const [event] = await new SendEventModel(tenantId).getBySend(sendId);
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
    await suppressions.add(tenantId, {
      email: MEMBER_EMAIL,
      reason: "hard_bounce",
      detail: `550 <${MEMBER_EMAIL}> unknown`,
    });
    await suppressions.add(tenantId, {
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
    expect(
      checkedRow(
        await suppressions.get(suppressionIdOf(tenantId, MEMBER_EMAIL)),
      ),
    ).to.deep.include({
      email: pseudonymOf(MEMBER_ID),
      reason: "hard_bounce",
      detail: "",
    });
    const manual = checkedRow(
      await suppressions.get(suppressionIdOf(tenantId, OTHER_EMAIL)),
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

const ERASED_EMAIL = "ünal@example.test";
const TYPED = [
  "Ünal@Example.test",
  " ünal@example.test ",
  "Ünal Şen <ÜNAL@example.test>",
  "<ünal@example.test>\r\nBcc: x@example.test",
];
const NEIGHBOUR = "bünal@example.test";
const LOOKALIKE = "önal@example.test";

async function erase(tenantId: string): Promise<void> {
  const payload: UserDeletedHookPayload = {
    userId: MEMBER_ID,
    email: ERASED_EMAIL,
    tenantIds: [tenantId],
    reason: "self",
  };
  await pseudonymiseDeletedUser(payload);
  await pseudonymiseDeletedUser(payload);
}

describe("[integration] every copy of an erased address", () => {
  const rowOf = async (tenantId: string, id: string) =>
    checkedRow(await GetModel(SendModel, tenantId).get(id));

  it("finds the user however a send wrote them, and no one whose address looks alike", async () => {
    const tenantId = randomUUID();
    const own = [];
    for (const typed of TYPED) own.push(await seedSend(tenantId, typed));
    const others = [];
    for (const email of [NEIGHBOUR, LOOKALIKE])
      others.push(await seedSend(tenantId, email));

    await erase(tenantId);

    for (const [index, id] of own.entries()) {
      const { recipientEmail } = await rowOf(tenantId, id);
      expect(recipientEmail, TYPED[index]).to.equal(pseudonymOf(MEMBER_ID));
    }
    for (const [index, id] of others.entries()) {
      const row = await rowOf(tenantId, id);
      expect(row.recipientEmail).to.equal([NEIGHBOUR, LOOKALIKE][index]);
      expect(row.json_variables).to.equal(PERSONAL_VARIABLES);
    }
  });

  it("drops the provider's words and the file names of the user's sends, and keeps the module's own error", async () => {
    const tenantId = randomUUID();
    const bounced = await seedSend(tenantId, ERASED_EMAIL, {
      status: "bounced",
      error: `550 5.1.1 <${ERASED_EMAIL}>: user unknown`,
      json_attachments: '[{"filename":"contract-unal.pdf","size":1}]',
    });
    const suppressed = await seedSend(tenantId, ERASED_EMAIL, {
      status: "suppressed",
      error: "$dms_mailing.errors.suppressed.manual",
    });

    await erase(tenantId);

    const row = await rowOf(tenantId, bounced);
    expect(row.error).to.equal("");
    expect(row.json_attachments).to.equal("[]");
    expect((await rowOf(tenantId, suppressed)).error).to.equal(
      "$dms_mailing.errors.suppressed.manual",
    );
  });

  it("erases a send that names the user as its reply-to alone", async () => {
    const tenantId = randomUUID();
    const id = await seedSend(tenantId, OTHER_EMAIL, {
      json_reply_to: JSON.stringify([ERASED_EMAIL]),
    });

    await erase(tenantId);

    expect((await rowOf(tenantId, id)).json_reply_to).to.equal("[]");
  });

  it("takes the user alone out of a message sent to several people", async () => {
    const tenantId = randomUUID();
    const id = await seedSend(
      tenantId,
      `${OTHER_EMAIL}, Ünal <${ERASED_EMAIL}>`,
    );

    await erase(tenantId);

    const row = await rowOf(tenantId, id);
    expect(row.recipientEmail).to.equal(OTHER_EMAIL);
    expect(row.json_variables).to.equal(EMPTY_JSON_OBJECT);
    expect(row.json_cc).to.equal(JSON.stringify(["cc@example.test"]));
  });

  it("takes the user out of the copies, errors and events of other people's sends, and leaves the rest", async () => {
    const tenantId = randomUUID();
    const quoting = `550 <${ERASED_EMAIL}> rejected`;
    const id = await seedSend(tenantId, OTHER_EMAIL, {
      error: quoting,
      json_cc: JSON.stringify([`Ünal <ÜNAL@example.test>`, NEIGHBOUR]),
      json_reply_to: JSON.stringify([NEIGHBOUR, ERASED_EMAIL]),
      json_attachments: '[{"filename":"report.pdf","size":1}]',
    });
    const events = new SendEventModel(tenantId);
    await events.stream.append([
      {
        sendId: id,
        type: "bounced",
        at: new Date(),
        json_details: JSON.stringify({ reason: quoting }),
      },
    ]);

    await erase(tenantId);

    const row = await rowOf(tenantId, id);
    expect(row).to.deep.include({
      recipientEmail: OTHER_EMAIL,
      recipientName: "Marie Curie",
      json_variables: PERSONAL_VARIABLES,
      json_cc: JSON.stringify([NEIGHBOUR]),
      json_reply_to: JSON.stringify([NEIGHBOUR]),
      json_attachments: '[{"filename":"report.pdf","size":1}]',
      error: "",
    });
    const details = (await events.getBySend(id)).map(
      (event) => event.json_details,
    );
    expect(details).to.have.members([PERSONAL_DETAILS, EMPTY_JSON_OBJECT]);
  });
});

describe("[integration] an erased template author", () => {
  it("replaces the user as a template author, whatever the case", async () => {
    const tenantId = randomUUID();
    const templates = GetModel(TemplateModel, tenantId);
    const [mine] = await templates.insertFields({
      slug: "by-user",
      updatedBy: "ÜNAL@example.test",
    });
    const [other] = await templates.insertFields({
      slug: "by-other",
      updatedBy: LOOKALIKE,
    });
    const versions = GetModel(TemplateVersionModel, tenantId);
    const [version] = await versions.insert({
      templateId: "by-user",
      version: 1,
      json_content: "{}",
      json_variables: "[]",
      locales: "en",
      publishedAt: new Date(),
      publishedBy: "ÜNAL@example.test",
      json_changes: "[]",
    });

    await erase(tenantId);

    const authorOf = async (id: string) =>
      checkedRow(await templates.get(id)).updatedBy;
    expect(await authorOf(mine)).to.equal(pseudonymOf(MEMBER_ID));
    expect(await authorOf(other)).to.equal(LOOKALIKE);
    const row = checkedRow(await versions.get(checkedText.parse(version)));
    expect(row.publishedBy).to.equal(pseudonymOf(MEMBER_ID));
  });
});

describe("[integration] the suppression list after an account deletion", () => {
  const stamp = Date.now();
  const listed = `listed-${stamp}@example.test`;
  const reasons = ["complaint", "unsubscribe", "manual"] as const;

  it("still stops every send to the address, whoever the account belonged to, and names it nowhere", async () => {
    const tenantId = randomUUID();
    const suppressions = GetModel(SuppressionModel, tenantId);
    for (const reason of reasons)
      await suppressions.add(tenantId, {
        email: `${reason}-${stamp}@example.test`,
        reason,
      });
    await suppressions.add(tenantId, {
      email: listed,
      reason: "manual",
      detail: `asked by complaint-${stamp}@example.test`,
    });

    for (const reason of reasons)
      await pseudonymiseDeletedUser({
        userId: `account-${reason}`,
        email: `${reason}-${stamp}@example.test`,
        tenantIds: [tenantId],
        reason: "self",
      });

    const found = await suppressionsOf(tenantId, [
      `Complaint-${stamp}@example.test`,
      `unsubscribe-${stamp}@example.test`,
      `manual-${stamp}@example.test`,
      `nobody-${stamp}@example.test`,
    ]);
    expect(
      [...found].map(([email, row]) => [email, row.reason]),
    ).to.have.deep.members([
      [`complaint-${stamp}@example.test`, "complaint"],
      [`unsubscribe-${stamp}@example.test`, "unsubscribe"],
      [`manual-${stamp}@example.test`, "manual"],
    ]);
    const stored = JSON.stringify(await suppressions.table.run());
    for (const reason of reasons)
      expect(stored).to.not.contain(`${reason}-${stamp}@example.test`);
    expect(stored).to.contain(listed);
    expect(
      await suppressions.add(tenantId, {
        email: `manual-${stamp}@example.test`,
        reason: "manual",
      }),
    ).to.equal(false);
  });
});
