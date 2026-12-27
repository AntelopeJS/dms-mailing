import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { z } from "zod";
import { ATTENTION_JOB } from "../../crons/attention";
import { TemplateModel } from "../../db";
import { blankContent, blankFields } from "../../services/templates";
import { newTenant } from "../helpers/automation";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { checkedText } from "../helpers/checked";

const HTTP_OK = 200;
const TABLE = "/api/mailing/tables/templates";
const TEMPLATES = "/api/mailing/templates";
const ATTENTION_FILTER = "filter_needsAttention=is:true";

type Client = ReturnType<typeof authorizedClient>;

const attentionRowSchema = z.object({ _id: z.string(), attention: z.string() });

type AttentionRow = z.infer<typeof attentionRowSchema>;

async function client(): Promise<Client> {
  const session = await ensureOwnerSession();
  return authorizedClient(session.accessToken);
}

async function liveTemplate(api: Client, slug: string): Promise<string> {
  const created = await api.post(`${TABLE}/new`, { slug, name: slug });
  expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  const id = checkedText.parse(created.data._id);
  await publish(api, id, "Published");
  return id;
}

async function publish(api: Client, id: string, subject: string) {
  await api.post(`${TEMPLATES}/${id}/content`, {
    content: { locales: { en: { subject, preheader: "", blocks: [] } } },
  });
  const published = await api.post(`${TEMPLATES}/${id}/publish`, {});
  expect(published.status, JSON.stringify(published.data)).to.equal(HTTP_OK);
}

async function attentionRow(
  api: Client,
  slug: string,
): Promise<AttentionRow | undefined> {
  const list = await api.get(
    `${TABLE}/list?limit=20&search=${slug}&${ATTENTION_FILTER}`,
  );
  expect(list.status, JSON.stringify(list.data)).to.equal(HTTP_OK);
  return z.array(attentionRowSchema).parse(list.data.results)[0];
}

describe("[integration] templates needing attention", () => {
  it("lists a live template no real send used, test sends aside, until one does", async () => {
    const api = await client();
    const slug = `attention-unsent-${Date.now()}`;
    const id = await liveTemplate(api, slug);

    const flagged = await attentionRow(api, slug);
    expect(flagged?._id).to.equal(id);
    expect(flagged?.attention).to.equal("never_sent");

    const tested = await api.post(`${TEMPLATES}/${id}/test-send`, {
      to: ["attention-test@example.test"],
    });
    expect(tested.status, JSON.stringify(tested.data)).to.equal(HTTP_OK);
    await publish(api, id, "Published again");
    expect((await attentionRow(api, slug))?.attention).to.equal("never_sent");

    const sent = await api.post(`${TEMPLATES}/${id}/send`, {
      to: ["attention@example.test"],
    });
    expect(sent.status, JSON.stringify(sent.data)).to.equal(HTTP_OK);
    expect(await attentionRow(api, slug)).to.equal(undefined);
  });
});

describe("[integration] hourly attention refresh", () => {
  it("goes on to the other workspaces when one fails", async () => {
    const templates = await Promise.all(
      [await newTenant(), await newTenant()].map(async (tenantId) => {
        const model = GetModel(TemplateModel, tenantId);
        const [id] = await model.insertFields({
          ...blankFields(blankContent("en")),
          slug: "never-sent",
          name: { en: "Never sent" },
          status: "live",
        });
        return { model, id };
      }),
    );
    const read = mock.method(TemplateModel.prototype, "getAll", async () => {
      read.mock.restore();
      throw new Error("This workspace cannot be read");
    });
    await ATTENTION_JOB.run();
    const stored = await Promise.all(
      templates.map(({ model, id }) => model.get(id)),
    );
    expect(stored.map((template) => template?.attention)).to.include(
      "never_sent",
    );
  });
});
