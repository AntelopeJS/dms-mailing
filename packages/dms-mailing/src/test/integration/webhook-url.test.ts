import { createServer, request } from "node:http";
import { expect } from "chai";
import { z } from "zod";
import {
  authorizedClient,
  createClient,
  getBaseUrl,
  listening,
} from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { parsedBody } from "../helpers/checked";
import { applyJourneyEnvironment } from "../helpers/journeys/switches";

const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const SETTINGS = "/api/mailing/settings";
const EVENTS_PATH = "/api/mailing/events/";
const SECRET_HEADER = "x-mailing-webhook-secret";
const OTHER_TENANT = "fix-l7-other-tenant";

const EVENT = {
  messageId: "fix-l7-unknown-message",
  type: "delivered",
};

const webhookSettingsSchema = z.object({
  webhookUrl: z.string(),
  webhookSecret: z.string(),
});

async function readSettings() {
  const session = await ensureOwnerSession();
  const client = authorizedClient(session.accessToken);
  return parsedBody(await client.get(SETTINGS), webhookSettingsSchema);
}

describe("[integration] webhook URL", () => {
  it("starts with the dashboard URL the DMS is configured with", async () => {
    const settings = await readSettings();
    expect(
      settings.webhookUrl.startsWith(`${getBaseUrl()}${EVENTS_PATH}`),
    ).to.equal(true);
  });

  it("ignores the forwarding headers of the request", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const headers = { "x-forwarded-host": "internal.example.test" };
    const settings = parsedBody(
      await client.get(SETTINGS, { headers }),
      webhookSettingsSchema,
    );
    expect(settings.webhookUrl).not.to.contain("internal.example.test");
  });

  it("names the tenant, whose secret alone the event route accepts", async () => {
    const settings = await readSettings();
    const url = new URL(settings.webhookUrl);
    expect(url.pathname.startsWith(EVENTS_PATH)).to.equal(true);
    const [provider, tenantId] = url.pathname
      .slice(EVENTS_PATH.length)
      .split("/");
    expect(provider).to.be.a("string");
    expect(tenantId).to.be.a("string");

    const anonymous = createClient();
    const headers = { [SECRET_HEADER]: settings.webhookSecret };
    const accepted = await anonymous.post(url.pathname, EVENT, { headers });
    expect(accepted.status, JSON.stringify(accepted.data)).to.equal(HTTP_OK);

    const otherTenant = await anonymous.post(
      `${EVENTS_PATH}${provider}/${OTHER_TENANT}`,
      EVENT,
      { headers },
    );
    expect(otherTenant.status).to.equal(HTTP_FORBIDDEN);
  });

  it("answers no address without a tenant", async () => {
    const settings = await readSettings();
    const headers = { [SECRET_HEADER]: settings.webhookSecret };
    const posted = await createClient().post(`${EVENTS_PATH}manual`, EVENT, {
      headers,
    });
    expect(posted.status).to.equal(HTTP_NOT_FOUND);
  });
});

interface Answer {
  status: number | undefined;
  text: string;
}

/** A call whose `Host` header names `host`, which axios cannot set. */
async function callAs(
  host: string,
  method: string,
  path: string,
): Promise<Answer> {
  const { accessToken } = await ensureOwnerSession();
  const { hostname, port } = new URL(getBaseUrl());
  const headers = {
    host,
    authorization: `Bearer ${accessToken}`,
    "content-type": "application/json",
    "x-antelopejs-namespace": "default",
    "x-content-language": "en",
  };
  return new Promise((resolve, reject) => {
    const call = request(
      { hostname, port, path, method, headers },
      (response) => {
        let text = "";
        response.on("data", (chunk: Buffer) => (text += chunk.toString()));
        response.on("end", () =>
          resolve({ status: response.statusCode, text }),
        );
      },
    );
    call.on("error", reject);
    call.end(method === "POST" ? "{}" : undefined);
  });
}

describe("[integration] webhook URL without a configured origin", () => {
  let hits = 0;
  const other = createServer((_request, response) => {
    hits += 1;
    response.writeHead(HTTP_OK).end("{}");
  });
  let otherHost = "";

  before(async () => {
    otherHost = `127.0.0.1:${await listening(other)}`;
    await applyJourneyEnvironment({
      VERIFY_MAILING_CLIENT_BASE_URL: "unset",
      VERIFY_MAILING_API_BASE_URL: "unset",
    });
  });

  after(async () => {
    await applyJourneyEnvironment({});
    other.close();
  });

  it("shows no URL and refuses the test event", async () => {
    const settings = await callAs(otherHost, "GET", SETTINGS);
    expect(settings.status).to.equal(HTTP_OK);
    expect(JSON.parse(settings.text)).to.have.property("webhookUrl", "");

    const tested = await callAs(otherHost, "POST", `${SETTINGS}/webhook-test`);
    expect(tested.status, tested.text).to.equal(HTTP_CONFLICT);
    expect(tested.text).to.contain("no_public_origin");
    expect(hits).to.equal(0);
  });
});
