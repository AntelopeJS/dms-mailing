import { DEFAULT_TENANT_ID as tenantId } from "@antelopejs/interface-dms/constants";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type {
  SendTemplateParams,
  SendTemplateResult,
} from "@antelopejs/interface-dms-mailing";
import { expect } from "chai";
import { SendModel, SuppressionModel } from "../../db";
import { recordEmailEvent } from "../../services/events";
import {
  isProviderFailing,
  providerHealthOf,
} from "../../services/provider-banner";
import { suppressAddress } from "../../services/suppressions";
import { checkedRow } from "../helpers/checked";
import { declaration, mailing } from "../helpers/declarations";
import { capturedMail } from "../helpers/mail-store";
import { insertSend } from "../helpers/rows";
import { newTenant, seedSend } from "../helpers/automation";

const SECOND_MS = 1000;
const stamp = Date.now();
const slug = `recipients-${stamp}`;
const address = (name: string) => `${name}-${stamp}@example.test`;

interface Outcome {
  statuses: SendTemplateResult["status"][];
  recipients: string[];
  /** Every address the SMTP server was told to deliver to. */
  reached: string[];
}

async function send(
  params: Pick<SendTemplateParams, "to" | "cc" | "replyTo">,
): Promise<Outcome> {
  const { SendTemplate } = await mailing();
  const before = capturedMail().length;
  const result = await SendTemplate(slug, {
    tenantId,
    variables: { customer: { firstName: "Sofie" } },
    ...params,
  });
  const results = result.results ?? [result];
  const sends = GetModel(SendModel, tenantId);
  const rows = await Promise.all(
    results.map(async ({ sendId }) => checkedRow(await sends.get(sendId))),
  );
  return {
    statuses: results.map(({ status }) => status),
    recipients: rows.map((row) => row.recipientEmail),
    reached: capturedMail()
      .slice(before)
      .flatMap((mail) => mail.to)
      .map((path) => path.replace(/^<|>$/g, "")),
  };
}

describe("[integration] send recipients", () => {
  const blocked = address("blocked");

  before(async () => {
    const { DeclareTemplate } = await mailing();
    await DeclareTemplate(declaration(slug));
    await suppressAddress(tenantId, { email: blocked, reason: "manual" });
  });

  it("checks each address of a list or of a named address against the suppression list", async () => {
    const ok = address("ok");
    expect(await send({ to: `${ok}, ${blocked}` })).to.deep.equal({
      statuses: ["sent", "suppressed"],
      recipients: [ok, blocked],
      reached: [ok],
    });
    expect(await send({ to: `Marie <${blocked}>` })).to.deep.equal({
      statuses: ["suppressed"],
      recipients: [blocked],
      reached: [],
    });
    const { reached } = await send({
      to: ok,
      cc: [`Marie <${blocked}>`, `${address("cc")}; ${blocked}`],
    });
    expect(reached).to.have.members([ok, address("cc")]);
  });

  it("sends only to texts that are one address", async () => {
    const ok = address("strict");
    const other = address("other");
    const twoLines = `${ok}\r\nBcc: ${other}`;
    for (const params of [
      { to: twoLines },
      { to: { email: twoLines, name: "Marie" } },
      { to: ok, cc: [twoLines] },
      { to: ok, replyTo: twoLines },
    ])
      expect(await send(params)).to.deep.include({
        statuses: ["failed"],
        reached: [],
      });
    const named = await send({
      to: { email: ok, name: `Marie" <${other}>, "B` },
    });
    expect(named).to.deep.include({ statuses: ["sent"], reached: [ok] });
  });

  it("still sends to a padded, a named and an international address, in order, next to an unusable one", async () => {
    const [padded, named] = [address("padded"), address("named")];
    const international = `josé-${stamp}@münchen.test`;
    const outcome = await send({
      to: [` ${padded} `, "nobody", `"Curie, M." <${named}>`, international],
    });
    expect(outcome.statuses).to.deep.equal(["sent", "failed", "sent", "sent"]);
    expect(outcome.recipients).to.deep.equal([
      padded,
      "nobody",
      named,
      international,
    ]);
    expect(outcome.reached).to.have.length(3);
  });

  it("honours an entry that holds the whole text a send was made with", async () => {
    const text = `Marie <${address("legacy")}>`;
    await GetModel(SuppressionModel, tenantId).add(tenantId, {
      email: text,
      reason: "hard_bounce",
    });
    expect(await send({ to: text })).to.deep.include({
      statuses: ["suppressed"],
      reached: [],
    });
  });

  it("lists the address, not the text around it, once a send made with a name bounces", async () => {
    const bounced = address("bounced");
    const messageId = `bounced-${stamp}`;
    await insertSend(GetModel(SendModel, tenantId), {
      templateId: "template",
      templateSlug: slug,
      locale: "en",
      requestedLocale: "",
      templateVersion: 1,
      recipientEmail: `Marie <${bounced}>`,
      status: "sent",
      stage: "in_progress",
      providerMessageId: messageId,
      latencyMs: 1,
      json_variables: "{}",
      opens: 0,
      clicks: 0,
      isTest: false,
    });
    await recordEmailEvent(tenantId, {
      provider: "smtp",
      messageId,
      type: "bounced",
      at: new Date(),
      details: { bounceType: "hard" },
    });
    expect(await send({ to: bounced })).to.deep.include({
      statuses: ["suppressed"],
      reached: [],
    });
  });
});

describe("[integration] a send refused over its content", () => {
  it("logs nothing, not even for its suppressed recipient", async () => {
    const workspace = await newTenant();
    const blocked = address("refused-blocked");
    const { DeclareTemplate, SendTemplate } = await mailing();
    await DeclareTemplate(
      declaration(slug, { tenantId: workspace, category: "" }),
    );
    await suppressAddress(workspace, { email: blocked, reason: "manual" });
    const refusal = await SendTemplate(slug, {
      tenantId: workspace,
      to: [blocked, address("refused")],
      content: { locales: {} },
    }).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(refusal).to.have.property("code", "invalid_content");
    expect(await GetModel(SendModel, workspace).getAll()).to.deep.equal([]);
  });
});

describe("[integration] provider health of a workspace", () => {
  it("blames the provider neither for a refused address nor for fewer failures than it had", async () => {
    const blocked = address("blocked");
    const workspace = await newTenant();
    const { DeclareTemplate, SendTemplate } = await mailing();
    await DeclareTemplate(
      declaration(slug, { tenantId: workspace, category: "" }),
    );
    await SendTemplate(slug, {
      tenantId: workspace,
      to: ["nobody", "nowhere", "no address"],
      variables: { customer: { firstName: "Sofie" } },
    });
    const refused = await providerHealthOf(workspace, new Date());
    expect(refused.recentFailures).to.equal(0);

    await suppressAddress(workspace, { email: blocked, reason: "manual" });
    await SendTemplate(slug, {
      tenantId: workspace,
      to: Array.from({ length: 28 }, () => blocked),
      variables: { customer: { firstName: "Sofie" } },
    });
    const aSecondAgo = new Date(Date.now() - SECOND_MS);
    for (let index = 0; index < 3; index++)
      await seedSend(workspace, {
        createdAt: aSecondAgo,
        status: "failed",
        stage: "problem",
        error: "550 Policy",
      });
    const failing = await providerHealthOf(workspace, new Date());
    expect(failing).to.deep.include({ recentFailures: 3, recentSends: 3 });
    expect(isProviderFailing(failing)).to.equal(true);
  });
});
