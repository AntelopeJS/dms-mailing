import type { EmailParams, EmailResponse } from "@antelopejs/interface-email";
import { expect } from "chai";
import type { SendTemplateParams } from "@antelopejs/interface-dms-mailing";
import {
  aggregateResults,
  deliverBatch,
  type DeliveredMessage,
  type DeliveryInput,
  deliverEach,
  MANUAL_SEND_SOURCE,
  messageFor,
  missingManualVariables,
  type PreparedSend,
  refusedMissing,
} from "../../services/send";
import { recordAll, type SendRecordInput } from "../../services/send-record";
import { DEFAULT_CATEGORIES, type MailingSettingsValues } from "../../types";
import { checkedText } from "../helpers/checked";
import { templateRow } from "../helpers/rows";

const TRANSPORT_FAILURE = "socket hang up";
const INSERT_FAILURE = "insert rejected";
const RECIPIENTS = ["first@test.local", "second@test.local"];

const SETTINGS: MailingSettingsValues = {
  fallbackLocale: "en",
  logRetentionDays: 90,
  blockOnMissingVariables: false,
  senderName: "Sender",
  senderEmail: "sender@test.local",
  replyTo: "",
  webhookSecret: "secret",
  webhookSecretSource: "generated",
  categories: DEFAULT_CATEGORIES,
};

const PREPARED: PreparedSend = {
  content: { locales: {} },
  locale: "en",
  requestedLocale: "en",
  version: 1,
  variables: [],
  format: { locale: "en", datePaths: new Set() },
  templateId: "template-1",
  slug: "welcome",
  tenantId: "tenant-1",
  category: "",
  attention: "",
  settings: SETTINGS,
};

const PARAMS: SendTemplateParams = {
  tenantId: PREPARED.tenantId,
  to: RECIPIENTS,
};

const input = (recipients: string[]): DeliveryInput => ({
  prepared: PREPARED,
  subject: "Hello",
  html: "<p>Hello</p>",
  recipients,
});

const accepted = (messageId: string): EmailResponse => ({
  success: true,
  status: "sent",
  messageId,
  provider: "test",
});

const delivered = (
  to: string,
  overrides: Partial<DeliveredMessage> = {},
): DeliveredMessage => ({
  to,
  status: "sent",
  outcome: { latencyMs: 1, providerMessageId: `m-${to}` },
  ...overrides,
});

describe("[unit] services/send delivery", () => {
  it("keeps the messages the provider accepted when a later send throws", async () => {
    const seen: string[] = [];
    const send = async (params: EmailParams): Promise<EmailResponse> => {
      const to = checkedText.parse(params.to);
      seen.push(to);
      if (to === RECIPIENTS[1]) throw new Error(TRANSPORT_FAILURE);
      return accepted("m-1");
    };

    const messages = await deliverEach(input(RECIPIENTS), send);

    expect(seen).to.deep.equal(RECIPIENTS);
    expect(messages.map((message) => message.status)).to.deep.equal([
      "sent",
      "failed",
    ]);
    expect(messages[0]?.outcome.providerMessageId).to.equal("m-1");
    expect(messages[1]?.outcome.error).to.contain(TRANSPORT_FAILURE);
  });

  it("keeps the sends it could record when a later insert throws", async () => {
    const saved: string[] = [];
    const save = async (
      _tenantId: string,
      records: SendRecordInput[],
    ): Promise<void> => {
      if (records.some((record) => record.to === RECIPIENTS[1]))
        throw new Error(INSERT_FAILURE);
      saved.push(...records.map((record) => record.sendId));
    };

    const results = await recordAll(
      PREPARED,
      PARAMS,
      RECIPIENTS.map((to) => delivered(to)),
      save,
    );

    expect(results).to.have.length(2);
    expect(saved).to.have.length(1);
    expect(results[0]).to.include({ sendId: saved[0], status: "sent" });
    expect(results[1]?.sendId).to.equal("");
    expect(results[1]?.status).to.equal("failed");
    expect(results[1]?.error).to.contain(INSERT_FAILURE);
  });

  it("fails every recipient when the batch call itself throws", async () => {
    const messages = await deliverBatch(input(RECIPIENTS), () =>
      Promise.reject(new Error(TRANSPORT_FAILURE)),
    );

    expect(messages.map((message) => message.status)).to.deep.equal([
      "failed",
      "failed",
    ]);
    expect(messages[0]?.outcome.error).to.contain(TRANSPORT_FAILURE);
  });

  it("keeps each batch under the provider's limit, and a refused one apart from the others", async () => {
    const recipients = ["a", "b", "c", "d", "e"].map(
      (name) => `${name}@test.local`,
    );
    const sizes: number[] = [];
    const messages = await deliverBatch(
      input(recipients),
      async ({ messages: batch }) => {
        sizes.push(batch.length);
        if (sizes.length === 2) throw new Error(TRANSPORT_FAILURE);
        return {
          success: true,
          total: batch.length,
          successful: batch.length,
          failed: 0,
          responses: batch.map((message, index) => {
            const recipient = checkedText.parse(message.to);
            return { ...accepted(`m-${recipient}`), index, recipient };
          }),
        };
      },
      2,
    );

    expect(sizes).to.deep.equal([2, 2, 1]);
    expect(
      messages.map(({ to, status, outcome }) => [
        to,
        status,
        outcome.providerMessageId,
      ]),
    ).to.deep.equal([
      ["a@test.local", "sent", "m-a@test.local"],
      ["b@test.local", "sent", "m-b@test.local"],
      ["c@test.local", "failed", undefined],
      ["d@test.local", "failed", undefined],
      ["e@test.local", "sent", "m-e@test.local"],
    ]);
  });
});

describe("[unit] services/send result aggregation", () => {
  it("reports the whole call while keeping the single-recipient shape", () => {
    const single = aggregateResults([
      { sendId: "send-1", status: "sent", messageId: "m-1" },
    ]);

    expect(single.sendId).to.equal("send-1");
    expect(single.status).to.equal("sent");
    expect(single.messageId).to.equal("m-1");
    expect(single.error).to.equal(undefined);
    expect(single.results).to.have.length(1);
  });

  it("degrades to the worst recipient outcome and surfaces its error", () => {
    const results = [
      { sendId: "send-1", status: "sent" as const, messageId: "m-1" },
      { sendId: "send-2", status: "failed" as const, error: "Mailbox full" },
    ];

    const aggregated = aggregateResults(results);

    expect(aggregated.sendId).to.equal("send-1");
    expect(aggregated.messageId).to.equal("m-1");
    expect(aggregated.status).to.equal("failed");
    expect(aggregated.error).to.equal("Mailbox full");
    expect(aggregated.results).to.deep.equal(results);
  });

  it("prefers the least advanced status when nothing failed", () => {
    const aggregated = aggregateResults([
      { sendId: "send-1", status: "sent" },
      { sendId: "send-2", status: "queued" },
    ]);

    expect(aggregated.status).to.equal("queued");
  });
});

describe("[unit] services/send manual real sends", () => {
  const template = templateRow({
    json_variables: JSON.stringify([
      { path: "user.firstName", type: "string", required: true },
      { path: "reset.url", type: "url", required: true },
      { path: "promo", type: "string", required: false },
    ]),
  });
  const manual = {
    ...PARAMS,
    source: MANUAL_SEND_SOURCE,
    variables: { user: { firstName: "Julie" } },
  };

  it("names the required variables a manual real send lacks", () => {
    expect(missingManualVariables(template, manual)).to.deep.equal([
      "reset.url",
    ]);
  });

  it("leaves tests and API calls to the workspace setting", () => {
    expect(
      missingManualVariables(template, { ...manual, isTest: true }),
    ).to.deep.equal([]);
    expect(
      missingManualVariables(template, { ...manual, source: "shop" }),
    ).to.deep.equal([]);
  });
});

describe("[unit] services/send message parts", () => {
  it("sends the plain-text part next to the HTML", () => {
    const message = messageFor({ ...input(RECIPIENTS), text: "Hello" }, "a@b");
    expect(message.text).to.equal("Hello");
    expect(message.html).to.equal("<p>Hello</p>");
    expect(message.providerOptions).to.equal(undefined);
  });
});

describe("[unit] services/send missing system URLs", () => {
  const SYSTEM = ["unsubscribeUrl"];

  it("refuses an API send only when the workspace blocks on missing variables, and names a declared URL once", () => {
    expect(refusedMissing(PARAMS, false, ["a"], SYSTEM)).to.deep.equal([]);
    expect(refusedMissing(PARAMS, true, ["a"], SYSTEM)).to.deep.equal([
      "a",
      "unsubscribeUrl",
    ]);
    expect(
      refusedMissing(PARAMS, true, ["a", ...SYSTEM], SYSTEM),
    ).to.deep.equal(["a", "unsubscribeUrl"]);
  });

  it("always refuses a manual real send without its unsubscribe URL", () => {
    const manual = { ...PARAMS, source: MANUAL_SEND_SOURCE };
    expect(refusedMissing(manual, false, ["a"], SYSTEM)).to.deep.equal(SYSTEM);
  });

  it("never holds a test send for an unsubscribe URL, even one declared required", () => {
    const test = { ...PARAMS, source: MANUAL_SEND_SOURCE, isTest: true };
    expect(refusedMissing(test, false, [], SYSTEM)).to.deep.equal([]);
    expect(refusedMissing(test, true, ["a", ...SYSTEM], SYSTEM)).to.deep.equal([
      "a",
    ]);
  });
});

describe("[unit] services/send copies and reply-to", () => {
  const message = (
    prepared: Partial<PreparedSend>,
    replyTo: string,
  ): EmailParams =>
    messageFor(
      {
        ...input(RECIPIENTS),
        prepared: {
          ...PREPARED,
          ...prepared,
          settings: { ...SETTINGS, replyTo },
        },
      },
      RECIPIENTS[0],
    );

  it("passes the copied addresses to the message", () => {
    expect(message({ cc: ["boss@test.local"] }, "").cc).to.deep.equal([
      "boss@test.local",
    ]);
    expect(message({}, "").cc).to.equal(undefined);
  });

  it("prefers the send's reply-to over the workspace's", () => {
    expect(
      message({ replyTo: "per-send@test.local" }, "workspace@test.local")
        .replyTo,
    ).to.equal("per-send@test.local");
    expect(message({}, "workspace@test.local").replyTo).to.equal(
      "workspace@test.local",
    );
  });
});
