import { expect } from "chai";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { z } from "zod";
import { checkedRow, checkedText, parsedBody } from "../helpers/checked";
import { listedTemplates } from "../helpers/listed";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const TABLE = "/api/mailing/tables/templates";
const DETAILS = "/api/mailing/templates";

const blankContentSchema = z.object({
  content: z.object({
    locales: z.object({
      en: z.object({
        subject: z.string(),
        blocks: z.array(
          z.object({
            type: z.string(),
            unsubscribeLabel: z.string(),
            preferencesLabel: z.string(),
          }),
        ),
      }),
    }),
  }),
});

type Client = ReturnType<typeof authorizedClient>;

async function client(): Promise<Client> {
  const session = await ensureOwnerSession();
  return authorizedClient(session.accessToken);
}

async function models() {
  const { GetModel } =
    await import("@antelopejs/interface-database-decorators");
  const { DEFAULT_TENANT_ID } =
    await import("@antelopejs/interface-dms/constants");
  const { TemplateModel, TemplateVersionModel } = await import("../../db");
  return {
    templates: GetModel(TemplateModel, DEFAULT_TENANT_ID),
    versions: GetModel(TemplateVersionModel, DEFAULT_TENANT_ID),
  };
}

async function create(api: Client, slug: string): Promise<string> {
  const created = await api.post(`${TABLE}/new`, {
    slug,
    name: slug,
    category: "orders",
  });
  expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  return checkedText.parse(created.data._id);
}

async function publish(api: Client, id: string): Promise<void> {
  await api.post(`${DETAILS}/${id}/content`, {
    content: {
      locales: { en: { subject: "Published", preheader: "", blocks: [] } },
    },
  });
  const published = await api.post(`${DETAILS}/${id}/publish`, {});
  expect(published.status, JSON.stringify(published.data)).to.equal(HTTP_OK);
}

const remove = (api: Client, id: string) =>
  api.delete(`${TABLE}/delete?id=${id}`);

async function hasSends(
  api: Client,
  slug: string,
  id: string,
): Promise<boolean | undefined> {
  const list = await api.get(`${TABLE}/list?limit=20&search=${slug}`);
  expect(list.status, JSON.stringify(list.data)).to.equal(HTTP_OK);
  return listedTemplates(list).find((row) => row._id === id)?.hasSends;
}

describe("[integration] templates table creation", () => {
  it("creates a blank template with only a footer and lists it", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const created = await client.post(`${TABLE}/new`, {
      slug: "order-confirmed",
      name: "Order confirmed",
      category: "orders",
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);

    const list = await client.get(`${TABLE}/list?limit=100`);
    expect(list.status).to.equal(HTTP_OK);
    const row = checkedRow(
      listedTemplates(list).find((item) => item.slug === "order-confirmed"),
    );
    expect(row.status).to.equal("draft");
    expect(row.locales).to.equal("en");

    const content = await client.get(
      `/api/mailing/templates/${row._id}/content`,
    );
    expect(content.status).to.equal(HTTP_OK);
    const blank = parsedBody(content, blankContentSchema).content.locales.en;
    expect(blank.blocks.map((block) => block.type)).to.deep.equal(["footer"]);
    const [footer] = blank.blocks;
    expect(footer?.unsubscribeLabel, "transactional footer").to.equal("");
    expect(footer?.preferencesLabel, "transactional footer").to.equal("");
    expect(blank.subject).to.equal("");
    expect(content.data.variables).to.deep.equal([]);
  });

  it("answers the creation with the row of the seeded template", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const created = await client.post(`${TABLE}/new`, {
      slug: "answers-row",
      name: "Answers row",
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    expect(created.data).to.include({ slug: "answers-row" });
    expect(created.data._id).to.be.a("string");

    const content = await client.get(
      `/api/mailing/templates/${created.data._id}/content`,
    );
    expect(content.status).to.equal(HTTP_OK);
  });
});

describe("[integration] templates table edits", () => {
  it("keeps the slug when only the name and category are edited", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const created = await client.post(`${TABLE}/new`, {
      slug: "keeps-slug",
      name: "Keeps slug",
      category: "orders",
    });
    const id = checkedText.parse(created.data._id);
    const edited = await client.put(`${DETAILS}/${id}/details`, {
      slug: "keeps-slug",
      name: "Renamed",
      category: "billing",
    });
    expect(edited.status, JSON.stringify(edited.data)).to.equal(HTTP_OK);
    const row = await client.get(`${TABLE}/get?id=${id}`);
    expect(row.data.slug).to.equal("keeps-slug");
    expect(row.data.name).to.equal("Renamed");
    expect(row.data.category).to.equal("billing");
  });
});

describe("[integration] templates table deletion guards", () => {
  it("refuses to delete a live template, and a sent archived one", async () => {
    const api = await client();
    const id = await create(api, "fix-l2-delete-live");
    await publish(api, id);

    const live = await remove(api, id);
    expect(live.status).to.equal(HTTP_CONFLICT);
    expect(JSON.stringify(live.data)).to.contain("template_in_use");

    const sent = await api.post(`${DETAILS}/${id}/test-send`, {
      to: ["sofie@example.test"],
      locale: "en",
    });
    expect(sent.status, JSON.stringify(sent.data)).to.equal(HTTP_OK);
    await api.post(`${DETAILS}/${id}/archive`, {});
    const archived = await remove(api, id);
    expect(archived.status).to.equal(HTTP_CONFLICT);
    expect(JSON.stringify(archived.data)).to.contain("template_was_sent");
    expect(await hasSends(api, "fix-l2-delete-live", id)).to.equal(true);
    const { templates } = await models();
    expect(await templates.get(id)).to.not.equal(undefined);
  });

  it("deletes an archived template never sent, with its versions", async () => {
    const api = await client();
    const id = await create(api, "fix-l2-delete-archived");
    await publish(api, id);
    const archive = await api.post(`${DETAILS}/${id}/archive`, {});
    expect(archive.status, JSON.stringify(archive.data)).to.equal(HTTP_OK);
    const { templates, versions } = await models();
    expect(await versions.listForTemplate(id)).to.have.length.greaterThan(0);

    expect(await hasSends(api, "fix-l2-delete-archived", id)).to.equal(false);

    const deleted = await remove(api, id);
    expect(deleted.status, JSON.stringify(deleted.data)).to.equal(HTTP_OK);
    expect(await templates.get(id)).to.equal(undefined);
    expect(await versions.listForTemplate(id)).to.deep.equal([]);
  });
});

describe("[integration] templates table category and rename guards", () => {
  it("refuses a table edit that blanks the name in every language", async () => {
    const api = await client();
    const id = await create(api, "fix-l2-edit-guards");
    const all = { headers: { "x-content-language": "*" } };
    const blankEverywhere = await api.put(
      `${TABLE}/edit?id=${id}`,
      { name: { en: " ", fr: "" }, category: "orders" },
      all,
    );
    expect(blankEverywhere.status).to.be.at.least(HTTP_BAD_REQUEST);
    const row = await api.get(`${TABLE}/get?id=${id}`);
    expect(row.data.name).to.equal("fix-l2-edit-guards");
  });

  it("renames in the reader's language and keeps the others", async () => {
    const api = await client();
    const id = await create(api, "localized-rename");
    const inFrench = { headers: { "x-content-language": "fr" } };
    const renamed = await api.put(
      `${DETAILS}/${id}/details`,
      { name: "Renommé", category: "orders" },
      inFrench,
    );
    expect(renamed.status, JSON.stringify(renamed.data)).to.equal(HTTP_OK);
    const fr = await api.get(`${TABLE}/get?id=${id}`, inFrench);
    const en = await api.get(`${TABLE}/get?id=${id}`);
    expect(fr.data.name).to.equal("Renommé");
    expect(en.data.name).to.equal("localized-rename");

    const all = { headers: { "x-content-language": "*" } };
    const record = await api.get(`${TABLE}/get?id=${id}`, all);
    expect(record.data.name).to.deep.equal({
      en: "localized-rename",
      fr: "Renommé",
    });
    const edited = await api.put(
      `${TABLE}/edit?id=${id}`,
      { name: { en: "Renamed", fr: "Renommé" }, category: "billing" },
      all,
    );
    expect(edited.status, JSON.stringify(edited.data)).to.equal(HTTP_OK);
    expect((await api.get(`${TABLE}/get?id=${id}`)).data.name).to.equal(
      "Renamed",
    );
  });
});
