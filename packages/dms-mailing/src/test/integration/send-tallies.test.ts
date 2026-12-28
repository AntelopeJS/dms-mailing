import { expect } from "chai";
import type { SendScope, TallyGroup } from "../../db";
import { DAY_MS } from "../../services/window";
import { sendRow } from "../helpers/rows";

const tenantId = `send-tallies-${Date.now()}`;
const AT = new Date("2004-01-02T10:00:00.000Z");

const daysAfter = (days: number) => new Date(AT.getTime() + days * DAY_MS);

async function sendModel(tenant = tenantId) {
  const { GetModel } =
    await import("@antelopejs/interface-database-decorators");
  const { SendModel } = await import("../../db");
  return GetModel(SendModel, tenant);
}

describe("[integration] send tallies", () => {
  it("merges a domain written with non-ASCII capitals with its lower case", async () => {
    const sends = await sendModel();
    const recipients = ["a@MÜNCHEN.DE", "b@münchen.de", "c@Example.TEST"];
    await sends.insertSends(
      recipients.map((recipientEmail, index) =>
        sendRow({ _id: `tally-${index}`, createdAt: AT, recipientEmail }),
      ),
    );

    const tallies = await sends.tally(
      { from: AT, to: new Date(AT.getTime() + 1), isTestLeftOut: true },
      { by: "domain" },
    );

    const keys = new Set(tallies.map((tally) => tally.key));
    expect(keys).to.deep.equal(new Set(["example.test", "münchen.de"]));
    const munich = tallies.filter((tally) => tally.key === "münchen.de");
    expect(munich.reduce((total, tally) => total + tally.count, 0)).to.equal(2);
  });

  it("shares one query between identical requests, and only between those", async () => {
    const own = await sendModel(`${tenantId}-own`);
    const other = await sendModel(`${tenantId}-other`);
    const a = { createdAt: AT, recipientEmail: "a@x.test" };
    const b = { createdAt: daysAfter(1), recipientEmail: "b@y.test" };
    await own.insertSends([
      sendRow({ ...a, _id: "shared-0", templateSlug: "welcome" }),
      sendRow({ ...a, _id: "shared-1", templateSlug: "welcome", isTest: true }),
      sendRow({ ...b, _id: "shared-2", templateSlug: "receipt" }),
    ]);
    await other.insertSends([
      sendRow({ ...a, _id: "shared-3", templateSlug: "invoice" }),
    ]);
    let queries = 0;
    for (const sends of [own, other]) {
      const tally = sends.tally.bind(sends);
      sends.tally = (scope, group) => {
        queries += 1;
        return tally(scope, group);
      };
    }

    const scope = { from: AT, to: daysAfter(2), isTestLeftOut: true };
    const byTemplate: TallyGroup = { by: "template" };
    const ask = async (
      asked: Partial<SendScope> = {},
      group: TallyGroup = byTemplate,
      sends = own,
    ) => {
      const tallies = await sends.sharedTally({ ...scope, ...asked }, group);
      const counts = new Map<string, number>();
      for (const { key, count } of tallies)
        counts.set(String(key), (counts.get(String(key)) ?? 0) + count);
      return Object.fromEntries(counts);
    };
    const askEach = () => [
      ask(),
      ask({ from: daysAfter(1) }),
      ask({ to: daysAfter(1) }),
      ask({ isTestLeftOut: false }),
      ask({ templateSlug: "receipt", isTestLeftOut: false }),
      ask({}, { by: "domain" }),
      ask({}, { by: "day", from: AT }),
      ask({}, { by: "day", from: daysAfter(-1) }),
      ask({}, byTemplate, other),
    ];
    const answers = [
      { welcome: 1, receipt: 1 },
      { receipt: 1 },
      { welcome: 1 },
      { welcome: 2, receipt: 1 },
      { receipt: 1 },
      { "x.test": 1, "y.test": 1 },
      { 0: 1, 1: 1 },
      { 1: 1, 2: 1 },
      { invoice: 1 },
    ];

    expect(await Promise.all([...askEach(), ...askEach()])).to.deep.equal([
      ...answers,
      ...answers,
    ]);
    expect(queries).to.equal(answers.length);
  });
});
