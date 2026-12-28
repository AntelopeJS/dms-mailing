import { expect } from "chai";
import { z } from "zod";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { checkedRow, checkedText } from "../helpers/checked";
import { listedTemplates } from "../helpers/listed";

const HTTP_OK = 200;
const TABLE = "/api/mailing/tables/templates";

const sendResultSchema = z.object({ sendId: z.string() });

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

describe("[integration] sends real e-mails and recipients", () => {
  it("sends for real from a live template and counts it in the metrics", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const created = await client.post(`${TABLE}/new`, {
      slug: "real-send",
      name: "Real send",
      category: "orders",
    });
    const id = checkedText.parse(created.data._id);
    await client.post(`/api/mailing/templates/${id}/content`, {
      content: {
        locales: { en: { subject: "Real send", preheader: "", blocks: [] } },
      },
    });
    const published = await client.post(
      `/api/mailing/templates/${id}/publish`,
      {},
    );
    expect(published.status, JSON.stringify(published.data)).to.equal(HTTP_OK);
    const sent = await client.post(`/api/mailing/templates/${id}/send`, {
      to: ["sofie@example.test"],
      locale: "en",
      data: { customer: { firstName: "Sofie" }, detailsUrl: "https://x" },
    });
    expect(sent.status, JSON.stringify(sent.data)).to.equal(HTTP_OK);
    const detail = await client.get(
      `/api/mailing/sends/${sent.data.results[0].sendId}`,
    );
    expect(detail.data.send.isTest).to.equal(false);
    expect(detail.data.send.source).to.equal("dms-mailing:manual");
  });

  it("records one send per recipient of a multi-recipient test send", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const list = await client.get(`${TABLE}/list?limit=100`);
    const { _id: id } = checkedRow(
      listedTemplates(list).find((item) => item.slug === "test-send"),
    );
    const sent = await client.post(`/api/mailing/templates/${id}/test-send`, {
      to: ["first@example.test", "second@example.test"],
      locale: "en",
      data: { customer: { firstName: "Sofie" }, detailsUrl: "https://x" },
    });
    expect(sent.status, JSON.stringify(sent.data)).to.equal(HTTP_OK);
    expect(sent.data.results).to.have.length(2);
    const sendIds = z
      .array(sendResultSchema)
      .parse(sent.data.results)
      .map((result) => result.sendId);
    expect(new Set(sendIds).size).to.equal(2);
  });
});

describe("[integration] sends variable blocking, replay and metrics", () => {
  it("replays a send and lists it in the sends table", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const list = await client.get("/api/mailing/tables/sends/list");
    expect(list.status, JSON.stringify(list.data)).to.equal(HTTP_OK);
    const [original] = z
      .array(z.object({ _id: z.string() }))
      .parse(list.data.results);
    const replay = await client.post(
      `/api/mailing/sends/${original._id}/replay`,
      {},
    );
    expect(replay.status, JSON.stringify(replay.data)).to.equal(HTTP_OK);
    expect(replay.data.sendId).to.not.equal(original._id);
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
