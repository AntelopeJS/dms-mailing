import { expect } from "chai";
import { normalizeAddress, suppressionIdOf } from "../../db";
import type { MailingSuppression } from "../../db";
import { summarizeSuppression } from "../../services/suppressions";

describe("[unit] services/suppressions", () => {
  it("keys an address whatever its case and spaces", () => {
    expect(normalizeAddress("  Ana@Example.COM ")).to.equal("ana@example.com");
    expect(suppressionIdOf("acme", " Ana@Example.COM")).to.equal(
      suppressionIdOf("acme", "ana@example.com"),
    );
    expect(suppressionIdOf("acme", "bob@example.com")).to.not.equal(
      suppressionIdOf("acme", "ana@example.com"),
    );
  });

  it("drops an empty send id from the summary", () => {
    const row: MailingSuppression = {
      _id: "id",
      email: "ana@example.com",
      reason: "manual",
      sendId: "",
      createdAt: new Date(0),
    };
    expect(summarizeSuppression(row)).to.deep.equal({
      id: "id",
      email: "ana@example.com",
      reason: "manual",
      createdAt: new Date(0),
      sendId: undefined,
    });
  });
});
