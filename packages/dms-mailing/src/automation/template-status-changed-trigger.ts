import type { JsonSchema } from "@antelopejs/interface-dms-automation";
import type { TemplateStatus } from "../types";
import { COUNT, STRING } from "./action-input";
import { channelTrigger, TriggerChannel } from "./emitter";
import {
  acceptsSlug,
  SLUGS_CONFIG_PROPERTY,
  TEMPLATE_STATUSES,
  type TemplateTriggerConfig,
} from "./template-published-trigger";

/** What moves a template from one status to another. */
export type TemplateAction = "publish" | "unpublish" | "archive" | "restore";

const TEMPLATE_ACTIONS: TemplateAction[] = [
  "publish",
  "unpublish",
  "archive",
  "restore",
];

export type TemplateStatusChangedPayload = {
  tenantId: string;
  templateId: string;
  slug: string;
  previousStatus: TemplateStatus;
  status: TemplateStatus;
  action: TemplateAction;
  publishedVersion: number;
  changedBy: string;
  changedAt: string;
  deliveryId: string;
};

export interface TemplateStatusChangedConfig extends TemplateTriggerConfig {
  statuses?: TemplateStatus[];
}

const TEMPLATE_STATUS_CHANGED_TRIGGER_ID = "mailing.template-status-changed";

const accepts = (
  config: Partial<TemplateStatusChangedConfig>,
  payload: TemplateStatusChangedPayload,
): boolean =>
  (!config.statuses?.length || config.statuses.includes(payload.status)) &&
  acceptsSlug(config, payload);

export const templateStatusChangedChannel = new TriggerChannel<
  TemplateStatusChangedConfig,
  TemplateStatusChangedPayload
>(TEMPLATE_STATUS_CHANGED_TRIGGER_ID, accepts);

const STATUS: JsonSchema = { type: "string", enum: TEMPLATE_STATUSES };

export const templateStatusChangedTrigger = channelTrigger(
  templateStatusChangedChannel,
  {
    icon: "i-ph-arrows-left-right",
    configProperties: {
      slugs: SLUGS_CONFIG_PROPERTY,
      statuses: { type: "array", items: STATUS },
    },
    outputProperties: {
      tenantId: STRING,
      templateId: STRING,
      slug: STRING,
      previousStatus: STATUS,
      status: STATUS,
      action: { type: "string", enum: TEMPLATE_ACTIONS },
      publishedVersion: COUNT,
      changedBy: STRING,
      changedAt: STRING,
      deliveryId: STRING,
    },
  },
);
