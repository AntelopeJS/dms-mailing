import { expect } from "chai";
import { blockSchema } from "../../validation/templates.schema";

const LOGO = {
  id: "logo",
  type: "logo",
  format: "full",
  variant: "auto",
  align: "center",
  width: "auto",
  visibleIf: null,
};

describe("[unit] validation/templates.schema logo block", () => {
  it("accepts every format, variant, alignment and the auto width", () => {
    for (const format of ["full", "collapsed"]) {
      for (const variant of ["light", "dark", "auto"]) {
        for (const align of ["left", "center", "right"]) {
          const parsed = blockSchema.safeParse({
            ...LOGO,
            format,
            variant,
            align,
          });
          expect(parsed.success, `${format} ${variant} ${align}`).to.equal(
            true,
          );
        }
      }
    }
  });

  it("accepts the whole pixel width from 40 to 520 and no other: a bound off by one fails it", () => {
    const accepted = (width: number | string | null) =>
      blockSchema.safeParse({ ...LOGO, width }).success;
    expect([40, 200, 520].map(accepted)).to.deep.equal([true, true, true]);
    expect(
      [39, 521, 0, -40, 200.5, "200", "wide", null].map(accepted),
    ).to.deep.equal([false, false, false, false, false, false, false, false]);
  });

  it("refuses a logo without the options a mail needs", () => {
    for (const missing of ["format", "variant", "align", "width"]) {
      const block = Object.fromEntries(
        Object.entries(LOGO).filter(([key]) => key !== missing),
      );
      expect(blockSchema.safeParse(block).success, missing).to.equal(false);
    }
    expect(blockSchema.safeParse({ ...LOGO, format: "icon" }).success).to.equal(
      false,
    );
    expect(
      blockSchema.safeParse({ ...LOGO, variant: "sepia" }).success,
    ).to.equal(false);
  });

  it("does not store an image address: an extra src is dropped, never kept", () => {
    const parsed = blockSchema.parse({ ...LOGO, src: "https://x.test/l.png" });
    expect(parsed).to.not.have.property("src");
  });
});
