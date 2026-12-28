import { randomUUID } from "node:crypto";
import { expect } from "chai";
import { z } from "zod";
import { getSettings } from "../../services/settings";
import {
  noteWebhookReceived,
  noteWebhookRefused,
  readWebhookStatus,
} from "../../services/webhook-status";
import { seedSend } from "../helpers/automation";
import { authorizedClient, createClient, eventsPath } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { checkedText, parsedBody } from "../helpers/checked";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const SETTINGS = "/api/mailing/settings";
const EVENTS = eventsPath("status-check");
const SECRET_HEADER = "x-mailing-webhook-secret";

const answerSchema = z.object({ recorded: z.boolean() });
const statusBodySchema = z.object({
  lastReceived: z.object({ type: z.string(), isMatched: z.boolean() }),
});

type Client = ReturnType<typeof authorizedClient>;

async function client(): Promise<Client> {
  const session = await ensureOwnerSession();
  return authorizedClient(session.accessToken);
}

async function secretOf(api: Client): Promise<string> {
  return checkedText.parse((await api.get(SETTINGS)).data.webhookSecret);
}

describe("[integration] webhook status", () => {
  it("answers a refused secret in words and remembers why", async () => {
    const api = await client();
    expect((await api.get(SETTINGS)).status).to.equal(HTTP_OK);
    const missing = await api.post(EVENTS, { messageId: "x", type: "opened" });
    expect(missing.status).to.equal(HTTP_FORBIDDEN);
    expect(missing.data).to.deep.include({
      error: "webhook_refused",
      reason: "missing_secret",
    });
    expect(missing.data.message).to.contain(SECRET_HEADER);

    const wrong = await api.post(
      EVENTS,
      { messageId: "x", type: "opened" },
      { headers: { [SECRET_HEADER]: "not-the-secret" } },
    );
    expect(wrong.status).to.equal(HTTP_FORBIDDEN);
    expect(wrong.data.reason).to.equal("bad_secret");

    const status = await api.get(`${SETTINGS}/webhook-status`);
    expect(status.status, JSON.stringify(status.data)).to.equal(HTTP_OK);
    expect(status.data.lastRefused).to.deep.include({
      provider: "status-check",
      reason: "bad_secret",
    });
  });

  it("checks the secret before the body, then refuses a malformed event", async () => {
    const api = await client();
    const anonymous = await api.post(EVENTS, { nonsense: true });
    expect(anonymous.status).to.equal(HTTP_FORBIDDEN);

    const malformed = await api.post(
      EVENTS,
      { nonsense: true },
      { headers: { [SECRET_HEADER]: await secretOf(api) } },
    );
    expect(malformed.status).to.equal(HTTP_BAD_REQUEST);
    expect(malformed.data.reason).to.equal("invalid_event");
    const status = await api.get(`${SETTINGS}/webhook-status`);
    expect(status.data.lastRefused.reason).to.equal("invalid_event");
  });

  it("refuses a body that is not JSON as an invalid event, after the secret", async () => {
    const api = await client();
    const raw = (headers: Record<string, string>) =>
      api.post(EVENTS, Buffer.from("{x"), {
        headers: { "content-type": "application/json", ...headers },
      });
    const anonymous = await raw({});
    expect(anonymous.status).to.equal(HTTP_FORBIDDEN);
    expect(anonymous.data.reason).to.equal("missing_secret");

    const unparsable = await raw({ [SECRET_HEADER]: await secretOf(api) });
    expect(unparsable.status, JSON.stringify(unparsable.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
    expect(unparsable.data).to.deep.include({
      error: "webhook_refused",
      reason: "invalid_event",
    });
    const status = await api.get(`${SETTINGS}/webhook-status`);
    expect(status.data.lastRefused).to.deep.include({
      provider: "status-check",
      reason: "invalid_event",
    });
  });

  it("remembers the last event it accepted, matched to a send or not", async () => {
    const api = await client();
    const accepted = await api.post(
      EVENTS,
      { messageId: "no-such-message", type: "delivered" },
      { headers: { [SECRET_HEADER]: await secretOf(api) } },
    );
    expect(accepted.status, JSON.stringify(accepted.data)).to.equal(HTTP_OK);
    expect(accepted.data.recorded).to.equal(false);
    const status = await api.get(`${SETTINGS}/webhook-status`);
    expect(status.data.lastReceived).to.deep.include({
      provider: "status-check",
      type: "delivered",
      isMatched: false,
      isTest: false,
    });
  });

  it("sends a test event to the webhook URL the settings show", async () => {
    const api = await client();
    const tested = await api.post(`${SETTINGS}/webhook-test`, {});
    expect(tested.status, JSON.stringify(tested.data)).to.equal(HTTP_OK);
    expect(tested.data).to.deep.include({ isReceived: true, httpStatus: 200 });
    expect(tested.data.url).to.contain("/api/mailing/events/");
    expect(tested.data.status.lastReceived).to.deep.include({
      isTest: true,
      isMatched: false,
    });
  });
});

describe("[integration] webhook refusals over the secret", () => {
  const EVENT = { messageId: "x", type: "opened" };
  const path = (provider: string, tenantId: string) =>
    `/api/mailing/events/${provider}/${tenantId}`;

  async function newTenant(): Promise<string> {
    const tenantId = randomUUID();
    await getSettings(tenantId);
    return tenantId;
  }

  it("answers a workspace that exists and one that does not alike", async () => {
    const api = createClient();
    const known = await newTenant();
    const unknown = randomUUID();
    for (const headers of [{}, { [SECRET_HEADER]: "wrong" }]) {
      const [one, other] = await Promise.all(
        [known, unknown].map((id) =>
          api.post(path("p", id), EVENT, { headers }),
        ),
      );
      expect(other.status).to.equal(one.status);
      expect(other.data).to.deep.equal(one.data);
    }
  });

  it("remembers a bounded provider label", async () => {
    const tenantId = await newTenant();
    const label = `Call_US_${"x".repeat(300)}`;
    await createClient().post(path(label, tenantId), EVENT);
    const { lastRefused } = await readWebhookStatus(tenantId);
    expect(lastRefused?.provider).to.match(/^call-us-x+$/);
    expect(lastRefused?.provider).to.have.length(64);
  });

  it("writes the first refusals of a minute, and still shows the next event refused with the secret", async () => {
    const tenantId = await newTenant();
    const api = createClient();
    for (let index = 1; index <= 25; index++)
      await api.post(path(`p${index}`, tenantId), EVENT);
    const counted = await readWebhookStatus(tenantId);
    expect(counted.lastRefused?.provider).to.equal("p20");

    const { webhookSecret } = await getSettings(tenantId);
    const headers = { [SECRET_HEADER]: webhookSecret };
    await api.post(path("real", tenantId), { nonsense: true }, { headers });
    const { lastRefused } = await readWebhookStatus(tenantId);
    expect(lastRefused).to.deep.include({
      provider: "real",
      reason: "invalid_event",
    });
  });
});

describe("[integration] webhook status of a refusal and a reception", () => {
  it("keeps the last refusal when an event is accepted, and the last event when one is refused", async () => {
    const tenantId = randomUUID();
    await noteWebhookRefused(tenantId, "p", "bad_secret");
    await noteWebhookReceived(tenantId, {
      provider: "p",
      type: "opened",
      isMatched: true,
      isTest: false,
    });
    const accepted = await readWebhookStatus(tenantId);
    expect(accepted.lastRefused?.reason).to.equal("bad_secret");
    expect(accepted.lastReceived?.type).to.equal("opened");

    await noteWebhookRefused(tenantId, "p", "invalid_event");
    const refused = await readWebhookStatus(tenantId);
    expect(refused.lastReceived).to.deep.equal(accepted.lastReceived);
    expect(refused.lastRefused?.reason).to.equal("invalid_event");
  });
});

describe("[integration] webhook status of a send that takes no more events", () => {
  it("answers the event as not recorded, and shows it as matched", async () => {
    const tenantId = randomUUID();
    const messageId = randomUUID();
    const { webhookSecret } = await getSettings(tenantId);
    await seedSend(tenantId, {
      providerMessageId: messageId,
      isRetiring: true,
    });

    const answer = await createClient().post(
      `/api/mailing/events/p/${tenantId}`,
      { messageId, type: "opened" },
      { headers: { [SECRET_HEADER]: webhookSecret } },
    );

    expect(answer.data).to.deep.equal({ recorded: false });
    const { lastReceived } = await readWebhookStatus(tenantId);
    expect(lastReceived?.isMatched).to.equal(true);
  });
});

describe("[integration] webhook status of a repeated event", () => {
  async function sentMessageId(api: Client): Promise<string> {
    const created = await api.post("/api/mailing/tables/templates/new", {
      slug: "repeated-webhook-status",
      name: "Repeated webhook status",
      category: "orders",
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const sent = await api.post(
      `/api/mailing/templates/${created.data._id}/test-send`,
      { to: ["repeated-status@example.test"], locale: "en", data: {} },
    );
    const sendId = checkedText.parse(sent.data.results[0].sendId);
    const detail = await api.get(`/api/mailing/sends/${sendId}`);
    return checkedText.parse(detail.data.send.providerMessageId);
  }

  it("shows the repeat as matched, and an unknown message as unmatched", async () => {
    const api = await client();
    const headers = { [SECRET_HEADER]: await secretOf(api) };
    const known = {
      messageId: await sentMessageId(api),
      type: "opened",
      details: { eventId: "evt-repeated-status-1" },
    };
    const unknown = { messageId: "no-such-message", type: "delivered" };
    const seen = [];
    for (const event of [known, unknown, known]) {
      const answer = await api.post(EVENTS, event, { headers });
      const status = await api.get(`${SETTINGS}/webhook-status`);
      const { lastReceived } = parsedBody(status, statusBodySchema);
      seen.push({ ...parsedBody(answer, answerSchema), ...lastReceived });
    }

    expect(seen).to.deep.equal([
      { recorded: true, type: "opened", isMatched: true },
      { recorded: false, type: "delivered", isMatched: false },
      { recorded: false, type: "opened", isMatched: true },
    ]);
  });
});
