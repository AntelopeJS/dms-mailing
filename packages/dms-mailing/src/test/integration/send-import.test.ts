import { mock } from "node:test";
import { expect } from "chai";
import {
  type WriteEvent,
  WriteObservers,
} from "@antelopejs/interface-database";
import type { ImportedSend } from "@antelopejs/interface-dms-mailing";
import { purgeOrphanEvents } from "../../crons/retention";
import { type NewSendEvent, SendEventModel, SendModel } from "../../db";
import { storedEvents } from "../helpers/send-events";

const DAY_MS = 86_400_000;
const SLUG = "imported-receipt";

const stamp = Date.now();
const tenantId = `send-import-${stamp}`;
const sentAt = new Date(stamp - 10 * DAY_MS);

async function mailing() {
  return import("@antelopejs/interface-dms-mailing");
}

async function models(workspace = tenantId) {
  const { GetModel } =
    await import("@antelopejs/interface-database-decorators");
  const { SendEventModel, SendModel, TemplateModel } = await import("../../db");
  return {
    sends: GetModel(SendModel, workspace),
    events: new SendEventModel(workspace),
    templates: GetModel(TemplateModel, workspace),
  };
}

function history(): ImportedSend[] {
  return [
    {
      importId: "brevo-1",
      templateSlug: SLUG,
      to: { email: "anna@example.test", name: "Anna" },
      sentAt,
      provider: "brevo",
      providerMessageId: "brevo-msg-1",
      events: [
        {
          type: "clicked",
          at: new Date(sentAt.getTime() + 3_600_000),
          details: { eventId: "click-1" },
        },
        {
          type: "clicked",
          at: new Date(sentAt.getTime() + 3_700_000),
          details: { eventId: "click-1" },
        },
        { type: "delivered", at: new Date(sentAt.getTime() + 60_000) },
        { type: "opened", at: new Date(sentAt.getTime() + 1_800_000) },
        { type: "opened", at: new Date(sentAt.getTime() + 1_800_000) },
      ],
    },
    {
      importId: "brevo-2",
      templateSlug: SLUG,
      to: "bounce@example.test",
      sentAt,
      events: [
        {
          type: "bounced",
          at: new Date(sentAt.getTime() + 60_000),
          details: { reason: "550 5.1.1 Mailbox does not exist" },
        },
      ],
    },
    {
      importId: "brevo-3",
      templateSlug: SLUG,
      to: "plain@example.test",
      sentAt,
    },
  ];
}

let templateDeclared: Promise<void> | undefined;

/** Declares the imported template once per file, whichever group runs first. */
function declareTemplate(): Promise<void> {
  templateDeclared ??= mailing().then(async ({ DeclareTemplate }) => {
    await DeclareTemplate({
      tenantId,
      slug: SLUG,
      name: { en: "Imported receipt" },
      content: {
        locales: { en: { subject: "Your receipt", preheader: "", blocks: [] } },
      },
    });
  });
  return templateDeclared;
}

describe("[integration] send import writes", () => {
  before(declareTemplate);

  it("writes past sends with their dates and folded events, once", async () => {
    const { ImportSends } = await mailing();
    const first = await ImportSends({ tenantId, sends: history() });
    expect(first).to.include({ imported: 3, skipped: 0 });
    expect(first.sendIds).to.have.length(3);

    const again = await ImportSends({ tenantId, sends: history() });
    expect(again).to.include({ imported: 0, skipped: 3 });
    expect(again.sendIds).to.deep.equal(first.sendIds);

    const { sends, events } = await models();
    const [clicked, bounced, plain] = await Promise.all(
      first.sendIds.map((id) => sends.get(id)),
    );
    expect(clicked).to.include({
      status: "clicked",
      stage: "engaged",
      opens: 1,
      clicks: 1,
      templateVersion: 1,
      recipientName: "Anna",
      source: "import",
      locale: "en",
    });
    expect(clicked?.createdAt.getTime()).to.equal(sentAt.getTime());
    expect(bounced).to.include({
      status: "bounced",
      stage: "problem",
      error: "550 5.1.1 Mailbox does not exist",
      isSoftBounce: false,
    });
    expect(plain).to.include({ status: "sent", stage: "in_progress" });

    const timeline = await storedEvents(events, first.sendIds[0], 3);
    expect(timeline.map((event) => event.type).sort()).to.deep.equal([
      "clicked",
      "delivered",
      "opened",
    ]);
    expect(await sends.getAll()).to.have.length(3);
  });

  it("writes the first of two entries that share an import id, and skips the second", async () => {
    const { ImportSends } = await mailing();
    const entry = (to: string) => ({
      importId: "twice",
      templateSlug: SLUG,
      to,
      sentAt,
    });
    const result = await ImportSends({
      tenantId,
      sends: [entry("first@example.test"), entry("second@example.test")],
    });
    expect(result).to.include({ imported: 1, skipped: 1 });
    expect(result.sendIds[1]).to.equal(result.sendIds[0]);
    const { sends } = await models();
    expect((await sends.get(result.sendIds[0]))?.recipientEmail).to.equal(
      "first@example.test",
    );
  });

  it("keeps an import's timeline when the orphan-event pass runs between its writes", async () => {
    const { ImportSends } = await mailing();
    const { sends, events } = await models();
    const sweep = () => purgeOrphanEvents(tenantId);
    const sendInsert = mock.method(
      sends,
      "insertSends",
      async (rows: Parameters<SendModel["insertSends"]>[0]) => {
        await sweep();
        return SendModel.prototype.insertSends.call(sends, rows);
      },
    );
    const insertEvents = events.insertForActiveSends.bind(events);
    const eventInsert = mock.method(
      SendEventModel.prototype,
      "insertForActiveSends",
      async (rows: NewSendEvent[]) => {
        await sweep();
        return insertEvents(rows);
      },
    );
    const result = await ImportSends({
      tenantId,
      sends: [
        {
          importId: "swept-1",
          templateSlug: SLUG,
          to: "swept@example.test",
          sentAt,
          events: [
            { type: "delivered", at: new Date(sentAt.getTime() + 60_000) },
            { type: "opened", at: new Date(sentAt.getTime() + 120_000) },
          ],
        },
      ],
    }).finally(() => {
      sendInsert.mock.restore();
      eventInsert.mock.restore();
    });
    expect(result).to.include({ imported: 1 });
    expect(sendInsert.mock.callCount()).to.be.at.least(1);
    expect(eventInsert.mock.callCount()).to.be.at.least(1);
    const [id] = result.sendIds;
    expect(await sends.get(id)).to.include({ status: "opened" });
    const timeline = await storedEvents(events, id, 2);
    expect(timeline.map((event) => event.type).sort()).to.deep.equal([
      "delivered",
      "opened",
    ]);
  });

  it("leaves imported bounces off the suppression list", async () => {
    const { suppressionsOf } = await import("../../services/suppressions");
    const suppressed = await suppressionsOf(tenantId, ["bounce@example.test"]);
    expect(suppressed.size).to.equal(0);
  });
});

describe("[integration] send import batches", () => {
  before(declareTemplate);

  it("writes 500 sends in one write, and skips one another run stores meanwhile", async () => {
    const { ImportSends } = await mailing();
    const { sends } = await models();
    const batch = Array.from({ length: 500 }, (_entry, index) => ({
      importId: `bulk-${index}`,
      templateSlug: SLUG,
      to: `bulk-${index}@example.test`,
      sentAt,
    }));
    await ImportSends({ tenantId, sends: [{ ...batch[1], source: "other" }] });
    const unseen = mock.method(sends, "listExistingIds", async () => []);
    const raced = await ImportSends({
      tenantId,
      sends: batch.slice(0, 3),
    }).finally(() => unseen.mock.restore());
    expect(raced).to.include({ imported: 2, skipped: 1 });

    let writes = 0;
    const observe = ({ table }: WriteEvent) => {
      if (table === "mailing_sends") writes += 1;
    };
    WriteObservers.register(observe);
    const result = await ImportSends({ tenantId, sends: batch }).finally(() =>
      WriteObservers.unregister(observe),
    );
    expect(result).to.include({ imported: 497, skipped: 3 });
    expect(writes).to.equal(1);
    const rows = await sends.listByIds(result.sendIds);
    expect(rows).to.have.length(500);
    expect(rows.filter(({ source }) => source === "other")).to.have.length(1);
  });
});

describe("[integration] send import templates", () => {
  before(declareTemplate);

  const sendsNaming = (slugs: string[]): ImportedSend[] =>
    slugs.map((templateSlug, index) => ({
      importId: `naming-${slugs.join("+")}-${index}`,
      templateSlug,
      to: `naming-${index}@example.test`,
      sentAt,
    }));

  it("gives each send the template it names, a draft included", async () => {
    const { ImportSends } = await mailing();
    const { sends, templates } = await models();
    const drafted = "zz-drafted";
    const [draftId] = await templates.insertFields({
      slug: drafted,
      status: "draft",
      publishedVersion: 0,
    });
    const published = await templates.getBySlug(SLUG);
    const { sendIds } = await ImportSends({
      tenantId,
      sends: sendsNaming([drafted, SLUG, drafted]),
    });
    const rows = await Promise.all(sendIds.map((id) => sends.get(id)));
    expect(
      rows.map((row) => [
        row?.templateId,
        row?.templateSlug,
        row?.templateVersion,
      ]),
    ).to.deep.equal([
      [draftId, drafted, 0],
      [published?._id, SLUG, 1],
      [draftId, drafted, 0],
    ]);
  });

  it("names the first slug the workspace lacks, even one another workspace has, and writes nothing", async () => {
    const { ImportSends } = await mailing();
    const { sends } = await models();
    const elsewhere = "zz-elsewhere";
    const { templates: others } = await models(`${tenantId}-other`);
    await others.insertFields({ slug: elsewhere, publishedVersion: 1 });
    const stored = await sends.getAll();
    const error = await ImportSends({
      tenantId,
      sends: sendsNaming([SLUG, elsewhere, "aa-absent"]),
    }).catch((reason: unknown) => reason);
    expect(error).to.include({ code: "template_not_found" });
    expect(error).to.have.property("message").that.includes(`"${elsewhere}"`);
    expect(await sends.getAll()).to.have.length(stored.length);
  });
});

describe("[integration] send import refusals", () => {
  before(declareTemplate);

  it("refuses the whole import when a template is unknown", async () => {
    const { ImportSends } = await mailing();
    const error = await ImportSends({
      tenantId,
      sends: [
        {
          importId: "unknown-1",
          templateSlug: "nope",
          to: "x@example.test",
          sentAt,
        },
      ],
    }).catch((reason: unknown) => reason);
    expect(error).to.have.property("code", "template_not_found");
  });

  it("takes an international address, as a send does", async () => {
    const { ImportSends } = await mailing();
    const result = await ImportSends({
      tenantId,
      sends: [
        {
          importId: "international-1",
          templateSlug: SLUG,
          to: "josé@münchen.test",
          sentAt,
        },
      ],
    });
    expect(result.imported).to.equal(1);
  });

  it("refuses an entry it cannot read, naming the field", async () => {
    const { ImportSends } = await mailing();
    const error = await ImportSends({
      tenantId,
      sends: [
        {
          importId: "invalid-1",
          templateSlug: SLUG,
          to: "not an address",
          sentAt,
        },
      ],
    }).catch((reason: unknown) => reason);
    expect(error).to.include({ code: "invalid_import" });
    expect(error)
      .to.have.property("message")
      .that.matches(/sends\.0\.to/);
  });
});
