import type { SendEventType } from "@antelopejs/interface-dms-mailing";
import { SEND_EVENT_TYPES } from "../types";
import { BOOLEAN, STRING } from "./action-input";
import {
  type AutomationOriginFields,
  channelTrigger,
  TriggerChannel,
  type TriggerSettings,
} from "./emitter";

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
    },
    includeTests: {
      type: "boolean",
      default: false,
    },
  },
  outputProperties: {
    tenantId: STRING,
    sendId: STRING,
    templateSlug: STRING,
    type: {
      type: "string",
      enum: SEND_EVENT_TYPES,
    },
    recipientEmail: STRING,
    isTest: BOOLEAN,
    deliveryId: STRING,
    at: STRING,
    source: STRING,
  },
});
