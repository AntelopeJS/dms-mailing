import { expect } from "chai";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { z } from "zod";
import { checkedNumber, checkedText, parsedBody } from "../helpers/checked";

const localesBodySchema = z.object({
  content: z.object({ locales: z.record(z.string(), z.unknown()) }),
});

const HTTP_OK = 200;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const TABLE = "/api/mailing/tables/templates";
const TEMPLATES = "/api/mailing/templates";

type Client = ReturnType<typeof authorizedClient>;

async function client(): Promise<Client> {
  const session = await ensureOwnerSession();
  return authorizedClient(session.accessToken);
}

async function createTemplate(api: Client, slug: string): Promise<string> {
  const created = await api.post(`${TABLE}/new`, {
    slug,
    name: slug,
    category: "orders",
  });
  expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  return checkedText.parse(created.data._id);
}

function withSubject(subject: string, revision?: number) {
  return {
    content: {
      locales: { en: { subject, preheader: "", blocks: [] } },
    },
    revision,
  };
}

async function revisionOf(api: Client, id: string): Promise<number> {
  const content = await api.get(`${TEMPLATES}/${id}/content`);
  return checkedNumber.parse(content.data.revision);
}

async function versionCount(api: Client, id: string): Promise<number> {
  const history = await api.get(`${TEMPLATES}/${id}/versions`);
  return checkedNumber.parse(history.data.versions.length);
}

describe("[integration] template draft revisions", () => {
  it("refuses a save or a publish behind the stored draft", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-conflict");
    const opened = await revisionOf(api, id);

    const first = await api.post(
      `${TEMPLATES}/${id}/content`,
      withSubject("Tab A", opened),
    );
    expect(first.status, JSON.stringify(first.data)).to.equal(HTTP_OK);
    expect(first.data.revision).to.equal(opened + 1);

    const stale = await api.post(
      `${TEMPLATES}/${id}/content`,
      withSubject("Tab B", opened),
    );
    expect(stale.status).to.equal(HTTP_CONFLICT);
    expect(JSON.stringify(stale.data)).to.contain("draft_conflict");

    const stalePublish = await api.post(`${TEMPLATES}/${id}/publish`, {
      revision: opened,
    });
    expect(stalePublish.status).to.equal(HTTP_CONFLICT);

    const after = await api.get(`${TEMPLATES}/${id}/content`);
    expect(after.data.content.locales.en.subject).to.equal("Tab A");
    expect(after.data.revision).to.equal(first.data.revision);

    const changes = await api.get(`${TEMPLATES}/${id}/changes`);
    expect(changes.data.revision).to.equal(first.data.revision);
    const published = await api.post(`${TEMPLATES}/${id}/publish`, {
      revision: checkedNumber.parse(first.data.revision),
    });
    expect(published.status, JSON.stringify(published.data)).to.equal(HTTP_OK);
  });

  it("reads the workspace policy for missing variables", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-policy");
    const content = await api.get(`${TEMPLATES}/${id}/content`);
    expect(content.data.blockOnMissingVariables).to.be.a("boolean");
  });

  it("answers the template by name, without its stored JSON or modifier data", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-plain-template");
    const saved = await api.post(
      `${TEMPLATES}/${id}/content`,
      withSubject("V1", await revisionOf(api, id)),
    );
    await api.post(`${TEMPLATES}/${id}/publish`, {
      revision: checkedNumber.parse(saved.data.revision),
    });
    await api.post(
      `${TEMPLATES}/${id}/content`,
      withSubject("V2 draft", await revisionOf(api, id)),
    );

    const read = await api.get(`${TEMPLATES}/${id}/content`);
    expect(read.data.template.name).to.equal("content-plain-template");
    expect(read.data.template).to.not.have.any.keys([
      "_internal",
      "json_content",
      "json_draft",
      "json_variables",
      "json_variables_draft",
      "json_test_data",
      "json_published_version",
    ]);
  });
});

describe("[integration] template publish guards", () => {
  it("drops a draft put back as it was published", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-back");
    await api.post(`${TEMPLATES}/${id}/content`, withSubject("Same"));
    await api.post(`${TEMPLATES}/${id}/publish`, {});

    await api.post(`${TEMPLATES}/${id}/content`, withSubject("Other"));
    const back = await api.post(
      `${TEMPLATES}/${id}/content`,
      withSubject("Same"),
    );
    expect(back.data.changes).to.deep.equal([]);
    const content = await api.get(`${TEMPLATES}/${id}/content`);
    expect(content.data.hasDraft).to.equal(false);
    expect(content.data.template.isDraftPending).to.equal(false);
  });

  it("never writes a version without a change", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-no-change");
    await api.post(`${TEMPLATES}/${id}/content`, withSubject("Once"));
    await api.post(`${TEMPLATES}/${id}/publish`, {});

    const again = await api.post(`${TEMPLATES}/${id}/publish`, {});
    expect(again.status).to.equal(HTTP_OK);
    expect(again.data.version).to.equal(1);
    expect(await versionCount(api, id)).to.equal(1);

    await api.post(`${TEMPLATES}/${id}/unpublish`, {});
    const unpublished = await api.get(`${TEMPLATES}/${id}/content`);
    expect(unpublished.data.template.unpublishedAt).to.be.a("string");
    const republished = await api.post(`${TEMPLATES}/${id}/publish`, {});
    expect(republished.data.version).to.equal(1);
    expect(await versionCount(api, id)).to.equal(1);
  });

  it("refuses to discard a template never published", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-discard-new");
    const refused = await api.post(`${TEMPLATES}/${id}/discard`, {});
    expect(refused.status).to.equal(HTTP_CONFLICT);
    expect(JSON.stringify(refused.data)).to.contain("nothing_to_discard");
    const content = await api.get(`${TEMPLATES}/${id}/content`);
    expect(
      Object.keys(parsedBody(content, localesBodySchema).content.locales),
    ).to.deep.equal(["en"]);
  });

  it("refuses to publish a locale without a subject", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-no-subject");
    const refused = await api.post(`${TEMPLATES}/${id}/publish`, {});
    expect(refused.status).to.equal(HTTP_UNPROCESSABLE);
    expect(JSON.stringify(refused.data)).to.contain("empty_subject");
  });
});

describe("[integration] a template stored before the logo became a block", () => {
  const editableSchema = z.object({
    content: z.object({
      locales: z.record(
        z.string(),
        z.object({
          subject: z.string(),
          preheader: z.string(),
          blocks: z.array(z.object({ type: z.string() }).passthrough()),
        }),
      ),
    }),
  });

  async function storeLegacy(id: string): Promise<void> {
    const { GetModel } =
      await import("@antelopejs/interface-database-decorators");
    const { DEFAULT_TENANT_ID } =
      await import("@antelopejs/interface-dms/constants");
    const { TemplateModel } = await import("../../db");
    const legacy = JSON.stringify({
      locales: {
        en: { subject: "Hello", preheader: "", blocks: [] },
        fr: { subject: "Bonjour", preheader: "", blocks: [] },
      },
    });
    await GetModel(TemplateModel, DEFAULT_TENANT_ID).updateFields(id, {
      json_content: legacy,
      json_draft: legacy,
      isDraftPending: true,
    });
  }

  const logosByLocale = (data: unknown): Record<string, number> =>
    Object.fromEntries(
      Object.entries(editableSchema.parse(data).content.locales).map(
        ([code, locale]) => [
          code,
          locale.blocks.filter((block) => block.type === "logo").length,
        ],
      ),
    );

  it("opens every locale with one logo, and keeps one through a save and a publish", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-legacy-logo");
    await storeLegacy(id);

    const opened = await api.get(`${TEMPLATES}/${id}/content`);
    expect(logosByLocale(opened.data)).to.deep.equal({ en: 1, fr: 1 });

    const saved = await api.post(`${TEMPLATES}/${id}/content`, {
      content: editableSchema.parse(opened.data).content,
      revision: await revisionOf(api, id),
    });
    expect(saved.status, JSON.stringify(saved.data)).to.equal(HTTP_OK);
    const reopened = await api.get(`${TEMPLATES}/${id}/content`);
    expect(logosByLocale(reopened.data)).to.deep.equal({ en: 1, fr: 1 });

    const published = await api.post(`${TEMPLATES}/${id}/publish`, {});
    expect(published.status, JSON.stringify(published.data)).to.equal(HTTP_OK);
    const afterPublish = await api.get(`${TEMPLATES}/${id}/content`);
    expect(logosByLocale(afterPublish.data)).to.deep.equal({ en: 1, fr: 1 });
  });

  it("keeps a logo the author removed out of the content, published or not", async () => {
    const api = await client();
    const id = await createTemplate(api, "content-legacy-logo-removed");
    await storeLegacy(id);
    const opened = editableSchema.parse(
      (await api.get(`${TEMPLATES}/${id}/content`)).data,
    );
    const withoutLogo = Object.fromEntries(
      Object.entries(opened.content.locales).map(([code, locale]) => [
        code,
        {
          ...locale,
          blocks: locale.blocks.filter((block) => block.type !== "logo"),
        },
      ]),
    );
    const saved = await api.post(`${TEMPLATES}/${id}/content`, {
      content: { locales: withoutLogo },
      revision: await revisionOf(api, id),
    });
    expect(saved.status, JSON.stringify(saved.data)).to.equal(HTTP_OK);
    expect(
      logosByLocale((await api.get(`${TEMPLATES}/${id}/content`)).data),
    ).to.deep.equal({ en: 0, fr: 0 });
    await api.post(`${TEMPLATES}/${id}/publish`, {});
    expect(
      logosByLocale((await api.get(`${TEMPLATES}/${id}/content`)).data),
    ).to.deep.equal({ en: 0, fr: 0 });
  });
});
