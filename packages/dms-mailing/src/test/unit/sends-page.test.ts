import { expect } from "chai";
import { SendsPageController } from "../../pages/sends";

describe("[unit] pages/sends row click", () => {
  it("opens a send in a right drawer with a link of its own", async () => {
    const { options } = await SendsPageController.table.serialize();
    const details = options?.rowActions?.custom?.find(
      (action) => action.isDefault,
    );
    expect(details?.target).to.deep.include({
      type: "drawer",
      direction: "right",
      deepLink: true,
      notFound: {},
    });
    expect(details?.target).to.not.have.property("size");
  });
});
