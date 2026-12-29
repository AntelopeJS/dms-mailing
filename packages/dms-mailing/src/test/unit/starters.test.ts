import type { FooterBlock } from "@antelopejs/interface-dms-mailing";
import { expect } from "chai";
import { z } from "zod";
import { collectContentVariablePaths, contentSystemPaths } from "../../engine";
import {
  findStarter,
  STARTER_TEMPLATES,
  starterFields,
} from "../../services/starters";
import { templateContentSchema } from "../../validation/templates.schema";
import { checkedText } from "../helpers/checked";

/** The order confirmation starter, whose test data holds amounts and lines. */
function orderStarter() {
  const starter = findStarter("order-confirmed");
  if (!starter) throw new Error("no order-confirmed starter");
  return starter;
}

describe("[unit] services/starters", () => {
  for (const starter of STARTER_TEMPLATES) {
    it(`ships "${starter.id}" as content the editor can save back`, () => {
      expect(() => templateContentSchema.parse(starter.content)).to.not.throw();
    });

    it(`opens every locale of "${starter.id}" with the full, automatic, centred logo: a starter without one sends a mail with no logo`, () => {
      expect(Object.keys(starter.content.locales).length).to.be.greaterThan(0);
      for (const locale of Object.values(starter.content.locales)) {
        expect(locale.blocks[0]).to.deep.include({
          type: "logo",
          format: "full",
          variant: "auto",
          align: "center",
          width: "auto",
        });
      }
    });

    it(`gives the transactional "${starter.id}" a footer without unsubscribe link`, () => {
      expect(contentSystemPaths(starter.content)).to.deep.equal([]);
      for (const locale of Object.values(starter.content.locales)) {
        const footer = locale.blocks.find(
          (block): block is FooterBlock => block.type === "footer",
        );
        expect(footer?.text.trim(), starter.id).to.not.equal("");
      }
    });

    it(`declares every variable "${starter.id}" uses`, () => {
      const declared = starter.variables.map((variable) => variable.path);
      for (const path of collectContentVariablePaths(starter.content)) {
        expect(declared, path).to.include(path);
      }
    });
  }

  it("starts a template as a never-published draft", () => {
    const fields = starterFields(STARTER_TEMPLATES[0]);
    expect(fields).to.deep.include({
      json_content: "",
      isDraftPending: true,
      publishedVersion: 0,
    });
  });

  const orderTestDataSchema = z.object({
    order: z.object({
      total: z.string(),
      lines: z.array(z.object({ name: z.string() })),
    }),
  });
  const orderTestData = (locale?: string) =>
    orderTestDataSchema.parse(
      JSON.parse(
        checkedText.parse(starterFields(orderStarter(), locale).json_test_data),
      ),
    ).order;

  it("writes the test amounts the way the workspace locale writes them", () => {
    expect(orderTestData().total).to.equal("€1,556.00");
    expect(orderTestData("fr").total.replace(/\s/g, " ")).to.equal(
      "1 556,00 €",
    );
    expect(orderTestData("not_a_locale").total).to.equal("€1,556.00");
  });

  it("writes the test texts in the workspace locale's language", () => {
    expect(orderTestData().lines[0]?.name).to.equal(
      "Ergo chair · Graphite × 4",
    );
    expect(orderTestData("fr-BE").lines[0]?.name).to.equal(
      "Fauteuil ergonomique · Graphite × 4",
    );
    expect(orderTestData("de").lines[0]?.name).to.equal(
      "Ergo chair · Graphite × 4",
    );
  });
});
