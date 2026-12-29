import { expect } from "chai";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { SendModel } from "../../db";
import { suppressAddress } from "../../services/suppressions";
import { contentWith, declaration, mailing } from "../helpers/declarations";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { capturedMail, rawMail } from "../helpers/mail-store";
import { saveSettings } from "../../services/settings";

const stamp = Date.now();
const slug = `cc-reply-to-${stamp}`;
const VARIABLES = { customer: { firstName: "Sofie" } };

const HTTP_OK = 200;
const HTTP_CONFLICT = 409;

async function replayOf(sendId: string) {
  const session = await ensureOwnerSession();
  return authorizedClient(session.accessToken).post(
    `/api/mailing/sends/${sendId}/replay`,
    {},
  );
}

async function sendOf(sendId: string) {
  return GetModel(SendModel, DEFAULT_TENANT_ID).get(sendId);
}

/** The `Reply-To` header of each message to `address`, oldest first. */
const replyTosTo = (address: string): (string | undefined)[] =>
  capturedMail()
    .filter((mail) => mail.to.includes(`<${address}>`))
    .map((mail) => /^Reply-To: (.*)$/im.exec(rawMail(mail))?.[1].trim());

const mailTo = (address: string): string =>
  capturedMail()
    .map(rawMail)
    .find((message) => message.includes(address)) ?? "";

describe("[integration] sends with cc and reply-to", () => {
  before(async () => {
    const { DeclareTemplate } = await mailing();
    await DeclareTemplate(declaration(slug));
  });

  it("copies the address, sets the reply-to and logs the copy", async () => {
    const { SendTemplate } = await mailing();
    const to = `to-${stamp}@example.test`;
    const cc = `boss-${stamp}@example.test`;
    const result = await SendTemplate(slug, {
      tenantId: DEFAULT_TENANT_ID,
      to,
      cc: [cc],
      replyTo: `replies-${stamp}@example.test`,
      variables: VARIABLES,
    });

    expect(result.status).to.equal("sent");
    const raw = mailTo(to);
    expect(raw).to.match(new RegExp(`^Cc:.*${cc}`, "im"));
    expect(raw).to.match(new RegExp(`^Reply-To:.*replies-${stamp}@`, "im"));
    const send = await GetModel(SendModel, DEFAULT_TENANT_ID).get(
      result.sendId,
    );
    expect(JSON.parse(send?.json_cc ?? "null")).to.deep.equal([cc]);
  });

  it("copies the same addresses when the send goes again", async () => {
    const { SendTemplate } = await mailing();
    const to = `again-${stamp}@example.test`;
    const cc = `again-cc-${stamp}@example.test`;
    const { sendId } = await SendTemplate(slug, {
      tenantId: DEFAULT_TENANT_ID,
      to,
      cc: [cc],
      variables: VARIABLES,
    });
    const before = capturedMail().length;

    const replay = await replayOf(sendId);

    expect(replay.status, JSON.stringify(replay.data)).to.equal(HTTP_OK);
    expect(
      capturedMail()
        .slice(before)
        .map((mail) => mail.to),
    ).to.deep.equal([[`<${to}>`, `<${cc}>`]]);
  });

  it("logs the reply-to of the call, and the e-mail sent again carries it", async () => {
    const { SendTemplate } = await mailing();
    const to = `own-reply-to-${stamp}@example.test`;
    const replyTo = `desk-${stamp}@example.test`;
    const { sendId } = await SendTemplate(slug, {
      tenantId: DEFAULT_TENANT_ID,
      to,
      replyTo,
      variables: VARIABLES,
    });

    const replay = await replayOf(sendId);

    expect(replay.status, JSON.stringify(replay.data)).to.equal(HTTP_OK);
    expect(
      JSON.parse((await sendOf(sendId))?.json_reply_to ?? "null"),
    ).to.deep.equal([replyTo]);
    expect(replyTosTo(to)).to.deep.equal([replyTo, replyTo]);
  });

  it("logs the workspace's reply-to, and the e-mail sent again takes the current one", async () => {
    const { SendTemplate } = await mailing();
    const to = `workspace-reply-to-${stamp}@example.test`;
    const [wrong, corrected] = ["wrong", "corrected"].map(
      (name) => `${name}-${stamp}@example.test`,
    );
    try {
      await saveSettings(DEFAULT_TENANT_ID, { replyTo: wrong });
      const { sendId } = await SendTemplate(slug, {
        tenantId: DEFAULT_TENANT_ID,
        to,
        variables: VARIABLES,
      });
      await saveSettings(DEFAULT_TENANT_ID, { replyTo: corrected });

      const replay = await replayOf(sendId);

      expect(replay.status, JSON.stringify(replay.data)).to.equal(HTTP_OK);
      expect(
        JSON.parse((await sendOf(sendId))?.json_reply_to ?? "null"),
      ).to.deep.equal([wrong]);
      expect(replyTosTo(to)).to.deep.equal([wrong, corrected]);
    } finally {
      await saveSettings(DEFAULT_TENANT_ID, { replyTo: "" });
    }
  });

  it("leaves a suppressed address out of the copies", async () => {
    const { SendTemplate } = await mailing();
    const to = `to-suppressed-cc-${stamp}@example.test`;
    const suppressed = `blocked-${stamp}@example.test`;
    const allowed = `allowed-${stamp}@example.test`;
    await suppressAddress(DEFAULT_TENANT_ID, {
      email: suppressed,
      reason: "manual",
    });
    const result = await SendTemplate(slug, {
      tenantId: DEFAULT_TENANT_ID,
      to,
      cc: [suppressed, allowed],
      variables: VARIABLES,
    });

    expect(result.status).to.equal("sent");
    const raw = mailTo(to);
    expect(raw).to.contain(allowed);
    expect(raw).to.not.contain(suppressed);
    const send = await GetModel(SendModel, DEFAULT_TENANT_ID).get(
      result.sendId,
    );
    expect(JSON.parse(send?.json_cc ?? "null")).to.deep.equal([allowed]);
  });
});

describe("[integration] a send with a content of its own", () => {
  it("does not go again, since the log keeps no such content", async () => {
    const { DeclareTemplate, SendTemplate } = await mailing();
    await DeclareTemplate(declaration(slug));
    const { sendId } = await SendTemplate(slug, {
      tenantId: DEFAULT_TENANT_ID,
      to: `one-off-${stamp}@example.test`,
      content: contentWith("One-off notice"),
      variables: VARIABLES,
    });
    const before = capturedMail().length;

    const replay = await replayOf(sendId);

    expect(capturedMail()).to.have.length(before);
    expect(replay.status, JSON.stringify(replay.data)).to.equal(HTTP_CONFLICT);
    expect(JSON.stringify(replay.data)).to.contain(
      "$dms_mailing.errors.no_replay_of_own_content",
    );
  });
});
