import { randomUUID } from "node:crypto";
import { expect } from "chai";
import {
  type WriteEvent,
  WriteObservers,
} from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { SendTemplateResult } from "@antelopejs/interface-dms-mailing";
import { SendEventModel, SendModel } from "../../db";
import { prepare } from "../../services/send";
import {
  recordAll,
  recordSends,
  type SendRecorder,
} from "../../services/send-record";
import { declaration, mailing } from "../helpers/declarations";
import { allEvents } from "../helpers/send-events";

const SLUG = "recorded";
const LOG_TABLES = ["mailing_sends", "mailing_send_events"];

interface Recorded {
  recipients: string[];
  results: SendTemplateResult[];
  sends: SendModel;
  events: SendEventModel;
  /** The send log's table each write went to, in order. */
  writes: string[];
}

/** Records a delivered send to `count` recipients in a workspace of its own. */
async function recordTo(count: number, save?: SendRecorder): Promise<Recorded> {
  const { DeclareTemplate } = await mailing();
  const tenantId = `send-recording-${randomUUID()}`;
  await DeclareTemplate(declaration(SLUG, { tenantId, category: undefined }));
  const recipients = Array.from(
    { length: count },
    (_entry, index) => `r${index}@example.test`,
  );
  const params = { tenantId, to: recipients };
  const prepared = await prepare(tenantId, SLUG, params);
  const writes: string[] = [];
  const observe = ({ table }: WriteEvent) => {
    if (LOG_TABLES.includes(table)) writes.push(table);
  };
  WriteObservers.register(observe);
  const results = await recordAll(
    prepared,
    params,
    recipients.map((to) => ({
      to,
      status: "sent",
      outcome: { latencyMs: 1 },
    })),
    save,
  ).finally(() => {
    WriteObservers.unregister(observe);
  });
  return {
    recipients,
    results,
    sends: GetModel(SendModel, tenantId),
    events: new SendEventModel(tenantId),
    writes,
  };
}

/** Checks that each recipient, in order, has the one row its result names and that row's one event. */
async function expectOneOfEach(recorded: Recorded): Promise<void> {
  const { recipients, results } = recorded;
  const rows = await recorded.sends.getAll();
  const rowOf = new Map(rows.map((row) => [row._id, row]));
  expect(rows).to.have.length(recipients.length);
  expect(
    results.map(({ sendId }) => rowOf.get(sendId)?.recipientEmail),
  ).to.deep.equal(recipients);
  const events = await allEvents(recorded.events);
  expect(events.map(({ sendId }) => sendId)).to.have.members(
    results.map(({ sendId }) => sendId),
  );
  for (const event of events) {
    expect(event).to.include({ type: "sent", json_details: "{}" });
    expect(event.at).to.deep.equal(rowOf.get(event.sendId)?.createdAt);
  }
}

describe("[integration] recording a send to many recipients", () => {
  it("writes the rows and the events of 500 recipients in one write each", async () => {
    const recorded = await recordTo(500);

    expect(recorded.writes).to.deep.equal(LOG_TABLES);
    await expectOneOfEach(recorded);
  });

  it("logs each recipient once when a batch is stored but its answer is lost", async () => {
    const recorded = await recordTo(3, async (tenantId, inputs) => {
      await recordSends(tenantId, inputs);
      if (inputs.length > 1) throw new Error("connection reset");
    });

    await expectOneOfEach(recorded);
  });
});
