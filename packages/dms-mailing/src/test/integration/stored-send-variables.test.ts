import { expect } from "chai";
import { ownerClient } from "../helpers/owner";
import { checkedText } from "../helpers/checked";
import { liveTemplate } from "../helpers/templates";

const HTTP_OK = 200;
const HTTP_SERVER_ERROR = 500;
const DETAILS = "/api/mailing/templates";

async function sentTestEmail(slug: string) {
  const client = await ownerClient();
  const id = await liveTemplate(client, slug, "Order {{order.id}}");
  const sent = await client.post(`${DETAILS}/${id}/test-send`, {
    to: ["stored@example.test"],
    locale: "en",
    data: { order: { id: 7 } },
  });
  expect(sent.status, JSON.stringify(sent.data)).to.equal(HTTP_OK);
  return { client, sendId: checkedText.parse(sent.data.results[0].sendId) };
}

async function storeVariables(sendId: string, json_variables: string) {
  const { GetModel } =
    await import("@antelopejs/interface-database-decorators");
  const { DEFAULT_TENANT_ID } =
    await import("@antelopejs/interface-dms/constants");
  const { SendModel } = await import("../../db");
  await GetModel(SendModel, DEFAULT_TENANT_ID).update(sendId, {
    json_variables,
  });
}

describe("[integration] a send's stored variables", () => {
  it("renders the sent e-mail with the variables it stored", async () => {
    const { client, sendId } = await sentTestEmail("stored-variables-kept");
    const html = await client.get(`/api/mailing/sends/${sendId}/html`);
    expect(html.status, JSON.stringify(html.data)).to.equal(HTTP_OK);
    expect(html.data.subject).to.equal("[TEST] Order 7");
  });

  it("refuses a send whose stored variables are not a JSON object", async () => {
    const { client, sendId } = await sentTestEmail("stored-variables-wrong");
    await storeVariables(sendId, '"order 7"');
    const html = await client.get(`/api/mailing/sends/${sendId}/html`);
    expect(html.status).to.equal(HTTP_SERVER_ERROR);
  });
});
