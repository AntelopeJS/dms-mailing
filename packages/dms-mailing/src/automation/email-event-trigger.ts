import type { SendEventType } from "@antelopejs/interface-dms-mailing";
import { SEND_EVENT_TYPES } from "../types";
import { STRING } from "./action-input";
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

export const emailEventChannel = new TriggerChannel<
  EmailEventTriggerConfig,
  EmailEventPayload
>(EMAIL_EVENT_TRIGGER_ID, accepts);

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
