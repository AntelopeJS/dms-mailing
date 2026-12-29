import { SUPPRESSION_REASONS, type SuppressionReason } from "../types";
import { STRING } from "./action-input";
import {
  acceptsReason,
  type SuppressionTriggerConfig,
} from "./address-suppressed-trigger";
import {
  type AutomationOriginFields,
  channelTrigger,
  TriggerChannel,
} from "./emitter";

export type AddressUnsuppressedPayload = {
  tenantId: string;
  suppressionId: string;
  email: string;
  reason: SuppressionReason;
  sendId: string;
  suppressedAt: string;
  removedBy: string;
  removedAt: string;
  deliveryId: string;
} & AutomationOriginFields;

const ADDRESS_UNSUPPRESSED_TRIGGER_ID = "mailing.address-unsuppressed";

export const addressUnsuppressedChannel = new TriggerChannel<
  SuppressionTriggerConfig,
  AddressUnsuppressedPayload
>(ADDRESS_UNSUPPRESSED_TRIGGER_ID, acceptsReason);

export const addressUnsuppressedTrigger = channelTrigger(
  addressUnsuppressedChannel,
  {
    icon: "i-ph-envelope-open",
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
      suppressedAt: STRING,
      removedBy: STRING,
      removedAt: STRING,
      deliveryId: STRING,
    },
  },
);
