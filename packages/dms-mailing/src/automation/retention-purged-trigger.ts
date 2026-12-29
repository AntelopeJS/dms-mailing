import { BOOLEAN, STRING } from "./action-input";
import {
  channelTrigger,
  TriggerChannel,
  type TriggerSettings,
} from "./emitter";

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

const DEFAULT_MIN_PURGED = 1;

const accepts = (
  config: Partial<RetentionPurgedConfig>,
  payload: RetentionPurgedPayload,
): boolean => payload.purged >= (config.minPurged ?? DEFAULT_MIN_PURGED);

export const retentionPurgedChannel = new TriggerChannel<
  RetentionPurgedConfig,
  RetentionPurgedPayload
>(RETENTION_PURGED_TRIGGER_ID, accepts);

export const retentionPurgedTrigger = channelTrigger(retentionPurgedChannel, {
  icon: "i-ph-broom",
  configProperties: {
    minPurged: {
      type: "number",
      multipleOf: 1,
      minimum: 1,
      maximum: 1_000_000,
      default: DEFAULT_MIN_PURGED,
    },
  },
  outputProperties: {
    tenantId: STRING,
    purged: { type: "number", minimum: 1 },
    capped: BOOLEAN,
    retentionDays: { type: "number", minimum: 1 },
    cutoff: STRING,
    runDay: STRING,
    finishedAt: STRING,
    deliveryId: STRING,
  },
});
