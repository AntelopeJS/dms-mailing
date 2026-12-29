import type { SendStatus } from "@antelopejs/interface-dms-mailing";
import { expect } from "chai";
import type { SendSummary } from "../../db";
import { aggregate } from "../../services/metrics";
import { summaryRow } from "../helpers/rows";
import { tallyBySource } from "../helpers/tallies";
import {
  fallbacksOf,
  performanceOf,
  sourcesOf,
} from "../../services/template-stats";

const send = (
  status: SendStatus,
  extra: Partial<SendSummary> = {},
): SendSummary =>
  summaryRow({
    status,
    isTest: false,
    locale: "en",
    requestedLocale: "en",
    createdAt: new Date("2026-10-01T10:00:00Z"),
    ...extra,
  });

describe("[unit] services/template-stats", () => {
  it("sums sends, open rate, problems and the last send", () => {
    const stats = performanceOf(
      "t1",
      "welcome",
      tallyBySource([
        send("opened", { createdAt: new Date("2026-10-02T10:00:00Z") }),
        send("delivered"),
        send("bounced"),
      ]),
      [],
    );
    expect(stats).to.deep.include({
      id: "t1",
      slug: "welcome",
      sends: 3,
      problems: 1,
      lastSentAt: "2026-10-02T10:00:00.000Z",
    });
    expect(stats.openRate).to.equal(50);
  });

  it("counts like the Overview: a send to a suppressed address never left", () => {
    const logged = tallyBySource([
      send("opened", { source: "billing" }),
      send("sent", { source: "billing" }),
      send("suppressed", {
        source: "newsletter",
        createdAt: new Date("2026-10-03T10:00:00Z"),
      }),
    ]);

    const stats = performanceOf("t1", "welcome", logged, []);

    const { sends, openRate } = aggregate(logged);
    expect(stats).to.deep.include({
      sends,
      openRate,
      lastSentAt: "2026-10-01T10:00:00.000Z",
      sources: [{ source: "billing", count: 2 }],
    });
    expect(sends).to.equal(2);
  });

  it("states no open rate, like the Overview, when nothing was delivered", () => {
    const stats = performanceOf(
      "t1",
      "welcome",
      tallyBySource([send("sent")]),
      [],
    );
    expect(stats).to.deep.include({ sends: 1, openRate: null });
  });

  it("groups sends by source, busiest first", () => {
    expect(
      sourcesOf(
        tallyBySource([
          send("sent", { source: "billing" }),
          send("sent", { source: "checkout" }),
          send("sent", { source: "checkout" }),
        ]),
      ),
    ).to.deep.equal([
      { source: "checkout", count: 2 },
      { source: "billing", count: 1 },
    ]);
  });

  it("keeps a source tied on count after the one whose first send came first", () => {
    expect(
      sourcesOf(
        tallyBySource([
          send("sent", {
            source: "billing",
            createdAt: new Date("2026-10-01T09:00:00Z"),
          }),
          send("sent", { source: "checkout" }),
          send("sent", {
            source: "billing",
            createdAt: new Date("2026-10-01T11:00:00Z"),
          }),
          send("sent", { source: "checkout" }),
        ]),
      ).map((row) => row.source),
    ).to.deep.equal(["billing", "checkout"]);
  });

  it("orders sources tied to the millisecond by their name", () => {
    expect(
      sourcesOf(
        tallyBySource([
          send("sent", { source: "checkout" }),
          send("sent", { source: "billing" }),
        ]),
      ).map((row) => row.source),
    ).to.deep.equal(["billing", "checkout"]);
  });

  it("lists the locale fallbacks in the order of their first send", () => {
    expect(
      fallbacksOf([
        { requested: "fr", used: "en", count: 1, firstAtMs: 20 },
        { requested: "de", used: "en", count: 2, firstAtMs: 10 },
      ]),
    ).to.deep.equal([
      { requested: "de", used: "en", count: 2 },
      { requested: "fr", used: "en", count: 1 },
    ]);
  });
});
