import type { JsonSchema } from "@antelopejs/interface-dms-automation";
import { MAX_SLUG_LENGTH } from "../constants";
import type { TemplateStatus } from "../types";
import { BOOLEAN, COUNT, NUMBER, STRING } from "./action-input";
import {
  channelTrigger,
  TriggerChannel,
  type TriggerSettings,
} from "./emitter";
import { sharedHint } from "./texts";

type TemplatePublishOrigin = "editor" | "declaration";

export type TemplatePublishedPayload = {
  tenantId: string;
  templateId: string;
  slug: string;
  version: number;
  previousVersion: number;
  isNewVersion: boolean;
  previousStatus: TemplateStatus | "";
  changeCount: number;
  locales: string[];
  publishedBy: string;
  origin: TemplatePublishOrigin;
  publishedAt: string;
  deliveryId: string;
};

export interface TemplateTriggerConfig extends TriggerSettings {
  slugs?: string[];
}

export interface TemplatePublishedConfig extends TemplateTriggerConfig {
  includeDeclared?: boolean;
}

const TEMPLATE_PUBLISHED_TRIGGER_ID = "mailing.template-published";

export const TEMPLATE_STATUSES: TemplateStatus[] = [
  "draft",
  "live",
  "archived",
];

/** Whether a subscription's slug filter takes a template; empty takes all. */
export const acceptsSlug = (
  config: Partial<TemplateTriggerConfig>,
  payload: { slug: string },
): boolean => !config.slugs?.length || config.slugs.includes(payload.slug);

const accepts = (
  config: Partial<TemplatePublishedConfig>,
  payload: TemplatePublishedPayload,
): boolean =>
  (payload.origin !== "declaration" || config.includeDeclared === true) &&
  acceptsSlug(config, payload);

export const templatePublishedChannel = new TriggerChannel<
  TemplatePublishedConfig,
  TemplatePublishedPayload
>(TEMPLATE_PUBLISHED_TRIGGER_ID, accepts);

export const SLUGS_CONFIG_PROPERTY: JsonSchema = {
  type: "array",
  items: {
    type: "string",
    maxLength: MAX_SLUG_LENGTH,
    pattern: "^[a-z0-9][a-z0-9-]*$",
  },
  description: sharedHint("slugs"),
};

export const templatePublishedTrigger = channelTrigger(
  templatePublishedChannel,
  {
    icon: "i-ph-paper-plane-tilt",
    configProperties: {
      slugs: SLUGS_CONFIG_PROPERTY,
      includeDeclared: { type: "boolean", default: false },
    },
    outputProperties: {
      tenantId: STRING,
      templateId: STRING,
      slug: STRING,
      version: { ...NUMBER, minimum: 1 },
      previousVersion: COUNT,
      isNewVersion: BOOLEAN,
      previousStatus: {
        type: "string",
        enum: [...TEMPLATE_STATUSES, ""],
      },
      changeCount: COUNT,
      locales: { type: "array", items: STRING },
      publishedBy: STRING,
      origin: { type: "string", enum: ["editor", "declaration"] },
      publishedAt: STRING,
      deliveryId: STRING,
    },
  },
);
