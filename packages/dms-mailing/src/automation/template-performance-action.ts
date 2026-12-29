import type { ActionType } from "@antelopejs/interface-dms-automation";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import { MAX_SLUG_LENGTH } from "../constants";
import { TemplateModel } from "../db";
import { templatePerformanceIn } from "../services/template-stats";
import { requestedWindow } from "../services/window";
import {
  BOOLEAN,
  COUNT,
  optionalDate,
  parseActionInput,
  STRING,
  TENANT_INPUT,
} from "./action-input";
import { slugInputSchema } from "./get-template-action";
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

const performanceInputSchema = z.object({
  slug: slugInputSchema,
  from: optionalDate,
  to: optionalDate,
});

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
    properties: titledProperties(
      {
        tenantId: TENANT_INPUT,
        slug: { ...STRING, maxLength: MAX_SLUG_LENGTH },
        from: { ...STRING, format: "date-time" },
        to: { ...STRING, format: "date-time" },
      },
      texts.hint,
    ),
    required: ["slug"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties(
      {
        found: BOOLEAN,
        slug: STRING,
        templateId: STRING,
        sends: COUNT,
        openRate: { type: "number", minimum: 0, maximum: 100 },
        problems: COUNT,
        lastSentAt: STRING,
        sources: {
          type: "array",
          items: {
            type: "object",
            properties: { source: STRING, count: COUNT },
          },
        },
        fallbacks: {
          type: "array",
          items: {
            type: "object",
            properties: { requested: STRING, used: STRING, count: COUNT },
          },
        },
      },
      texts.output,
      ["templateId"],
    ),
  },
  async execute(input) {
    const {
      parsed: { slug, from, to },
      tenantId,
    } = await parseActionInput(
      TEMPLATE_PERFORMANCE_ACTION_ID,
      performanceInputSchema,
      input,
    );
    const template = await GetModel(TemplateModel, tenantId).getBySlug(slug);
    if (!template) return { found: false, slug };
    const performance = await templatePerformanceIn(
      tenantId,
      template,
      requestedWindow(from, to),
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
