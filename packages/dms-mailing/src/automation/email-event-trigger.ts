import type { SendEventType } from "@antelopejs/interface-dms-mailing";
import type {
  JsonSchema,
  ProcedureOrigin,
} from "@antelopejs/interface-dms-automation";
import { SEND_EVENT_TYPES } from "../types";
import {
  type AutomationOriginFields,
  channelTrigger,
  TriggerChannel,
  type TriggerSettings,
} from "./emitter";
import { nodeTexts } from "./texts";

export type EmailEventPayload = {
  tenantId: string;
  sendId: string;
  templateSlug: string;
  type: SendEventType;
  recipientEmail: string;
  isTest: boolean;
  deliveryId: string;
  at: string;
  source?: string;
} & AutomationOriginFields;

export interface EmailEventTriggerConfig extends TriggerSettings {
  types?: SendEventType[];
  includeTests?: boolean;
}

const EMAIL_EVENT_TRIGGER_ID = "mailing.email-event";
const texts = nodeTexts("triggers", EMAIL_EVENT_TRIGGER_ID);

const accepts = (
  config: Partial<EmailEventTriggerConfig>,
  payload: EmailEventPayload,
): boolean =>
  (!payload.isTest || config.includeTests === true) &&
  (!config.types?.length || config.types.includes(payload.type));

const emailEventChannel = new TriggerChannel<
  EmailEventTriggerConfig,
  EmailEventPayload
>(EMAIL_EVENT_TRIGGER_ID, accepts);

/**
 * Hands a provider event on a send to every subscription that takes it, with
 * `origin`, the run whose step made the send, whoever records the event: an
 * event on a procedure's send fires only where procedure-made changes are
 * taken, and the automation module stops a procedure that sends again on each
 * event of its own sends, whatever new send each round makes.
 */
export function emitEmailEvent(
  payload: EmailEventPayload,
  origin: ProcedureOrigin | undefined,
): void {
  emailEventChannel.emitCausedBy(payload, origin);
}

const STRING: JsonSchema = { type: "string" };

export const emailEventTrigger = channelTrigger(emailEventChannel, {
  icon: "i-ph-bell-ringing",
  automationWrites: true,
  configProperties: {
    types: {
      type: "array",
      items: { type: "string", enum: SEND_EVENT_TYPES },
      description: texts.hint("types"),
    },
    includeTests: {
      type: "boolean",
      default: false,
      description: texts.hint("includeTests"),
    },
  },
  outputProperties: {
    tenantId: { ...STRING, description: texts.output("tenantId") },
    sendId: {
      ...STRING,
      description: texts.output("sendId"),
    },
    templateSlug: { ...STRING, description: texts.output("templateSlug") },
    type: {
      type: "string",
      enum: SEND_EVENT_TYPES,
      description: texts.output("type"),
    },
    recipientEmail: { ...STRING, description: texts.output("recipientEmail") },
    isTest: { type: "boolean", description: texts.output("isTest") },
    deliveryId: {
      ...STRING,
      description: texts.output("deliveryId"),
    },
    at: { ...STRING, description: texts.output("at") },
    source: {
      ...STRING,
      description: texts.output("source"),
    },
  },
});
