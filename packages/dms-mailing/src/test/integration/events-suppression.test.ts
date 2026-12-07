import { expect } from "chai";
import { addressSuppressedTrigger } from "../../automation/address-suppressed-trigger";
import { emailEventTrigger } from "../../automation/email-event-trigger";
import { clearTriggerSubscriptions } from "../../automation/emitter";
import { sendTemplateAction } from "../../automation/send-template-action";
import { unsuppressAddressAction } from "../../automation/unsuppress-address-action";
import type { ProcedureOrigin } from "@antelopejs/interface-dms-automation";
import {
  asStep,
  capture,
  procedureRun,
  startedRun,
  stepCtx,
} from "../helpers/automation";
import { declaration } from "../helpers/declarations";
import { authorizedClient, eventsPath } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { checkedText } from "../helpers/checked";
import {
  MAX_LOOP_SENDS,
  PROCEDURE_SLUG,
  sendAs,
  webhook,
} from "../helpers/procedure-sends";

describe("[integration] suppression loop through hard bounces", () => {
  beforeEach(async () => {
    const { DeclareTemplate } =
      await import("@antelopejs/interface-dms-mailing");
    await DeclareTemplate(declaration(PROCEDURE_SLUG));
  });

  afterEach(() => {
    clearTriggerSubscriptions();
  });

  it("lets dms-automation stop a procedure that unsuppresses and sends again on each hard bounce", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const settings = await client.get("/api/mailing/settings");
    const secret = checkedText.parse(settings.data.webhookSecret);
    const suppressed = await capture(addressSuppressedTrigger, {
      reasons: [],
      includeAutomationWrites: true,
    });
    const senders: string[] = [];
    let bounces = 0;
    const sendAgain = async (run: ProcedureOrigin) => {
      senders.push(run.procedureId);
      const ctx = { ...stepCtx(run.procedureId), runId: run.runId };
      const sendId = await asStep(
        ctx,
        async () => {
          await unsuppressAddressAction.execute(
            { email: "bounce-loop@example.test", force: true },
            ctx,
          );
          const sent = await sendTemplateAction.execute(
            {
              slug: PROCEDURE_SLUG,
              to: "bounce-loop@example.test",
              variables: { customer: { firstName: "Ann" } },
            },
            ctx,
          );
          return sent.sendId;
        },
        run.chain,
      );
      const detail = await client.get(`/api/mailing/sends/${sendId}`);
      bounces += 1;
      const hook = await client.post(
        eventsPath("manual"),
        {
          messageId: checkedText.parse(detail.data.send.providerMessageId),
          type: "bounced",
          details: { eventId: `suppression-loop-${bounces}`, reason: "x" },
        },
        { headers: { "x-mailing-webhook-secret": secret } },
      );
      expect(hook.data.recorded).to.equal(true);
    };

    await sendAgain(procedureRun("procedure-s", "run-s"));
    for (let next = 0; next < suppressed.received.length; next++) {
      const run = startedRun("procedure-s", suppressed.origins[next]);
      if (run && senders.length < MAX_LOOP_SENDS) await sendAgain(run);
    }

    expect(senders).to.deep.equal([
      "procedure-s",
      "procedure-s",
      "procedure-s",
    ]);
  });

  it("records the event and the hard-bounce suppression of a send whose stored origin is corrupt, with no run", async () => {
    const { GetModel } =
      await import("@antelopejs/interface-database-decorators");
    const { DEFAULT_TENANT_ID } =
      await import("@antelopejs/interface-dms/constants");
    const { SendModel } = await import("../../db");
    const { findSuppression } = await import("../../services/suppressions");
    const deliver = await webhook("bounced");
    const opted = await capture(emailEventTrigger, {
      includeAutomationWrites: true,
    });
    const sendId = await sendAs(
      procedureRun("procedure-k", "run-k"),
      "corrupt@example.test",
    );
    await GetModel(SendModel, DEFAULT_TENANT_ID)
      .table.get(sendId)
      .update({ json_origin: "{not json" })
      .run();

    await deliver(sendId);

    expect(opted.received.map((payload) => payload.sendId)).to.deep.equal([
      sendId,
    ]);
    expect(opted.origins).to.deep.equal([undefined]);
    expect(
      await findSuppression(DEFAULT_TENANT_ID, "corrupt@example.test"),
    ).to.not.equal(undefined);
  });
});

describe("[integration] e-mail event on a send stored before procedures were named", () => {
  beforeEach(async () => {
    const { DeclareTemplate } =
      await import("@antelopejs/interface-dms-mailing");
    await DeclareTemplate(declaration(PROCEDURE_SLUG));
  });

  afterEach(() => {
    clearTriggerSubscriptions();
  });

  it("hands the run of a send stored before procedures were named the procedure's id as its name", async () => {
    const { GetModel } =
      await import("@antelopejs/interface-database-decorators");
    const { DEFAULT_TENANT_ID } =
      await import("@antelopejs/interface-dms/constants");
    const { SendModel } = await import("../../db");
    const deliver = await webhook("bounced");
    const opted = await capture(emailEventTrigger, {
      includeAutomationWrites: true,
    });
    const sendId = await sendAs(
      procedureRun("procedure-o", "run-o", ["procedure-n"], "Old name"),
      "old-row@example.test",
    );
    await GetModel(SendModel, DEFAULT_TENANT_ID)
      .table.get(sendId)
      .update({
        json_origin: JSON.stringify({
          procedureId: "procedure-o",
          runId: "run-o",
          chain: ["procedure-n"],
        }),
      })
      .run();

    await deliver(sendId);

    expect(opted.origins).to.deep.equal([
      procedureRun("procedure-o", "run-o", ["procedure-n"]),
    ]);
  });
});

describe("[integration] hard bounce recorded in a step", () => {
  beforeEach(async () => {
    const { DeclareTemplate } =
      await import("@antelopejs/interface-dms-mailing");
    await DeclareTemplate(declaration(PROCEDURE_SLUG));
  });

  afterEach(() => {
    clearTriggerSubscriptions();
  });

  it("hands a hard bounce a step records on a send no procedure made the step's run", async () => {
    const { GetModel } =
      await import("@antelopejs/interface-database-decorators");
    const { DEFAULT_TENANT_ID } =
      await import("@antelopejs/interface-dms/constants");
    const { SendModel } = await import("../../db");
    const { RecordEmailEvent } =
      await import("@antelopejs/interface-dms-mailing");
    const suppressed = await capture(addressSuppressedTrigger, {
      reasons: [],
      includeAutomationWrites: true,
    });
    const sendId = await sendAs(
      procedureRun("procedure-m", "run-m"),
      "step-bounce@example.test",
    );
    await GetModel(SendModel, DEFAULT_TENANT_ID)
      .table.get(sendId)
      .update({ json_origin: "" })
      .run();
    const session = await ensureOwnerSession();
    const detail = await authorizedClient(session.accessToken).get(
      `/api/mailing/sends/${sendId}`,
    );
    const ctx = stepCtx("procedure-b");

    await asStep(
      ctx,
      () =>
        RecordEmailEvent("default", {
          provider: "manual",
          messageId: checkedText.parse(detail.data.send.providerMessageId),
          type: "bounced",
          details: { reason: "x" },
        }),
      ["procedure-z"],
    );

    expect(suppressed.origins).to.deep.equal([
      procedureRun("procedure-b", ctx.runId, ["procedure-z"]),
    ]);
  });
});
