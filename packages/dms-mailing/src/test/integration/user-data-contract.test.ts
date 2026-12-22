import { expect } from "chai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  assertUserDataContract,
  type UserDataSubject,
} from "@antelopejs/interface-dms/user-data-contract";
import {
  MailingRetentionRun,
  MailingSend,
  MailingSettings,
  MailingSuppression,
  MailingTemplate,
  MailingTemplateVersion,
  MailingWebhookStatus,
  SendEventModel,
  SendModel,
  TemplateModel,
} from "../../db";
import { memberAuthor } from "../../services/authors";
import { suppressAddress } from "../../services/suppressions";
import { publishTemplate } from "../../services/template-lifecycle";
import {
  blankContent,
  blankFields,
  initializeTemplate,
  saveDraft,
} from "../../services/templates";
import { checkedRow } from "../helpers/checked";
import { allEvents } from "../helpers/send-events";
import { contentWith, declaration, mailing } from "../helpers/declarations";

const stamp = Date.now();
const SEND_SLUG = `user-data-contract-send-${stamp}`;
const VARIABLES = { customer: { firstName: "Sofie" } };
const OTHER_ADDRESS = `other-${stamp}@example.test`;
const COPIED_ADDRESS = `copied-${stamp}@example.test`;
const FIRST_SUBJECT = "First subject";
const SECOND_SUBJECT = "Second subject";

async function sendTo(
  to: string,
  cc: string[] = [],
): Promise<{ sendId: string }> {
  const { SendTemplate } = await mailing();
  const result = await SendTemplate(SEND_SLUG, {
    tenantId: DEFAULT_TENANT_ID,
    to,
    cc,
    variables: VARIABLES,
  });
  return { sendId: result.sendId };
}

async function storeSends({
  userId,
  email,
  tenantId,
}: UserDataSubject): Promise<void> {
  const own = await sendTo(email);
  await new SendEventModel(tenantId).stream.append([
    {
      sendId: own.sendId,
      type: "delivered",
      at: new Date(),
      json_details: JSON.stringify({ recipient: email }),
    },
  ]);
  await sendTo(OTHER_ADDRESS, [email, COPIED_ADDRESS]);
  const resolved = await sendTo(OTHER_ADDRESS);
  const replay = await sendTo(OTHER_ADDRESS);
  await GetModel(SendModel, tenantId).markReplayed(resolved.sendId, {
    replayedBy: replay.sendId,
    resolvedBy: userId,
  });
}

async function storeSuppressions({
  userId,
  email,
  tenantId,
}: UserDataSubject): Promise<void> {
  await suppressAddress(tenantId, { email, reason: "hard_bounce" });
  await suppressAddress(tenantId, {
    email: `manual-${stamp}@example.test`,
    reason: "manual",
    createdBy: userId,
  });
}

async function storeTemplate({
  userId,
  name,
  email,
  tenantId,
}: UserDataSubject) {
  const author = memberAuthor({ _id: userId, name, email });
  const templates = GetModel(TemplateModel, tenantId);
  const [id] = await templates.insertFields({
    slug: `user-data-contract-template-${stamp}`,
    name: { en: "Contract template" },
    category: "orders",
  });
  await initializeTemplate(
    tenantId,
    id,
    author,
    blankFields(blankContent("en")),
  );
  for (const subject of [FIRST_SUBJECT, SECOND_SUBJECT]) {
    const draft = { content: contentWith(subject), variables: [] };
    await saveDraft(
      tenantId,
      checkedRow(await templates.get(id)),
      draft,
      author,
    );
    await publishTemplate(
      tenantId,
      checkedRow(await templates.get(id)),
      author,
    );
  }
  await saveDraft(
    tenantId,
    checkedRow(await templates.get(id)),
    { content: contentWith("Draft subject"), variables: [] },
    author,
  );
}

/** The events, which the contract does not scan: it reads tables only. */
async function eventsNaming(email: string) {
  const events = await allEvents(new SendEventModel(DEFAULT_TENANT_ID));
  return events.filter((event) => JSON.stringify(event).includes(email));
}

describe("[integration] user data contract", () => {
  before(async () => {
    const { DeclareTemplate } = await mailing();
    await DeclareTemplate(declaration(SEND_SLUG));
  });

  it("erases every row naming a deleted user and exports every tenant row", async () => {
    let email = "";
    await assertUserDataContract({
      userData: "erased",
      tables: [
        MailingSend,
        MailingSuppression,
        MailingTemplate,
        MailingTemplateVersion,
        MailingSettings,
        MailingRetentionRun,
        MailingWebhookStatus,
      ],
      store: async (subject) => {
        await storeSends(subject);
        await storeSuppressions(subject);
        await storeTemplate(subject);
        email = subject.email;
        expect(await eventsNaming(email)).to.have.length(1);
      },
    });
    expect(await eventsNaming(email)).to.deep.equal([]);
  });
});
