import { expect } from "chai";
import type { ProcedureOrigin } from "@antelopejs/interface-dms-automation";
import { sendTemplateAction } from "../../automation/send-template-action";
import { authorizedClient, eventsPath } from "./http";
import { ensureOwnerSession } from "./owner";
import { checkedText } from "./checked";
import { asStep, stepCtx } from "./automation";

export const PROCEDURE_SLUG = "event-procedure-send";
export const MAX_LOOP_SENDS = 12;
let deliveredEvents = 0;

/** A function that posts a delivered event on a send, as its provider does. */
export async function webhook(type = "delivered") {
  const session = await ensureOwnerSession();
  const client = authorizedClient(session.accessToken);
  const settings = await client.get("/api/mailing/settings");
  const secret = checkedText.parse(settings.data.webhookSecret);
  return async (sendId: string) => {
    const detail = await client.get(`/api/mailing/sends/${sendId}`);
    deliveredEvents += 1;
    const hook = await client.post(
      eventsPath("manual"),
      {
        messageId: checkedText.parse(detail.data.send.providerMessageId),
        type,
        details: { eventId: `procedure-send-${deliveredEvents}` },
      },
      { headers: { "x-mailing-webhook-secret": secret } },
    );
    expect(hook.data.recorded).to.equal(true);
  };
}

/** Sends the template as a step of `run`, as the automation module runs it. */
export async function sendAs(
  run: ProcedureOrigin,
  to = "chain@example.test",
): Promise<string> {
  const ctx = {
    ...stepCtx(run.procedureId),
    procedureName: run.procedureName,
    runId: run.runId,
  };
  const sent = await asStep(
    ctx,
    () =>
      sendTemplateAction.execute(
        {
          slug: PROCEDURE_SLUG,
          to,
          variables: { customer: { firstName: "Ann" } },
        },
        ctx,
      ),
    run.chain,
  );
  return sent.sendId;
}
