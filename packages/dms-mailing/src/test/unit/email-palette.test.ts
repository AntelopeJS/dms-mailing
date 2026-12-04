import { parseDesign } from "@antelopejs/dms-design";
import { expect } from "chai";
import { emailPaletteOf } from "../../services/email-palette";

function srgbToken(hex: string) {
  return {
    $type: "color",
    $value: {
      colorSpace: "srgb",
      components: [1, 3, 5].map(
        (index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255,
      ),
    },
  };
}

const TERRACOTTA = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step) => [
    step,
    srgbToken(step === 400 ? "#e07a4f" : step < 400 ? "#fbe9e1" : "#2a1006"),
  ]),
);

const FILES = new Map([
  [
    "theme.json",
    JSON.stringify({
      resolver: "design.resolver.json",
      roles: { primary: "terracotta" },
    }),
  ],
  [
    "design.resolver.json",
    JSON.stringify({
      version: "2025.10",
      sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
      resolutionOrder: [{ $ref: "#/sets/base" }],
    }),
  ],
  ["base.tokens.json", JSON.stringify({ color: { terracotta: TERRACOTTA } })],
]);

describe("[unit] services/email-palette", () => {
  it("is the DMS default with no project design: the cyan action, its ink and the AA footer grey", () => {
    expect(emailPaletteOf()).to.include({
      action: "#4dd9e6",
      actionInk: "#03171b",
      footer: "#666d74",
    });
  });

  it("follows the project's primary: a palette that ignores the project's design fails it", () => {
    const project = parseDesign((file) => FILES.get(file));
    expect(project).to.not.equal(undefined);
    const palette = emailPaletteOf(project);
    expect(palette.action).to.equal("#e07a4f");
    expect(palette.actionInk).to.not.equal(emailPaletteOf().actionInk);
  });

  it("refuses a value that is not a color, so a design token cannot write markup into the fallback e-mail; a palette that passes any compiled value through fails it", () => {
    const hostile = new Map(FILES);
    hostile.set(
      "base.tokens.json",
      JSON.stringify({
        color: { terracotta: TERRACOTTA },
        ui: {
          bg: {
            $type: "fontFamily",
            $value: ['"><img src=x onerror=alert(1)>'],
          },
        },
      }),
    );
    const project = parseDesign((file) => hostile.get(file));
    expect(project).to.not.equal(undefined);
    expect(() => emailPaletteOf(project)).to.throw(/--ui-bg/);
  });
});
