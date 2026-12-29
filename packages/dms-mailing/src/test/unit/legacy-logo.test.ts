import type {
  Block,
  LogoBlock,
  TemplateContent,
} from "@antelopejs/interface-dms-mailing";
import { expect } from "chai";
import type { MailingTemplateVersion } from "../../db";
import { committedVersionOf } from "../../db/models/template-versions.model";
import { diffContents } from "../../engine";
import {
  parseContent,
  parseVersionContent,
  pendingChanges,
  workingContent,
} from "../../services/templates";
import {
  CONTENT_FORMAT_VERSION,
  LEGACY_LOGO_BLOCK_ID,
  serializeContent,
  storedContentSchema,
  upgradeStoredContent,
} from "../../validation/stored-content.schema";
import { parseStored } from "../../validation/stored.schema";
import { templateRow } from "../helpers/rows";

const LEGACY_LOGO: LogoBlock = {
  id: LEGACY_LOGO_BLOCK_ID,
  type: "logo",
  format: "full",
  variant: "auto",
  align: "center",
  width: "auto",
  visibleIf: null,
};

const heading = (id: string, text: string): Block => ({
  id,
  type: "heading",
  text,
  align: "left",
  size: 24,
  visibleIf: null,
});

const nested: Block = {
  id: "gate",
  type: "if",
  condition: { path: "vip", operator: "truthy", value: "" },
  children: [heading("inside", "Inside")],
  elseChildren: [heading("outside", "Outside")],
  visibleIf: null,
};

/** What a template with two locales held in its columns before the logo was a block. */
const LEGACY_JSON = JSON.stringify({
  locales: {
    en: {
      subject: "Hello",
      preheader: "",
      blocks: [heading("title", "Hi"), nested],
    },
    fr: {
      subject: "Bonjour",
      preheader: "",
      blocks: [heading("title", "Salut")],
    },
  },
});

const LEGACY_UPGRADED: TemplateContent = {
  locales: {
    en: {
      subject: "Hello",
      preheader: "",
      blocks: [LEGACY_LOGO, heading("title", "Hi"), nested],
    },
    fr: {
      subject: "Bonjour",
      preheader: "",
      blocks: [LEGACY_LOGO, heading("title", "Salut")],
    },
  },
};

function versionRow(
  fields: Partial<MailingTemplateVersion> = {},
): MailingTemplateVersion {
  return {
    _id: "version",
    templateId: "template",
    version: 1,
    json_content: LEGACY_JSON,
    json_variables: "[]",
    locales: "en,fr",
    publishedAt: new Date(0),
    publishedBy: "",
    json_changes: "[]",
    ...fields,
  };
}

const logosOf = (content: TemplateContent): Record<string, number> =>
  Object.fromEntries(
    Object.entries(content.locales).map(([code, locale]) => [
      code,
      locale.blocks.filter((block) => block.type === "logo").length,
    ]),
  );

describe("[unit] content stored before the logo became a block", () => {
  it("opens every locale with the logo block in every column that holds content", () => {
    const committed = committedVersionOf({
      json_published_version: JSON.stringify(versionRow({ version: 2 })),
    });
    if (!committed) throw new Error("the committed version row was not read");
    const reads = [
      parseContent(templateRow({ json_content: LEGACY_JSON })),
      workingContent(templateRow({ json_draft: LEGACY_JSON })),
      parseVersionContent(versionRow({ version: 1 })),
      parseVersionContent(versionRow({ version: 2 })),
      parseVersionContent(committed),
    ];
    expect(reads).to.have.lengthOf(5);
    for (const read of reads) expect(read).to.deep.equal(LEGACY_UPGRADED);
  });

  it("gives each locale its own logo and none to the blocks inside an if", () => {
    const read = parseContent(templateRow({ json_content: LEGACY_JSON }));
    expect(logosOf(read)).to.deep.equal({ en: 1, fr: 1 });
    expect(read.locales.en?.blocks.map((block) => block.id)).to.deep.equal([
      LEGACY_LOGO_BLOCK_ID,
      "title",
      "gate",
    ]);
  });

  it("reads the same content every time it reads one stored row", () => {
    const row = templateRow({ json_content: LEGACY_JSON });
    expect(parseContent(row)).to.deep.equal(parseContent(row));
    expect(
      diffContents(
        parseVersionContent(versionRow({ version: 1 })),
        parseVersionContent(versionRow({ version: 2 })),
      ),
    ).to.deep.equal([]);
  });

  it("sees no pending change in a legacy draft of a legacy published content", () => {
    const row = templateRow({
      status: "live",
      publishedVersion: 1,
      json_content: LEGACY_JSON,
      json_draft: LEGACY_JSON,
    });
    expect(pendingChanges(row)).to.deep.equal([]);
  });

  it("adds no second logo when a read content is stored and read again", () => {
    const once = parseContent(templateRow({ json_content: LEGACY_JSON }));
    const twice = parseContent(
      templateRow({ json_content: serializeContent(once) }),
    );
    const thrice = parseContent(
      templateRow({ json_content: serializeContent(twice) }),
    );
    expect(twice).to.deep.equal(once);
    expect(thrice).to.deep.equal(once);
    expect(logosOf(thrice)).to.deep.equal({ en: 1, fr: 1 });
  });

  it("reads back with no logo content that was stored without one", () => {
    const blank: TemplateContent = {
      locales: {
        en: { subject: "", preheader: "", blocks: [heading("h", "Hi")] },
      },
    };
    const read = parseContent(
      templateRow({ json_content: serializeContent(blank) }),
    );
    expect(read).to.deep.equal(blank);
    expect(logosOf(read)).to.deep.equal({ en: 0 });
  });

  it("keeps a logo the author moved below another block where it is", () => {
    const moved: TemplateContent = {
      locales: {
        en: {
          subject: "",
          preheader: "",
          blocks: [heading("h", "Hi"), LEGACY_LOGO],
        },
      },
    };
    const read = parseContent(
      templateRow({ json_content: serializeContent(moved) }),
    );
    expect(read.locales.en?.blocks.map((block) => block.type)).to.deep.equal([
      "heading",
      "logo",
    ]);
  });

  it("reads a content with no locale as it is", () => {
    expect(
      parseContent(templateRow({ json_content: '{"locales":{}}' })),
    ).to.deep.equal({ locales: {} });
  });

  it("keeps every extra key of a legacy content next to the logo", () => {
    const read = parseStored(
      '{"locales":{"en":{"subject":"","preheader":"","blocks":[],"theme":"dark"}},"layout":1}',
      storedContentSchema,
      "template content",
    );
    expect(read).to.deep.equal({
      locales: {
        en: {
          subject: "",
          preheader: "",
          blocks: [LEGACY_LOGO],
          theme: "dark",
        },
      },
      layout: 1,
    });
  });
});

describe("[unit] serializeContent and the content format marker", () => {
  it("writes the format version the reader recognises, and the reader drops it", () => {
    const written: unknown = JSON.parse(serializeContent(LEGACY_UPGRADED));
    expect(written).to.deep.include({ formatVersion: CONTENT_FORMAT_VERSION });
    expect(
      parseStored(
        serializeContent(LEGACY_UPGRADED),
        storedContentSchema,
        "template content",
      ),
    ).to.deep.equal(LEGACY_UPGRADED);
  });

  it("is the marker upgradeStoredContent keys on: a version present leaves the content alone", () => {
    const unmarked: TemplateContent = {
      locales: { en: { subject: "", preheader: "", blocks: [] } },
    };
    expect(
      upgradeStoredContent(unmarked, CONTENT_FORMAT_VERSION),
    ).to.deep.equal(unmarked);
    expect(upgradeStoredContent(unmarked, undefined)).to.deep.equal({
      locales: { en: { subject: "", preheader: "", blocks: [LEGACY_LOGO] } },
    });
  });

  it("does not mutate the content it upgrades", () => {
    const content: TemplateContent = {
      locales: { en: { subject: "", preheader: "", blocks: [] } },
    };
    upgradeStoredContent(content, undefined);
    expect(content.locales.en?.blocks).to.deep.equal([]);
  });
});
