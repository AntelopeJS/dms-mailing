import { expect } from "chai";
import { z } from "zod";
import type { TemplateVariables } from "@antelopejs/interface-dms-mailing";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { declaration, mailing } from "../helpers/declarations";
import { authorizedClient } from "../helpers/http";
import { capturedMail } from "../helpers/mail-store";
import { ensureOwnerSession } from "../helpers/owner";

const stamp = Date.now();
const slug = `send-again-dates-${stamp}`;
const SENDS = "/api/mailing/sends";

const HTTP_OK = 200;

const viewedSchema = z.object({ subject: z.string(), html: z.string() });

const TEMPLATE = declaration(slug, {
  content: {
    locales: {
      en: {
        subject: "Ships {{order.shipsAt}}",
        preheader: "",
        blocks: [
          {
            id: "steps",
            type: "list",
            source: "steps",
            labelPath: "name",
            valuePath: "at",
            visibleIf: null,
          },
        ],
      },
    },
  },
  variables: [
    { path: "order.shipsAt", type: "string", required: true },
    { path: "steps", type: "array", required: true },
  ],
  testData: { order: { shipsAt: "soon" }, steps: [] },
});

const mailsTo = (to: string) =>
  capturedMail()
    .filter((mail) => mail.to.includes(`<${to}>`))
    .map(({ subject, text }) => ({ subject, text }));

/** Sends `variables`, sends that again, and reads both e-mails and the log's render. */
async function sentTwice(to: string, variables: TemplateVariables) {
  const { SendTemplate } = await mailing();
  const { sendId } = await SendTemplate(slug, {
    tenantId: DEFAULT_TENANT_ID,
    to,
    variables,
  });
  const session = await ensureOwnerSession();
  const api = authorizedClient(session.accessToken);
  const replay = await api.post(`${SENDS}/${sendId}/replay`, {});
  expect(replay.status, JSON.stringify(replay.data)).to.equal(HTTP_OK);
  const viewed = await api.get(`${SENDS}/${sendId}/html`);
  expect(viewed.status, JSON.stringify(viewed.data)).to.equal(HTTP_OK);
  const [first, again] = mailsTo(to);
  return { first, again, viewed: viewedSchema.parse(viewed.data) };
}

describe("[integration] dates of a send again", () => {
  before(async () => {
    const { DeclareTemplate } = await mailing();
    await DeclareTemplate(TEMPLATE);
  });

  it("writes a Date like the first e-mail did, a list row's included", async () => {
    const { first, again, viewed } = await sentTwice(
      `dates-${stamp}@example.test`,
      {
        order: { shipsAt: new Date("2026-03-14T12:00:00Z") },
        steps: [{ name: "Packed", at: new Date("2026-03-12T12:00:00Z") }],
      },
    );

    expect(first.subject).to.equal("Ships March 14, 2026");
    expect(first.text).to.contain("March 12, 2026");
    expect(again.subject).to.equal(first.subject);
    expect(again.text).to.contain("March 12, 2026").and.not.contain("2026-03");
    expect(viewed.subject).to.equal(first.subject);
    expect(viewed.html).to.contain("March 12, 2026");
  });

  it("leaves an ISO string the caller gave as text", async () => {
    const { first, again } = await sentTwice(`iso-${stamp}@example.test`, {
      order: { shipsAt: "2026-03-14T12:00:00.000Z" },
      steps: [],
    });

    expect(first.subject).to.equal("Ships 2026-03-14T12:00:00.000Z");
    expect(again.subject).to.equal(first.subject);
  });
});
