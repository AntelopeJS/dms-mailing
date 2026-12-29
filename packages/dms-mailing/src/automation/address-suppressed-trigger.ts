import { SUPPRESSION_REASONS, type SuppressionReason } from "../types";
import { STRING } from "./action-input";
import {
  type AutomationOriginFields,
  channelTrigger,
  TriggerChannel,
  type TriggerSettings,
} from "./emitter";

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

export const addressSuppressedTrigger = channelTrigger(
  addressSuppressedChannel,
  {
    icon: "i-ph-prohibit",
    automationWrites: true,
    configProperties: {
      reasons: {
        type: "array",
        items: { type: "string", enum: [...SUPPRESSION_REASONS] },
      },
    },
    outputProperties: {
      tenantId: STRING,
      suppressionId: STRING,
      email: STRING,
      reason: {
        type: "string",
        enum: [...SUPPRESSION_REASONS],
      },
      sendId: STRING,
      detail: STRING,
      createdBy: STRING,
      createdAt: STRING,
      deliveryId: STRING,
    },
  },
);
