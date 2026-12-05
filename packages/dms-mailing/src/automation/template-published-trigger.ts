import type { JsonSchema } from "@antelopejs/interface-dms-automation";
import { MAX_SLUG_LENGTH } from "../constants";
import type { TemplateStatus } from "../types";
import {
  channelTrigger,
  TriggerChannel,
  type TriggerSettings,
} from "./emitter";
import { nodeTexts, sharedHint } from "./texts";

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
const texts = nodeTexts("triggers", TEMPLATE_PUBLISHED_TRIGGER_ID);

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

const STRING: JsonSchema = { type: "string" };
const NUMBER: JsonSchema = { type: "number" };

export const templatePublishedTrigger = channelTrigger(
  templatePublishedChannel,
  {
    icon: "i-ph-paper-plane-tilt",
    configProperties: {
      slugs: SLUGS_CONFIG_PROPERTY,
      includeDeclared: {
        type: "boolean",
        default: false,
        description: texts.hint("includeDeclared"),
      },
    },
    outputProperties: {
      tenantId: { ...STRING, description: texts.output("tenantId") },
      templateId: { ...STRING, description: texts.output("templateId") },
      slug: {
        ...STRING,
        description: texts.output("slug"),
      },
      version: {
        ...NUMBER,
        minimum: 1,
        description: texts.output("version"),
      },
      previousVersion: {
        ...NUMBER,
        minimum: 0,
        description: texts.output("previousVersion"),
      },
      isNewVersion: {
        type: "boolean",
        description: texts.output("isNewVersion"),
      },
      previousStatus: {
        type: "string",
        enum: [...TEMPLATE_STATUSES, ""],
        description: texts.output("previousStatus"),
      },
      changeCount: {
        ...NUMBER,
        minimum: 0,
        description: texts.output("changeCount"),
      },
      locales: {
        type: "array",
        items: STRING,
        description: texts.output("locales"),
      },
      publishedBy: {
        ...STRING,
        description: texts.output("publishedBy"),
      },
      origin: {
        type: "string",
        enum: ["editor", "declaration"],
        description: texts.output("origin"),
      },
      publishedAt: { ...STRING, description: texts.output("publishedAt") },
      deliveryId: {
        ...STRING,
        description: texts.output("deliveryId"),
      },
    },
  },
);
