import type { JsonSchema } from "@antelopejs/interface-dms-automation";
import { SUPPRESSION_REASONS, type SuppressionReason } from "../types";
import {
  acceptsReason,
  type SuppressionTriggerConfig,
} from "./address-suppressed-trigger";
import { channelTrigger, TriggerChannel } from "./emitter";
import type { AutomationOriginFields } from "./origin";
import { nodeTexts } from "./texts";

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
const texts = nodeTexts("triggers", ADDRESS_UNSUPPRESSED_TRIGGER_ID);

export const addressUnsuppressedChannel = new TriggerChannel<
  SuppressionTriggerConfig,
  AddressUnsuppressedPayload
>(ADDRESS_UNSUPPRESSED_TRIGGER_ID, acceptsReason);

const STRING: JsonSchema = { type: "string" };

export const addressUnsuppressedTrigger = channelTrigger(
  addressUnsuppressedChannel,
  {
    icon: "i-ph-envelope-open",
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
      suppressionId: { ...STRING, description: texts.output("suppressionId") },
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
      suppressedAt: {
        ...STRING,
        description: texts.output("suppressedAt"),
      },
      removedBy: {
        ...STRING,
        description: texts.output("removedBy"),
      },
      removedAt: { ...STRING, description: texts.output("removedAt") },
      deliveryId: {
        ...STRING,
        description: texts.output("deliveryId"),
      },
    },
  },
);
