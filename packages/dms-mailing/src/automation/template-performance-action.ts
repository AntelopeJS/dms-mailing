import type {
  ActionType,
  JsonSchema,
} from "@antelopejs/interface-dms-automation";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import { MAX_SLUG_LENGTH } from "../constants";
import { TemplateModel } from "../db";
import { templatePerformanceIn } from "../services/template-stats";
import { optionalDate, parseInput, TENANT_INPUT } from "./action-input";
import { slugInputSchema } from "./get-template-action";
import { requestedWindow } from "./send-stats-action";
import { resolveTenant } from "./tenant";
import { nodeTexts, titledProperties } from "./texts";

export type TemplatePerformanceInput = {
  tenantId?: string;
  slug: string;
  from?: string;
  to?: string;
};

export type TemplatePerformanceOutput = {
  found: boolean;
  slug: string;
  templateId?: string;
  sends?: number;
  openRate?: number;
  problems?: number;
  lastSentAt?: string;
  sources?: { source: string; count: number }[];
  fallbacks?: { requested: string; used: string; count: number }[];
};

const TEMPLATE_PERFORMANCE_ACTION_ID = "mailing.template-performance";
const texts = nodeTexts("actions", TEMPLATE_PERFORMANCE_ACTION_ID);

const DEFAULT_WINDOW_DAYS = 30;

const performanceInputSchema = z.object({
  slug: slugInputSchema,
  from: optionalDate,
  to: optionalDate,
});

const STRING: JsonSchema = { type: "string" };
const COUNT: JsonSchema = { type: "number", minimum: 0 };

export const templatePerformanceAction: ActionType<
  TemplatePerformanceInput,
  TemplatePerformanceOutput
> = {
  id: TEMPLATE_PERFORMANCE_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-chart-line-up",
  sideEffects: false,
  inputSchema: {
    type: "object",
    properties: titledProperties({
      tenantId: TENANT_INPUT,
      slug: {
        ...STRING,
        maxLength: MAX_SLUG_LENGTH,
        description: texts.hint("slug"),
      },
      from: {
        ...STRING,
        format: "date-time",
        description: texts.hint("from"),
      },
      to: {
        ...STRING,
        format: "date-time",
        description: texts.hint("to"),
      },
    }),
    required: ["slug"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties({
      found: { type: "boolean", description: texts.output("found") },
      slug: { ...STRING, description: texts.output("slug") },
      templateId: STRING,
      sends: { ...COUNT, description: texts.output("sends") },
      openRate: {
        type: "number",
        minimum: 0,
        maximum: 100,
        description: texts.output("openRate"),
      },
      problems: { ...COUNT, description: texts.output("problems") },
      lastSentAt: { ...STRING, description: texts.output("lastSentAt") },
      sources: {
        type: "array",
        description: texts.output("sources"),
        items: {
          type: "object",
          properties: { source: STRING, count: COUNT },
        },
      },
      fallbacks: {
        type: "array",
        description: texts.output("fallbacks"),
        items: {
          type: "object",
          properties: { requested: STRING, used: STRING, count: COUNT },
        },
      },
    }),
  },
  async execute(input) {
    const { slug, from, to } = parseInput(
      TEMPLATE_PERFORMANCE_ACTION_ID,
      performanceInputSchema,
      input,
    );
    const tenantId = await resolveTenant(
      TEMPLATE_PERFORMANCE_ACTION_ID,
      input.tenantId,
    );
    const template = await GetModel(TemplateModel, tenantId).getBySlug(slug);
    if (!template) return { found: false, slug };
    const performance = await templatePerformanceIn(
      tenantId,
      template,
      requestedWindow(from, to, DEFAULT_WINDOW_DAYS),
    );
    return {
      found: true,
      slug,
      templateId: performance.id,
      sends: performance.sends,
      openRate: performance.openRate ?? 0,
      problems: performance.problems,
      lastSentAt: performance.lastSentAt ?? undefined,
      sources: performance.sources,
      fallbacks: performance.fallbacks,
    };
  },
};
