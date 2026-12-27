import { expect } from "chai";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import type {
  SendTemplateParams,
  VariableDefinition,
} from "@antelopejs/interface-dms-mailing";
import { sendTemplateAction } from "../../automation/send-template-action";
import { SendError } from "../../services/send-error";
import { saveSettings } from "../../services/settings";
import { dryRunOf, newTenant, stepCtx } from "../helpers/automation";
import { contentWith, declaration, mailing } from "../helpers/declarations";
import { authorizedClient } from "../helpers/http";
import { capturedMail } from "../helpers/mail-store";
import { ensureOwnerSession } from "../helpers/owner";

const HTTP_OK = 200;
const HTTP_UNPROCESSABLE = 422;
const SLUG = "required-rule";

const FIRST_NAME: VariableDefinition = {
  path: "customer.firstName",
  type: "string",
  required: false,
};
const ORDER: VariableDefinition = {
  path: "order.id",
  type: "string",
  required: true,
};

/** A workspace that refuses incomplete sends, with one live template: its text reads `customer.firstName`, and never `order.id`. */
async function refusingWorkspace(): Promise<string> {
  const { DeclareTemplate } = await mailing();
  const tenantId = await newTenant();
  await DeclareTemplate(
    declaration(SLUG, { tenantId, variables: [FIRST_NAME, ORDER] }),
  );
  await saveSettings(tenantId, { blockOnMissingVariables: true });
  return tenantId;
}

/** How a send ended: its status, or the refusal and the variables it names. */
async function outcomeOf(run: Promise<{ status: string }>): Promise<string> {
  try {
    return (await run).status;
  } catch (error) {
    if (error instanceof SendError) return `${error.code}: ${error.message}`;
    throw error;
  }
}

/** The outcome of a real send and of a simulated one, for the same call. */
async function bothOutcomes(
  params: Pick<SendTemplateParams, "tenantId" | "variables"> & { to: string },
): Promise<string[]> {
  const input = { ...params, slug: SLUG };
  return [
    await outcomeOf(sendTemplateAction.execute(input, stepCtx())),
    await outcomeOf(
      dryRunOf(sendTemplateAction)(input, stepCtx("procedure-1", true)),
    ),
  ];
}

describe("[integration] required variables under Refuse the send", () => {
  it("sends without an optional variable the e-mail uses, a blank in its place", async () => {
    const tenantId = await refusingWorkspace();
    const to = "optional-missing@example.test";

    expect(
      await bothOutcomes({ tenantId, to, variables: { order: { id: "A1" } } }),
    ).to.deep.equal(["sent", "sent"]);

    const mail = capturedMail().find((message) =>
      message.to.some((address) => address.includes(to)),
    );
    expect(mail?.text).to.contain("Hello");
    expect(mail?.text).to.not.contain("customer.firstName");
  });

  it("refuses without a required variable the e-mail does not use, and names it", async () => {
    const tenantId = await refusingWorkspace();

    expect(
      await bothOutcomes({
        tenantId,
        to: "required-missing@example.test",
        variables: { customer: { firstName: "Ann" } },
      }),
    ).to.deep.equal([
      "missing_variables: order.id",
      "missing_variables: order.id",
    ]);
  });
});

describe("[integration] the declarations a send is checked against", () => {
  const slug = "required-versions";
  const url = `/api/mailing/templates`;
  let id = "";
  let client: ReturnType<typeof authorizedClient>;

  before(async () => {
    client = authorizedClient((await ensureOwnerSession()).accessToken);
    const { DeclareTemplate } = await mailing();
    ({ templateId: id } = await DeclareTemplate(
      declaration(slug, { variables: [FIRST_NAME] }),
    ));
    await saveSettings(DEFAULT_TENANT_ID, { blockOnMissingVariables: true });
  });

  after(() =>
    saveSettings(DEFAULT_TENANT_ID, { blockOnMissingVariables: false }),
  );

  it("checks a send with its own content against the published ones, a test against the draft's, a send again against its version's", async () => {
    const { SendTemplate } = await mailing();
    const call = {
      tenantId: DEFAULT_TENANT_ID,
      to: "required-versions@example.test",
    };
    const original = await SendTemplate(slug, call);
    const drafted = await client.post(`${url}/${id}/variables`, {
      variables: [FIRST_NAME, ORDER],
    });
    expect(drafted.status, JSON.stringify(drafted.data)).to.equal(HTTP_OK);

    const own = await SendTemplate(slug, {
      ...call,
      content: contentWith("Its own content"),
    });
    expect(own.status).to.equal("sent");
    const test = await client.post(`${url}/${id}/test-send`, {
      to: [call.to],
      data: {},
    });
    expect(test.status).to.equal(HTTP_UNPROCESSABLE);

    const published = await client.post(`${url}/${id}/publish`, {});
    expect(published.status, JSON.stringify(published.data)).to.equal(HTTP_OK);
    const again = await client.post(
      `/api/mailing/sends/${original.sendId}/replay`,
      {},
    );
    expect(again.status, JSON.stringify(again.data)).to.equal(HTTP_OK);
  });
});
