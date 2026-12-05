import type { JsonSchema } from "@antelopejs/interface-dms-automation";
import {
  channelTrigger,
  TriggerChannel,
  type TriggerSettings,
} from "./emitter";
import { nodeTexts } from "./texts";

export type RetentionPurgedPayload = {
  tenantId: string;
  purged: number;
  capped: boolean;
  retentionDays: number;
  cutoff: string;
  runDay: string;
  finishedAt: string;
  deliveryId: string;
};

export interface RetentionPurgedConfig extends TriggerSettings {
  minPurged?: number;
}

const RETENTION_PURGED_TRIGGER_ID = "mailing.retention-purged";
const texts = nodeTexts("triggers", RETENTION_PURGED_TRIGGER_ID);

const DEFAULT_MIN_PURGED = 1;

const accepts = (
  config: Partial<RetentionPurgedConfig>,
  payload: RetentionPurgedPayload,
): boolean => payload.purged >= (config.minPurged ?? DEFAULT_MIN_PURGED);

export const retentionPurgedChannel = new TriggerChannel<
  RetentionPurgedConfig,
  RetentionPurgedPayload
>(RETENTION_PURGED_TRIGGER_ID, accepts);

const STRING: JsonSchema = { type: "string" };

export const retentionPurgedTrigger = channelTrigger(retentionPurgedChannel, {
  icon: "i-ph-broom",
  configProperties: {
    minPurged: {
      type: "number",
      multipleOf: 1,
      minimum: 1,
      maximum: 1_000_000,
      default: DEFAULT_MIN_PURGED,
      description: texts.hint("minPurged"),
    },
  },
  outputProperties: {
    tenantId: { ...STRING, description: texts.output("tenantId") },
    purged: {
      type: "number",
      minimum: 1,
      description: texts.output("purged"),
    },
    capped: {
      type: "boolean",
      description: texts.output("capped"),
    },
    retentionDays: {
      type: "number",
      minimum: 1,
      description: texts.output("retentionDays"),
    },
    cutoff: {
      ...STRING,
      description: texts.output("cutoff"),
    },
    runDay: { ...STRING, description: texts.output("runDay") },
    finishedAt: { ...STRING, description: texts.output("finishedAt") },
    deliveryId: {
      ...STRING,
      description: texts.output("deliveryId"),
    },
  },
});
