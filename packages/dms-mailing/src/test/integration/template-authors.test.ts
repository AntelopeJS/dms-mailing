import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { z } from "zod";
import { TemplateModel, TemplateVersionModel } from "../../db";
import { checkedRow, checkedText, parsedBody } from "../helpers/checked";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession, OWNER_CREDENTIALS } from "../helpers/owner";

const HTTP_OK = 200;
const TABLE = "/api/mailing/tables/templates";
const TEMPLATES = "/api/mailing/templates";
const SLUG = `authored-${Date.now()}`;

const publishedVersionSchema = z.object({ publishedBy: z.string() });
const authorsSchema = z.object({
  updatedBy: z.string(),
  draftUpdatedBy: z.string(),
  publishedBy: z.string(),
});
const contentSchema = z.object({ template: authorsSchema });
const versionsSchema = z.object({
  versions: z.array(z.object({ publishedBy: z.string() })),
});
const listSchema = z.object({
  results: z.array(z.object({ _id: z.string(), updatedBy: z.string() })),
});

function draft(subject: string) {
  return {
    content: { locales: { en: { subject, preheader: "", blocks: [] } } },
  };
}

describe("[integration] template authors", () => {
  it("stores the member who edits and publishes by user id, and names them on every read", async () => {
    const api = authorizedClient((await ensureOwnerSession()).accessToken);
    const owner = checkedRow(
      await GetModel(UserModel).getByEmail(OWNER_CREDENTIALS.email),
    );
    const created = await api.post(`${TABLE}/new`, {
      slug: SLUG,
      name: SLUG,
      category: "orders",
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const id = checkedText.parse(created.data._id);
    await api.post(`${TEMPLATES}/${id}/content`, draft("Published"));
    const published = await api.post(`${TEMPLATES}/${id}/publish`, {});
    expect(published.status, JSON.stringify(published.data)).to.equal(HTTP_OK);
    await api.post(`${TEMPLATES}/${id}/content`, draft("Pending"));

    const stored = checkedRow(
      await GetModel(TemplateModel, DEFAULT_TENANT_ID).get(id),
    );
    const versions = await GetModel(
      TemplateVersionModel,
      DEFAULT_TENANT_ID,
    ).listForTemplate(id);
    expect({
      updatedBy: stored.updatedBy,
      draftUpdatedBy: stored.draftUpdatedBy,
      publishedBy: stored.publishedBy,
      latestVersion: publishedVersionSchema.parse(
        JSON.parse(stored.json_published_version ?? "{}"),
      ).publishedBy,
      versions: versions.map((version) => version.publishedBy),
    }).to.deep.equal({
      updatedBy: owner._id,
      draftUpdatedBy: owner._id,
      publishedBy: owner._id,
      latestVersion: owner._id,
      versions: [owner._id],
    });

    const name = owner.name || owner.email;
    const content = await api.get(`${TEMPLATES}/${id}/content`);
    expect(parsedBody(content, contentSchema).template).to.deep.equal({
      updatedBy: name,
      draftUpdatedBy: name,
      publishedBy: name,
    });
    const history = await api.get(`${TEMPLATES}/${id}/versions`);
    expect(
      parsedBody(history, versionsSchema).versions.map(
        (version) => version.publishedBy,
      ),
    ).to.deep.equal([name]);
    const list = await api.get(`${TABLE}/list?limit=50&search=${SLUG}`);
    const row = parsedBody(list, listSchema).results.find(
      (result) => result._id === id,
    );
    expect(row?.updatedBy).to.equal(name);
  });

  it("names the member who edits a template from the table, in its name or only in its category", async () => {
    const api = authorizedClient((await ensureOwnerSession()).accessToken);
    const owner = checkedRow(
      await GetModel(UserModel).getByEmail(OWNER_CREDENTIALS.email),
    );
    const slug = `${SLUG}-table`;
    const created = await api.post(`${TABLE}/new`, { slug, name: slug });
    const id = checkedText.parse(created.data._id);
    const templates = GetModel(TemplateModel, DEFAULT_TENANT_ID);
    for (const category of ["billing", "orders"]) {
      await templates.updateFields(id, { updatedBy: "Billing module" });
      const answer = await api.put(
        `${TABLE}/edit?id=${id}`,
        { name: { en: "Renamed" }, category },
        { headers: { "x-content-language": "*" } },
      );
      expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
      const stored = checkedRow(await templates.get(id));
      expect(stored.updatedBy).to.equal(owner._id);
    }
  });
});
