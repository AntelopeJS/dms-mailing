import type { JsonSchema } from "@antelopejs/interface-dms-automation";
import { SUPPRESSION_REASONS, type SuppressionReason } from "../types";
import {
  channelTrigger,
  TriggerChannel,
  type TriggerSettings,
} from "./emitter";
import type { AutomationOriginFields } from "./origin";
import { nodeTexts } from "./texts";

export type AddressSuppressedPayload = {
  tenantId: string;
  suppressionId: string;
  email: string;
  reason: SuppressionReason;
  sendId: string;
  detail?: string;
  createdBy: string;
  createdAt: string;
  deliveryId: string;
} & AutomationOriginFields;

export interface SuppressionTriggerConfig extends TriggerSettings {
  reasons?: SuppressionReason[];
}

const ADDRESS_SUPPRESSED_TRIGGER_ID = "mailing.address-suppressed";
const texts = nodeTexts("triggers", ADDRESS_SUPPRESSED_TRIGGER_ID);

/** Whether a subscription's reason filter takes an entry's reason; empty takes all. */
export const acceptsReason = (
  config: Partial<SuppressionTriggerConfig>,
  payload: { reason: SuppressionReason },
): boolean =>
  !config.reasons?.length || config.reasons.includes(payload.reason);

export const addressSuppressedChannel = new TriggerChannel<
  SuppressionTriggerConfig,
  AddressSuppressedPayload
>(ADDRESS_SUPPRESSED_TRIGGER_ID, acceptsReason);

const STRING: JsonSchema = { type: "string" };

export const addressSuppressedTrigger = channelTrigger(
  addressSuppressedChannel,
  {
    icon: "i-ph-prohibit",
    automationWrites: true,
    configProperties: {
      reasons: {
        type: "array",
        items: { type: "string", enum: SUPPRESSION_REASONS },
        description: texts.hint("reasons"),
      },
    },
    outputProperties: {
      tenantId: { ...STRING, description: texts.output("tenantId") },
      suppressionId: {
        ...STRING,
        description: texts.output("suppressionId"),
      },
      email: { ...STRING, description: texts.output("email") },
      reason: {
        type: "string",
        enum: SUPPRESSION_REASONS,
        description: texts.output("reason"),
      },
      sendId: {
        ...STRING,
        description: texts.output("sendId"),
      },
      detail: {
        ...STRING,
        description: texts.output("detail"),
      },
      createdBy: {
        ...STRING,
        description: texts.output("createdBy"),
      },
      createdAt: { ...STRING, description: texts.output("createdAt") },
      deliveryId: {
        ...STRING,
        description: texts.output("deliveryId"),
      },
    },
  },
);
