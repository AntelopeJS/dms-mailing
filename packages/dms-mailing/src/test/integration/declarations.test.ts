import { expect } from "chai";
import { z } from "zod";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { authorizedClient } from "../helpers/http";
import type {
  SendImport,
  TemplateCategoryDeclaration,
  TemplateContent,
  TemplateDeclaration,
} from "@antelopejs/interface-dms-mailing";
import { getConfig, setConfig } from "../../config";
import { ensureOwnerSession } from "../helpers/owner";
import { checkedRow } from "../helpers/checked";
import { contentWith, declaration, mailing } from "../helpers/declarations";

const HTTP_OK = 200;
const TABLE = "/api/mailing/tables/templates";
const TEMPLATES = "/api/mailing/templates";
const RECIPIENT = "declared@example.test";
const stamp = Date.now();

type Client = ReturnType<typeof authorizedClient>;

/** `K`, when `P` requires it; `never` when it is optional. */
type RequiredKey<P, K extends keyof P> =
  Record<never, never> extends Pick<P, K> ? never : K;

/**
 * The field DeclareTemplate, DeclareTemplateCategory and ImportSends each
 * require, in that order, as their refusal names it.
 */
const TENANT_FIELDS: [
  RequiredKey<TemplateDeclaration, "tenantId">,
  RequiredKey<TemplateCategoryDeclaration, "tenantId">,
  RequiredKey<SendImport, "tenantId">,
] = ["tenantId", "tenantId", "tenantId"];

async function client(): Promise<Client> {
  const session = await ensureOwnerSession();
  return authorizedClient(session.accessToken);
}

async function versionsOf(api: Client, id: string): Promise<number[]> {
  const history = await api.get(`${TEMPLATES}/${id}/versions`);
  expect(history.status, JSON.stringify(history.data)).to.equal(HTTP_OK);
  return z
    .array(z.object({ version: z.number() }))
    .parse(history.data.versions)
    .map((row) => row.version);
}

async function rowsWithSlug(slug: string): Promise<number> {
  const { GetModel } =
    await import("@antelopejs/interface-database-decorators");
  const { DEFAULT_TENANT_ID } =
    await import("@antelopejs/interface-dms/constants");
  const { TemplateModel } = await import("../../db");
  const rows = await GetModel(TemplateModel, DEFAULT_TENANT_ID).getBy(
    "slug",
    slug,
  );
  return rows.length;
}

describe("[integration] template declarations tenant checks", () => {
  it("rejects blank tenants on all new APIs before writing", async () => {
    const { DeclareTemplate, DeclareTemplateCategory, ImportSends } =
      await mailing();
    const { GetModel } =
      await import("@antelopejs/interface-database-decorators");
    const { SettingsModel, SendModel, SendEventModel } =
      await import("../../db");
    const settings = GetModel(SettingsModel, DEFAULT_TENANT_ID);
    const before = JSON.stringify(await settings.get(DEFAULT_TENANT_ID));
    const events = new SendEventModel(DEFAULT_TENANT_ID);
    const eventCount = await events.stream.count();
    const slug = `invalid-tenant-${stamp}`;
    const { tenantId: _tenantId, ...withoutTenant } = declaration(slug);
    const category = {
      id: `invalid-${stamp}`,
      label: { en: "Invalid tenant" },
      icon: "i-ph-tag",
    };
    const sends = [
      {
        importId: `invalid-${stamp}`,
        templateSlug: slug,
        to: RECIPIENT,
        sentAt: new Date(),
      },
    ];
    const calls = ["", " \t\n "].flatMap((tenantId) => [
      () => DeclareTemplate({ ...withoutTenant, tenantId }),
      () => DeclareTemplateCategory({ ...category, tenantId }),
      () => ImportSends({ sends, tenantId }),
    ]);
    const codes = ["invalid_template", "invalid_category", "invalid_import"];
    for (const [index, call] of calls.entries()) {
      let error: unknown;
      try {
        await call();
      } catch (reason) {
        error = reason;
      }
      expect(error).to.include({ code: codes[index % codes.length] });
      expect(error)
        .to.have.property("message")
        .that.includes(TENANT_FIELDS[index % TENANT_FIELDS.length]);
    }
    expect(await rowsWithSlug(slug)).to.equal(0);
    expect(JSON.stringify(await settings.get(DEFAULT_TENANT_ID))).to.equal(
      before,
    );
    expect(
      await GetModel(SendModel, DEFAULT_TENANT_ID).getBy("templateSlug", slug),
    ).to.deep.equal([]);
    expect(await events.stream.count()).to.equal(eventCount);
    expect(
      await DeclareTemplateCategory({
        ...category,
        id: "orders",
        tenantId: DEFAULT_TENANT_ID,
      }),
    ).to.include({ outcome: "kept" });
    await DeclareTemplate({ ...withoutTenant, tenantId: DEFAULT_TENANT_ID });
    const imported = await ImportSends({ sends, tenantId: DEFAULT_TENANT_ID });
    expect(imported.imported).to.equal(1);
    const importedId = checkedRow(imported.sendIds[0]);
    expect(
      await GetModel(SendModel, DEFAULT_TENANT_ID).get(importedId),
    ).not.to.equal(undefined);
    expect(
      (await new SendEventModel(DEFAULT_TENANT_ID).getBySend(importedId))
        .length,
    ).to.equal(1);
  });
});

describe("[integration] template declarations creating and reading", () => {
  it("creates a live template SendTemplate can use, once", async () => {
    const { DeclareTemplate, SendTemplate } = await mailing();
    const slug = `declared-create-${stamp}`;
    const first = await DeclareTemplate(declaration(slug));
    expect(first).to.include({ slug, outcome: "created", version: 1 });

    const again = await Promise.all([
      DeclareTemplate(declaration(slug)),
      DeclareTemplate(declaration(slug)),
    ]);
    expect(again.map((result) => result.outcome)).to.deep.equal([
      "kept",
      "kept",
    ]);
    expect(await rowsWithSlug(slug)).to.equal(1);

    const { DEFAULT_TENANT_ID } =
      await import("@antelopejs/interface-dms/constants");
    const sent = await SendTemplate(slug, {
      tenantId: DEFAULT_TENANT_ID,
      to: RECIPIENT,
      variables: { customer: { firstName: "Sofie" } },
    });
    expect(sent.status, sent.error).to.not.equal("failed");

    const api = await client();
    const content = await api.get(`${TEMPLATES}/${first.templateId}/content`);
    expect(content.data.template).to.include({
      status: "live",
      name: `Declared ${slug}`,
      category: "orders",
      updatedBy: "Release script",
    });
    expect(content.data.hasDraft).to.equal(false);
    expect(content.data.testData).to.deep.equal({
      customer: { firstName: "Sofie" },
    });
    expect(content.data.publishedVariables).to.have.length(1);
    expect(await versionsOf(api, first.templateId)).to.deep.equal([1]);
  });

  it("reads a declared name in the reader's language and searches it", async () => {
    const { DeclareTemplate } = await mailing();
    const slug = `declared-localized-${stamp}`;
    const declared = await DeclareTemplate(
      declaration(slug, {
        name: { en: `Welcome ${stamp}`, fr: `Bienvenue ${stamp}` },
      }),
    );
    const api = await client();
    const inLocale = (locale: string) => ({
      headers: { "x-content-language": locale },
    });
    const path = `${TEMPLATES}/${declared.templateId}/content`;
    const [en, fr, de] = await Promise.all(
      ["en", "fr", "de"].map((locale) => api.get(path, inLocale(locale))),
    );
    expect(en?.data.template.name).to.equal(`Welcome ${stamp}`);
    expect(fr?.data.template.name).to.equal(`Bienvenue ${stamp}`);
    expect(de?.data.template.name, "falls back to en").to.equal(
      `Welcome ${stamp}`,
    );

    const search = async (text: string, locale: string) => {
      const list = await api.get(
        `${TABLE}/list?limit=20&search=${encodeURIComponent(text)}`,
        inLocale(locale),
      );
      expect(list.status, JSON.stringify(list.data)).to.equal(HTTP_OK);
      return z
        .array(z.object({ _id: z.string(), name: z.string() }))
        .parse(list.data.results)
        .filter((row) => row._id === declared.templateId)
        .map((row) => row.name);
    };
    expect(await search(`Bienvenue ${stamp}`, "fr")).to.deep.equal([
      `Bienvenue ${stamp}`,
    ]);
    expect(await search(`Bienvenue ${stamp}`, "en")).to.deep.equal([]);
    expect(await search(`Welcome ${stamp}`, "en")).to.deep.equal([
      `Welcome ${stamp}`,
    ]);
  });

  it("previews a declared template the way a gallery card asks", async () => {
    const { DeclareTemplate } = await mailing();
    const declared = await DeclareTemplate(
      declaration(`declared-thumbnail-${stamp}`),
    );
    const api = await client();
    const preview = await api.post(
      `${TEMPLATES}/${declared.templateId}/preview`,
      { version: "published" },
    );
    expect(preview.status, JSON.stringify(preview.data)).to.equal(HTTP_OK);
    expect(preview.data).to.include({
      locale: "en",
      subject: "Your order is ready",
    });
    expect(preview.data.html).to.include("Hello Sofie");
  });
});

describe("[integration] template declarations racing, kept and refused", () => {
  it("creates declarations racing on a fresh slug only once", async () => {
    const { DeclareTemplate } = await mailing();
    const slug = `declared-race-${stamp}`;
    const results = await Promise.all(
      Array.from({ length: 4 }, () => DeclareTemplate(declaration(slug))),
    );
    const outcomes = results.map((result) => result.outcome).sort();
    expect(outcomes).to.deep.equal(["created", "kept", "kept", "kept"]);
    expect(results.map((result) => result.version)).to.deep.equal([1, 1, 1, 1]);
    expect(await rowsWithSlug(slug)).to.equal(1);
  });

  it("leaves a template a user edited as it is, whatever the code declares", async () => {
    const { DeclareTemplate } = await mailing();
    const slug = `declared-kept-${stamp}`;
    const created = await DeclareTemplate(declaration(slug));
    const api = await client();
    const saved = await api.post(`${TEMPLATES}/${created.templateId}/content`, {
      content: contentWith("Edited by hand"),
    });
    expect(saved.status, JSON.stringify(saved.data)).to.equal(HTTP_OK);
    await api.post(`${TEMPLATES}/${created.templateId}/publish`, {});

    const redeclared = await DeclareTemplate(
      declaration(slug, {
        name: { en: "Code wants this name" },
        content: contentWith("Code wants this"),
      }),
    );

    expect(redeclared).to.include({ outcome: "kept", version: 2 });
    const content = await api.get(`${TEMPLATES}/${created.templateId}/content`);
    expect(content.data.template.name).to.equal(`Declared ${slug}`);
    expect(content.data.publishedContent.locales.en.subject).to.equal(
      "Edited by hand",
    );
    expect(await versionsOf(api, created.templateId)).to.deep.equal([2, 1]);
  });

  it("keeps a template archived since it was declared", async () => {
    const { DeclareTemplate } = await mailing();
    const slug = `declared-archived-${stamp}`;
    const created = await DeclareTemplate(declaration(slug));
    const api = await client();
    const archived = await api.post(
      `${TEMPLATES}/${created.templateId}/archive`,
      {},
    );
    expect(archived.status, JSON.stringify(archived.data)).to.equal(HTTP_OK);
    const result = await DeclareTemplate(
      declaration(slug, { name: { en: "Again" } }),
    );
    expect(result.outcome).to.equal("kept");
  });

  it("never takes over a template made in the dashboard", async () => {
    const { DeclareTemplate } = await mailing();
    const slug = `declared-dashboard-${stamp}`;
    const api = await client();
    const made = await api.post(`${TABLE}/new`, {
      slug,
      name: "Mine",
      category: "orders",
    });
    expect(made.status, JSON.stringify(made.data)).to.equal(HTTP_OK);
    const result = await DeclareTemplate(declaration(slug));
    expect(result).to.include({ outcome: "kept", version: 0 });
  });

  it("refuses what the dashboard refuses, with the field at fault", async () => {
    const { DeclareTemplate } = await mailing();
    const refusals: [Partial<TemplateDeclaration>, string][] = [
      [{ slug: "Not A Slug" }, "invalid_template"],
      [{ category: "unknown-category" }, "unknown_category"],
      [{ content: contentWith("  ") }, "empty_subject"],
      [{ content: { locales: {} } }, "nothing_to_publish"],
    ];
    for (const [overrides, code] of refusals) {
      const error = await DeclareTemplate(
        declaration(`declared-refused-${stamp}`, overrides),
      ).then(
        () => undefined,
        (reason: unknown) => reason,
      );
      expect(error, JSON.stringify(overrides)).to.have.property("code", code);
    }
    const invalid = await DeclareTemplate(
      declaration(`declared-refused-${stamp}`, { slug: "Bad Slug" }),
    ).catch((reason: unknown) => reason);
    expect(invalid).to.have.property("message").that.matches(/slug/);
  });
});

describe("[integration] template declarations content checks", () => {
  it("refuses a missing locale, an emoji and an undeclared variable, naming the template, before writing", async () => {
    const { DeclareTemplate } = await mailing();
    const slug = `declared-content-${stamp}`;
    const previous = getConfig();
    setConfig({ ...previous, locales: ["en", "fr"] });
    try {
      const inBoth = (french: string): TemplateContent => ({
        locales: {
          en: checkedRow(contentWith("Ready").locales.en),
          fr: checkedRow(contentWith(french).locales.en),
        },
      });
      const refusals: [Partial<TemplateDeclaration>, string, string][] = [
        [{}, "missing_locale", "fr"],
        [{ name: { en: "Ready 🎉" }, content: inBoth("Prêt") }, "emoji", "🎉"],
        [
          { content: inBoth("{{order.number}}") },
          "undeclared_variable",
          "order.number",
        ],
      ];
      for (const [overrides, code, detail] of refusals) {
        const error = await DeclareTemplate(declaration(slug, overrides)).then(
          () => undefined,
          (reason: unknown) => reason,
        );
        expect(error, code).to.have.property("code", code);
        expect(error, code).to.have.property("message").that.includes(slug);
        expect(error, code).to.have.property("message").that.includes(detail);
        expect(await rowsWithSlug(slug), code).to.equal(0);
      }
    } finally {
      setConfig(previous);
    }
  });

  it("checks the content of a slug the workspace already has, which it would keep", async () => {
    const { DeclareTemplate } = await mailing();
    const slug = `declared-kept-checked-${stamp}`;
    const created = await DeclareTemplate(declaration(slug));
    expect(created.outcome).to.equal("created");
    const error = await DeclareTemplate(
      declaration(slug, { name: { en: "Ready 🎉" } }),
    ).then(
      () => undefined,
      (reason: unknown) => reason,
    );
    expect(error).to.have.property("code", "emoji");
  });
});

describe("[integration] template declarations tenant isolation", () => {
  it("isolates declarations and imports with identical keys in different tenants", async () => {
    const { DeclareTemplate, DeclareTemplateCategory, ImportSends } =
      await mailing();
    const { GetModel } =
      await import("@antelopejs/interface-database-decorators");
    const { TemplateModel, SendModel, SendEventModel } =
      await import("../../db");
    const { getSettings } = await import("../../services/settings");
    const slug = `tenant-shared-${stamp}`;
    const tenants = [`mailing-a-${stamp}`, `mailing-b-${stamp}`];
    const templateIds: string[] = [];
    const sendIds: string[] = [];
    for (const tenantId of tenants) {
      await DeclareTemplateCategory({
        tenantId,
        id: "custom",
        label: { en: tenantId },
        icon: "i-ph-tag",
      });
      const template = await DeclareTemplate(
        declaration(slug, {
          tenantId,
          category: "custom",
          content: contentWith(tenantId),
        }),
      );
      templateIds.push(template.templateId);
      const imported = await ImportSends({
        tenantId,
        sends: [
          {
            importId: "same-provider-key",
            templateSlug: slug,
            to: RECIPIENT,
            sentAt: new Date(),
          },
        ],
      });
      sendIds.push(checkedRow(imported.sendIds[0]));
    }
    expect(new Set(templateIds).size).to.equal(2);
    expect(new Set(sendIds).size).to.equal(2);
    for (const [index, tenantId] of tenants.entries()) {
      const other = 1 - index;
      const otherSendId = checkedRow(sendIds[other]);
      const templates = GetModel(TemplateModel, tenantId);
      expect(await templates.get(checkedRow(templateIds[other]))).to.equal(
        undefined,
      );
      expect(
        JSON.parse(checkedRow(await templates.getBySlug(slug)).json_content)
          .locales.en.subject,
      ).to.equal(tenantId);
      expect(
        (await getSettings(tenantId)).categories.find(
          (category) => category.id === "custom",
        )?.label,
      ).to.deep.equal({ en: tenantId });
      expect(await GetModel(SendModel, tenantId).get(otherSendId)).to.equal(
        undefined,
      );
      expect(
        await new SendEventModel(tenantId).getBySend(otherSendId),
      ).to.deep.equal([]);
      expect(
        (
          await new SendEventModel(tenantId).getBySend(
            checkedRow(sendIds[index]),
          )
        ).length,
      ).to.equal(1);
    }
  });
});
