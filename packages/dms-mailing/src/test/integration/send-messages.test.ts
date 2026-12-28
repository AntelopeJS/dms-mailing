import { DEFAULT_TENANT_ID as tenantId } from "@antelopejs/interface-dms/constants";
import {
  type RealtimeMessage,
  SubscribeMessage,
} from "@antelopejs/interface-dms/realtime";
import { expect } from "chai";
import { setTimeout as sleep } from "node:timers/promises";
import { MAILING_SENDS_TOPIC, TABLES_BASE_PATH } from "../../constants";
import { declaration, mailing } from "../helpers/declarations";

const stamp = Date.now();
const slug = `messages-${stamp}`;
const RECIPIENTS = 3;
const TOPICS = [MAILING_SENDS_TOPIC, `tableview:row:${TABLES_BASE_PATH}/sends`];
const POLL_MS = 20;
const POLLS = 100;

function idsOf(message: RealtimeMessage): string[] {
  const ids = message.payload?.ids;
  return Array.isArray(ids) ? ids.map(String) : [];
}

describe("[integration] send messages", () => {
  const received: RealtimeMessage[] = [];
  const unsubscribes = TOPICS.map((topic) =>
    SubscribeMessage(topic, (message) => {
      if (message.tenantId === tenantId && message.type === "created") {
        received.push(message);
      }
    }),
  );

  before(async () => {
    const { DeclareTemplate } = await mailing();
    await DeclareTemplate(declaration(slug));
  });

  after(() => {
    for (const unsubscribe of unsubscribes) unsubscribe();
  });

  it("publishes one message per topic naming every send of a written batch, not one per recipient", async () => {
    const { SendTemplate } = await mailing();
    const to = Array.from(
      { length: RECIPIENTS },
      (_, index) => `r${index}-${stamp}@example.test`,
    );
    const result = await SendTemplate(slug, {
      tenantId,
      to,
      variables: { customer: { firstName: "Sofie" } },
    });
    const sendIds = (result.results ?? [result]).map(({ sendId }) => sendId);
    const named = (topic: string) =>
      received
        .filter((message) => message.topic === topic)
        .flatMap(idsOf)
        .filter((id) => sendIds.includes(id));
    for (let poll = 0; poll < POLLS; poll += 1) {
      if (TOPICS.every((topic) => named(topic).length >= RECIPIENTS)) break;
      await sleep(POLL_MS);
    }
    await sleep(POLL_MS);

    const ours = received.filter((message) =>
      idsOf(message).some((id) => sendIds.includes(id)),
    );
    expect(ours.map((message) => message.topic).toSorted()).to.deep.equal(
      TOPICS.toSorted(),
    );
    for (const topic of TOPICS) {
      expect(named(topic).toSorted()).to.deep.equal(sendIds.toSorted());
    }
  });
});
