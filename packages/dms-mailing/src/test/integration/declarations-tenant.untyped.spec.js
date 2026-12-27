"use strict";

const { expect } = require("chai");
const { DEFAULT_TENANT_ID } = require("@antelopejs/interface-dms/constants");
const { declaration } = require("../helpers/declarations");

const stamp = Date.now();
const slug = `untyped-tenant-${stamp}`;

async function refusalOf(call) {
  try {
    await call();
  } catch (reason) {
    return reason;
  }
  return undefined;
}

describe("[integration] declarations called from JavaScript without a tenant", () => {
  it("refuses each call before writing", async () => {
    const {
      DeclareTemplate,
      DeclareTemplateCategory,
      ImportSends,
    } = require("@antelopejs/interface-dms-mailing");
    const { GetModel } = require("@antelopejs/interface-database-decorators");
    const { TemplateModel } = require("../../db");
    const { tenantId: _tenantId, ...withoutTenant } = declaration(slug);
    const calls = [
      ["invalid_template", () => DeclareTemplate(withoutTenant)],
      [
        "invalid_category",
        () =>
          DeclareTemplateCategory({
            id: `untyped-${stamp}`,
            label: { en: "Untyped tenant" },
            icon: "i-ph-tag",
          }),
      ],
      [
        "invalid_import",
        () =>
          ImportSends({
            sends: [
              {
                importId: `untyped-${stamp}`,
                templateSlug: slug,
                to: "untyped@example.test",
                sentAt: new Date(),
              },
            ],
          }),
      ],
    ];
    for (const [code, call] of calls) {
      const error = await refusalOf(call);
      expect(error, code).to.include({ code });
      expect(error, code).to.have.property("message").that.includes("tenantId");
    }
    const rows = await GetModel(TemplateModel, DEFAULT_TENANT_ID).getBy(
      "slug",
      slug,
    );
    expect(rows).to.deep.equal([]);
  });
});

describe("[integration] ImportSends called from JavaScript with a null date", () => {
  it("refuses it instead of reading it as 1970", async () => {
    const { ImportSends } = require("@antelopejs/interface-dms-mailing");
    const send = {
      importId: `null-date-${stamp}`,
      templateSlug: slug,
      to: "untyped@example.test",
    };
    const calls = [
      [
        "sends.0.sentAt",
        () =>
          ImportSends({
            tenantId: DEFAULT_TENANT_ID,
            sends: [{ ...send, sentAt: null }],
          }),
      ],
      [
        "sends.0.events.0.at",
        () =>
          ImportSends({
            tenantId: DEFAULT_TENANT_ID,
            sends: [
              {
                ...send,
                sentAt: new Date(),
                events: [{ type: "opened", at: null }],
              },
            ],
          }),
      ],
    ];
    for (const [path, call] of calls) {
      const error = await refusalOf(call);
      expect(error, path).to.include({ code: "invalid_import" });
      expect(error, path).to.have.property("message").that.includes(path);
    }
  });
});
