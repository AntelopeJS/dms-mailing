import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { TemplateModel } from "../../db";
import { checkedNumber, checkedText } from "../helpers/checked";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";

const HTTP_OK = 200;
const HTTP_CONFLICT = 409;
const ROUNDS = 10;
const TABLE = "/api/mailing/tables/templates";
const TEMPLATES = "/api/mailing/templates";
const stamp = Date.now();

type Client = ReturnType<typeof authorizedClient>;

async function client(): Promise<Client> {
  return authorizedClient((await ensureOwnerSession()).accessToken);
}

const creation = (slug: string) => ({ slug, name: slug, category: "orders" });

async function createTemplate(api: Client, slug: string): Promise<string> {
  const created = await api.post(`${TABLE}/new`, creation(slug));
  expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  return checkedText.parse(created.data._id);
}

const withSubject = (subject: string, revision?: number) => ({
  content: { locales: { en: { subject, preheader: "", blocks: [] } } },
  revision,
});

async function revisionOf(api: Client, id: string): Promise<number> {
  const content = await api.get(`${TEMPLATES}/${id}/content`);
  return checkedNumber.parse(content.data.revision);
}

describe("[integration] template draft writes that meet", () => {
  it("lets one of two saves behind the same draft through, and tells the other", async () => {
    const api = await client();
    const id = await createTemplate(api, `draft-race-${stamp}`);
    for (let round = 0; round < ROUNDS; round++) {
      const revision = await revisionOf(api, id);
      const answers = await Promise.all(
        ["A", "B"].map((tab) =>
          api.post(
            `${TEMPLATES}/${id}/content`,
            withSubject(`${tab} ${round}`, revision),
          ),
        ),
      );
      expect(answers.map(({ status }) => status)).to.have.members([
        HTTP_OK,
        HTTP_CONFLICT,
      ]);
    }
  });

  it("saves a draft while its test data is saved too", async () => {
    const api = await client();
    const id = await createTemplate(api, `draft-data-${stamp}`);
    for (let round = 0; round < ROUNDS; round++) {
      const revision = await revisionOf(api, id);
      const answers = await Promise.all([
        api.post(
          `${TEMPLATES}/${id}/content`,
          withSubject(`Round ${round}`, revision),
        ),
        api.post(`${TEMPLATES}/${id}/test-data`, { data: { round } }),
      ]);
      expect(answers.map(({ status }) => status)).to.deep.equal([
        HTTP_OK,
        HTTP_OK,
      ]);
    }
  });

  it("refuses to discard a draft saved since the editor read it", async () => {
    const api = await client();
    const id = await createTemplate(api, `draft-discard-${stamp}`);
    await api.post(`${TEMPLATES}/${id}/content`, withSubject("Live"));
    await api.post(`${TEMPLATES}/${id}/publish`, {});
    await api.post(`${TEMPLATES}/${id}/content`, withSubject("Mine"));
    const revision = await revisionOf(api, id);
    await api.post(`${TEMPLATES}/${id}/content`, withSubject("Theirs"));
    const stale = await api.post(`${TEMPLATES}/${id}/discard`, { revision });
    expect(stale.status).to.equal(HTTP_CONFLICT);
    expect(JSON.stringify(stale.data)).to.contain("draft_conflict");
    const kept = await api.get(`${TEMPLATES}/${id}/content`);
    expect(kept.data.content.locales.en.subject).to.equal("Theirs");
    const current = await api.post(`${TEMPLATES}/${id}/discard`, {
      revision: checkedNumber.parse(kept.data.revision),
    });
    expect(current.status).to.equal(HTTP_OK);
  });
});

describe("[integration] a template creation that fails half-way", () => {
  it("leaves no template, so the slug can be used again", async () => {
    const api = await client();
    const slug = `half-created-${stamp}`;
    const seeding = mock.method(
      TemplateModel.prototype,
      "updateFields",
      async () => {
        seeding.mock.restore();
        throw new Error("The database went away");
      },
    );
    const failed = await api.post(`${TABLE}/new`, creation(slug));
    expect(failed.status).to.not.equal(HTTP_OK);
    const model = GetModel(TemplateModel, DEFAULT_TENANT_ID);
    expect(await model.getBySlug(slug)).to.equal(undefined);
    await createTemplate(api, slug);
  });
});

describe("[integration] an archived template restored", () => {
  it("dates the end of its calls from the archive, not from an older unpublish", async () => {
    const api = await client();
    const id = await createTemplate(api, `archived-${stamp}`);
    const model = GetModel(TemplateModel, DEFAULT_TENANT_ID);
    const longAgo = new Date("2026-02-01T00:00:00.000Z");
    await api.post(`${TEMPLATES}/${id}/content`, withSubject("Live"));
    await api.post(`${TEMPLATES}/${id}/publish`, {});
    await model.updateFields(id, { unpublishedAt: longAgo });
    await api.post(`${TEMPLATES}/${id}/archive`, {});
    const archivedAt = (await model.get(id))?.unpublishedAt;
    expect(archivedAt).to.be.greaterThan(longAgo);
    await api.post(`${TEMPLATES}/${id}/restore`, {});
    await api.post(`${TEMPLATES}/${id}/archive`, {});
    expect((await model.get(id))?.unpublishedAt).to.deep.equal(archivedAt);
  });
});
