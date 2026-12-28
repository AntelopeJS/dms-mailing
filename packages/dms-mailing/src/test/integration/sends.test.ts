import { expect } from "chai";
import { z } from "zod";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { checkedText } from "../helpers/checked";

const HTTP_OK = 200;
const TABLE = "/api/mailing/tables/templates";

describe("[integration] sends test e-mails", () => {
  it("sends a test e-mail through the SMTP fixture and logs it", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const created = await client.post(`${TABLE}/new`, {
      slug: "test-send",
      name: "Test send",
      category: "orders",
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const id = checkedText.parse(created.data._id);
    const sent = await client.post(`/api/mailing/templates/${id}/test-send`, {
      to: ["sofie@example.test"],
      locale: "en",
      data: { customer: { firstName: "Sofie" }, detailsUrl: "https://x" },
    });
    expect(sent.status, JSON.stringify(sent.data)).to.equal(HTTP_OK);
    expect(sent.data.results[0].status).to.be.oneOf(["sent", "queued"]);

    const detail = await client.get(
      `/api/mailing/sends/${sent.data.results[0].sendId}`,
    );
    expect(detail.status).to.equal(HTTP_OK);
    expect(detail.data.send.isTest).to.equal(true);
    expect(detail.data.send.templateSlug).to.equal("test-send");
    expect(detail.data.events[0].type).to.equal(detail.data.send.status);
  });
});

describe("[integration] sends variable blocking, replay and metrics", () => {
  it("lists a send in the sends table and renders it", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const list = await client.get("/api/mailing/tables/sends/list");
    expect(list.status, JSON.stringify(list.data)).to.equal(HTTP_OK);
    const [original] = z
      .array(z.object({ _id: z.string() }))
      .parse(list.data.results);
    const html = await client.get(`/api/mailing/sends/${original._id}/html`);
    expect(html.status).to.equal(HTTP_OK);
    expect(html.data.html).to.include("<!DOCTYPE html>");
  });

  it("reads the provider as connected", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const provider = await client.get("/api/mailing/provider");
    expect(provider.status).to.equal(HTTP_OK);
    expect(provider.data.connected).to.equal(true);
  });
});
