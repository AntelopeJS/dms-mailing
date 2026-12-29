import { expect } from "chai";
import type { MailingSend } from "../../db";
import { sendRow, templateRow } from "../helpers/rows";
import {
  MIN_RANKED_DELIVERIES,
  rowDelta,
  toDomainItem,
  toTemplateItem,
  totalsBy,
} from "../../routes/metrics";
import { comparedSteps, funnelSteps } from "../../services/funnel";
import {
  deliveredSends,
  OPEN_RATE_METRIC,
  tallySends,
  totalsOf,
} from "../helpers/tallies";

const send = (
  status: MailingSend["status"],
  extra: Partial<MailingSend> = {},
): MailingSend =>
  sendRow({
    status,
    templateSlug: "welcome",
    recipientEmail: "a@gmail.com",
    createdAt: new Date("2026-09-01T00:00:00.000Z"),
    opens: status === "opened" ? 1 : 0,
    clicks: 0,
    latencyMs: 0,
    ...extra,
  });

const templates = [
  templateRow({ _id: "t1", slug: "welcome", name: "Welcome" }),
];

describe("[unit] overview rankings against the comparison window", () => {
  it("gives a template its change in open rate", () => {
    const item = toTemplateItem(
      "welcome",
      totalsOf(deliveredSends(10, 6)),
      templates,
      OPEN_RATE_METRIC,
      totalsOf(deliveredSends(10, 4)),
    );
    expect(item).to.deep.include({ value: 60, delta: 50 });
  });

  it("gives a domain its change in open rate", () => {
    const item = toDomainItem(
      "gmail.com",
      totalsOf(deliveredSends(10, 3)),
      totalsOf(deliveredSends(10, 6)),
    );
    expect(item).to.deep.include({ value: 30, delta: -50 });
  });

  it("states no change with the comparison off", () => {
    const item = toDomainItem("gmail.com", totalsOf(deliveredSends(10, 3)));
    expect(item).to.not.have.property("delta");
  });

  it("states no change against a row the window could not rank", () => {
    const thin = totalsOf(deliveredSends(MIN_RANKED_DELIVERIES - 1, 1));
    expect(rowDelta(30, thin, OPEN_RATE_METRIC)).to.equal(null);
    const item = toTemplateItem(
      "welcome",
      totalsOf(deliveredSends(10, 3)),
      templates,
      OPEN_RATE_METRIC,
      thin,
    );
    expect(item).to.not.have.property("delta");
  });

  it("totals the window's sends per row key", () => {
    const totals = totalsBy(
      tallySends(
        [
          ...deliveredSends(2, 1),
          send("delivered", { recipientEmail: "b@outlook.com" }),
        ],
        (row) => row.recipientEmail.split("@")[1] ?? "",
      ),
    );
    expect(totals.get("gmail.com")?.delivered).to.equal(2);
    expect(totals.get("outlook.com")?.delivered).to.equal(1);
  });
});

describe("[unit] overview funnel against the comparison window", () => {
  it("gives each step its compared count and change", () => {
    const steps = comparedSteps(
      funnelSteps(totalsOf(deliveredSends(6, 3)), false),
      funnelSteps(totalsOf(deliveredSends(4, 2)), false),
    );
    const sent = steps.find((step) => step.id === "sent");
    expect(sent).to.deep.include({ count: 6, previousCount: 4, delta: 50 });
    const opened = steps.find((step) => step.id === "opened");
    expect(opened).to.deep.include({ previousCount: 2, delta: 50 });
  });

  it("states the compared count but no change from zero", () => {
    const steps = comparedSteps(
      funnelSteps(totalsOf(deliveredSends(4, 1)), false),
      funnelSteps(totalsOf(deliveredSends(4, 0)), false),
    );
    const opened = steps.find((step) => step.id === "opened");
    expect(opened).to.deep.include({ previousCount: 0 });
    expect(opened).to.not.have.property("delta");
  });

  it("compares no step either window does not measure", () => {
    const steps = comparedSteps(
      funnelSteps(totalsOf(deliveredSends(4, 1)), false),
      funnelSteps(totalsOf([send("sent")]), true),
    );
    const byId = (id: string) => steps.find((step) => step.id === id);
    expect(byId("sent")).to.have.property("previousCount", 1);
    expect(byId("delivered")).to.not.have.property("previousCount");
    expect(byId("opened")).to.not.have.property("delta");
  });
});
