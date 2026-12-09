import { expect } from "chai";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { COMPONENT_LEVELS } from "@antelopejs/interface-dms";
import { anatomyOf, type MailingComponentName } from "../../pages/anatomy";

const SOURCE_ROOT = join(__dirname, "..", "..");
const META_CALL = /CustomComponent\("(\w+)"\)\s*\.meta\(/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? entry.name === "test"
        ? []
        : sourceFiles(join(dir, entry.name))
      : entry.name.endsWith(".ts")
        ? [join(dir, entry.name)]
        : [],
  );
}

const declared = sourceFiles(SOURCE_ROOT).flatMap((file) => {
  const source = readFileSync(file, "utf8");
  return [...source.matchAll(META_CALL)].map((match) => ({
    name: match[1] as MailingComponentName,
    source,
  }));
});

describe("[unit] custom component anatomy", () => {
  it("finds the module's custom components", () => {
    expect(declared.length).to.be.greaterThan(0);
  });

  for (const { name, source } of declared) {
    it(`${name} declares a level and what it is made of`, () => {
      const anatomy = anatomyOf(name);
      expect(COMPONENT_LEVELS).to.include(anatomy?.level);
      expect(anatomy?.madeOf?.length).to.be.greaterThan(0);
      expect(source, `${name}'s .meta() spreads its anatomy`).to.match(
        new RegExp(`(anatomyOf|permissionMeta)\\(\\s*"${name}"`),
      );
    });
  }
});
