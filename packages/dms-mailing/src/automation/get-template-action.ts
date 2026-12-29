import type { VariableDefinition } from "@antelopejs/interface-dms-mailing";
import type { ActionType } from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import { MAX_LOCALE_LENGTH, MAX_SLUG_LENGTH } from "../constants";
import { templateSummaryOf } from "../services/template-summary";
import {
  TEMPLATE_ATTENTION_REASONS,
  type TemplateAttentionReason,
} from "../types";
import { VARIABLE_TYPES } from "../validation/templates.schema";
import {
  BOOLEAN,
  COUNT,
  isoOrAbsent,
  parseActionInput,
  STRING,
  TENANT_INPUT,
} from "./action-input";
import { TEMPLATE_STATUSES } from "./template-published-trigger";
import { nodeTexts, titledProperties } from "./texts";

export type GetTemplateInput = {
  tenantId?: string;
  slug: string;
  locale?: string;
};

type VariableOutput = { path: string; type: string; required: boolean };

export type GetTemplateOutput = {
  found: boolean;
  slug: string;
  templateId?: string;
  name?: string;
  category?: string;
  status?: string;
  publishedVersion?: number;
  publishedAt?: string;
  hasDraft?: boolean;
  locales?: string[];
  variables?: VariableOutput[];
  requiredVariables?: string[];
  attention?: TemplateAttentionReason[];
};

const GET_TEMPLATE_ACTION_ID = "mailing.get-template";
const texts = nodeTexts("actions", GET_TEMPLATE_ACTION_ID);

/** A template slug as an action input takes it. */
export const slugInputSchema = z.string().trim().min(1).max(MAX_SLUG_LENGTH);

/** A locale as an action input takes it; empty lets the fallback pick. */
export const localeInputSchema = z
  .string()
  .trim()
  .max(MAX_LOCALE_LENGTH)
  .optional()
  .transform((locale) => locale || undefined);

const getTemplateInputSchema = z.object({
  slug: slugInputSchema,
  locale: localeInputSchema,
});

const variableOutput = (variable: VariableDefinition): VariableOutput => ({
  path: variable.path,
  type: variable.type,
  required: variable.required,
});

export const getTemplateAction: ActionType<
  GetTemplateInput,
  GetTemplateOutput
> = {
  id: GET_TEMPLATE_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-envelope-simple",
  sideEffects: false,
  inputSchema: {
    type: "object",
    properties: titledProperties(
      {
        tenantId: TENANT_INPUT,
        slug: {
          ...STRING,
          maxLength: MAX_SLUG_LENGTH,
          pattern: "^[a-z0-9][a-z0-9-]*$",
        },
        locale: { ...STRING, maxLength: MAX_LOCALE_LENGTH },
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
        name: STRING,
        category: STRING,
        status: { ...STRING, enum: TEMPLATE_STATUSES },
        publishedVersion: COUNT,
        publishedAt: STRING,
        hasDraft: BOOLEAN,
        locales: { type: "array", items: STRING },
        variables: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: STRING,
              type: { ...STRING, enum: [...VARIABLE_TYPES] },
              required: BOOLEAN,
            },
          },
        },
        requiredVariables: { type: "array", items: STRING },
        attention: {
          type: "array",
          items: { ...STRING, enum: [...TEMPLATE_ATTENTION_REASONS] },
        },
      },
      texts.output,
      ["templateId", "name"],
    ),
  },
  async execute(input) {
    const {
      parsed: { slug, locale },
      tenantId,
    } = await parseActionInput(
      GET_TEMPLATE_ACTION_ID,
      getTemplateInputSchema,
      input,
    );
    const summary = await templateSummaryOf(tenantId, slug, locale);
    if (!summary) return { found: false, slug };
    return {
      found: true,
      slug,
      templateId: summary.templateId,
      name: summary.name,
      category: summary.category,
      status: summary.status,
      publishedVersion: summary.publishedVersion,
      publishedAt: isoOrAbsent(summary.publishedAt),
      hasDraft: summary.hasDraft,
      locales: summary.locales,
      variables: summary.variables.map(variableOutput),
      requiredVariables: summary.variables
        .filter((variable) => variable.required)
        .map((variable) => variable.path),
      attention: summary.attention,
    };
  },
};
