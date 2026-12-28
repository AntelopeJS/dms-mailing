import type { SendStatus } from "@antelopejs/interface-dms-mailing";
import { expect } from "chai";
import type { SendSummary } from "../../db";
import { summaryRow } from "../helpers/rows";
import { tallySends } from "../helpers/tallies";
import {
  crossesThreshold,
  type ProblemNotificationInput,
  problemRate,
  problemsIdempotencyKey,
  problemsNotification,
  problemWindowOf,
  shouldNotify,
} from "../../services/notify";

const INPUT: ProblemNotificationInput = {
  sendId: "send-1",
  templateSlug: "welcome",
  type: "bounced",
  isTest: false,
};

const AT = new Date("2026-10-11T14:20:00.000Z");

const summary = (status: SendStatus, isTest = false): SendSummary =>
  summaryRow({ status, isTest });

describe("[unit] services/notify", () => {
  it("only weighs the problems of real sends", () => {
    expect(shouldNotify(INPUT)).to.equal(true);
    expect(shouldNotify({ ...INPUT, type: "spam" })).to.equal(true);
    expect(shouldNotify({ ...INPUT, type: "opened" })).to.equal(false);
    expect(shouldNotify({ ...INPUT, isTest: true })).to.equal(false);
  });

  it("counts a template's hour without its tests", () => {
    const window = problemWindowOf(
      tallySends([
        summary("bounced"),
        summary("failed"),
        summary("delivered"),
        summary("bounced", true),
      ]),
    );
    expect(window).to.deep.equal({ sends: 3, problems: 2 });
    expect(problemRate(window)).to.equal(67);
  });

  it("alerts past a count and a share of the hour's sends", () => {
    expect(crossesThreshold({ sends: 3, problems: 2 })).to.equal(false);
    expect(crossesThreshold({ sends: 200, problems: 3 })).to.equal(false);
    expect(crossesThreshold({ sends: 40, problems: 3 })).to.equal(true);
  });

  it("alerts from 5% itself, not from a rate that rounds up to it", () => {
    expect(crossesThreshold({ sends: 60, problems: 3 })).to.equal(true);
    expect(crossesThreshold({ sends: 61, problems: 3 })).to.equal(false);
    expect(crossesThreshold({ sends: 66, problems: 3 })).to.equal(false);
    expect(crossesThreshold({ sends: 1000, problems: 49 })).to.equal(false);
    expect(crossesThreshold({ sends: 1000, problems: 50 })).to.equal(true);
  });

  it("aggregates the problems and opens the send that tipped them", () => {
    const notification = problemsNotification(INPUT, {
      sends: 20,
      problems: 4,
    });
    expect(notification.title).to.equal(
      "$dms_mailing.notifications.problems_title",
    );
    expect(notification.linkTo).to.equal(
      "/modules/mailing/sends?view=problems&record=send-1",
    );
    expect(notification.params).to.deep.equal({
      count: 4,
      slug: "welcome",
      rate: 20,
    });
  });

  it("keys one notification per workspace, template and clock hour", () => {
    const key = problemsIdempotencyKey("acme", INPUT, AT);
    expect(key).to.match(/^mailing:problems:acme:welcome:\d+$/);
    expect(
      problemsIdempotencyKey("acme", { ...INPUT, sendId: "other" }, AT),
    ).to.equal(key);
    expect(problemsIdempotencyKey("globex", INPUT, AT)).to.not.equal(key);
    expect(
      problemsIdempotencyKey("acme", { ...INPUT, templateSlug: "invoice" }, AT),
    ).to.not.equal(key);
    expect(
      problemsIdempotencyKey(
        "acme",
        INPUT,
        new Date("2026-10-11T15:01:00.000Z"),
      ),
    ).to.not.equal(key);
  });
});
