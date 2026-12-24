import type { VariableDefinition } from "@antelopejs/interface-dms-mailing";
import type {
  ActionType,
  JsonSchema,
} from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import { MAX_SLUG_LENGTH } from "../constants";
import { templateSummaryOf } from "../services/template-summary";
import type { TemplateAttentionReason } from "../types";
import { isoOrAbsent, parseInput, TENANT_INPUT } from "./action-input";
import { resolveTenant } from "./tenant";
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

/** The longest locale code a template input takes (BCP 47). */
export const MAX_LOCALE_LENGTH = 35;

const VARIABLE_TYPES = [
  "string",
  "text",
  "number",
  "money",
  "date",
  "url",
  "boolean",
  "array",
];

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

const STRING: JsonSchema = { type: "string" };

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
    properties: titledProperties({
      tenantId: TENANT_INPUT,
      slug: {
        ...STRING,
        maxLength: MAX_SLUG_LENGTH,
        pattern: "^[a-z0-9][a-z0-9-]*$",
        description: texts.hint("slug"),
      },
      locale: {
        ...STRING,
        maxLength: MAX_LOCALE_LENGTH,
        description: texts.hint("locale"),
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
      name: STRING,
      category: { ...STRING, description: texts.output("category") },
      status: {
        ...STRING,
        enum: TEMPLATE_STATUSES,
        description: texts.output("status"),
      },
      publishedVersion: {
        type: "number",
        minimum: 0,
        description: texts.output("publishedVersion"),
      },
      publishedAt: { ...STRING, description: texts.output("publishedAt") },
      hasDraft: {
        type: "boolean",
        description: texts.output("hasDraft"),
      },
      locales: {
        type: "array",
        items: STRING,
        description: texts.output("locales"),
      },
      variables: {
        type: "array",
        description: texts.output("variables"),
        items: {
          type: "object",
          properties: {
            path: STRING,
            type: { ...STRING, enum: VARIABLE_TYPES },
            required: { type: "boolean" },
          },
        },
      },
      requiredVariables: {
        type: "array",
        items: STRING,
        description: texts.output("requiredVariables"),
      },
      attention: {
        type: "array",
        items: {
          ...STRING,
          enum: ["stale_draft", "never_sent", "missing_locale"],
        },
        description: texts.output("attention"),
      },
    }),
  },
  async execute(input) {
    const { slug, locale } = parseInput(
      GET_TEMPLATE_ACTION_ID,
      getTemplateInputSchema,
      input,
    );
    const tenantId = await resolveTenant(
      GET_TEMPLATE_ACTION_ID,
      input.tenantId,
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
