import { expect } from "chai";
import { COMPONENT_LEVELS } from "@antelopejs/interface-dms";
import { MAILING_COMPONENTS, MAILING_ANATOMY } from "../../pages/anatomy";
import "../../pages/editor";
import "../../pages/overview";
import "../../pages/sends";
import "../../pages/templates";

describe("[unit] custom component anatomy", () => {
  it("builds every described component with mailingComponent", () => {
    expect([...MAILING_COMPONENTS.keys()].sort()).to.deep.equal(
      [...MAILING_ANATOMY.keys()].sort(),
    );
  });

  for (const name of MAILING_ANATOMY.keys()) {
    it(`${name} declares a level and what it is made of`, () => {
      const metadata = MAILING_COMPONENTS.get(name)?.metadata;
      expect(COMPONENT_LEVELS).to.include(metadata?.level);
      expect(metadata?.madeOf?.length).to.be.greaterThan(0);
    });
  }
});
