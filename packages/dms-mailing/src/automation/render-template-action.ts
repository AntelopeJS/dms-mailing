import type {
  ActionType,
  JsonObject,
} from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import { MAX_LOCALE_LENGTH, MAX_SLUG_LENGTH } from "../constants";
import { renderTemplate } from "../services/render-template";
import { jsonObjectSchema } from "../validation/json.schema";
import {
  BOOLEAN,
  COUNT,
  parseActionInput,
  STRING,
  TENANT_INPUT,
} from "./action-input";
import { localeInputSchema, slugInputSchema } from "./get-template-action";
import { nodeTexts, titledProperties } from "./texts";

export type RenderTemplateInput = {
  tenantId?: string;
  slug: string;
  locale?: string;
  variables?: JsonObject;
  version?: string;
  includeHtml?: boolean;
};

export type RenderTemplateOutput = {
  subject: string;
  preheader: string;
  html?: string;
  text: string;
  locale: string;
  version: number;
  missing: string[];
};

const RENDER_TEMPLATE_ACTION_ID = "mailing.render-template";
const texts = nodeTexts("actions", RENDER_TEMPLATE_ACTION_ID);

const VERSION_NUMBER = /^[1-9][0-9]*$/;

const versionSchema = z
  .string()
  .trim()
  .optional()
  .transform((value, ctx) => {
    if (!value || value === "published") return "published" as const;
    if (value === "draft") return "draft" as const;
    if (VERSION_NUMBER.test(value)) return Number(value);
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'expected "published", "draft" or a version number',
    });
    return z.NEVER;
  });

const renderInputSchema = z.object({
  slug: slugInputSchema,
  locale: localeInputSchema,
  variables: jsonObjectSchema.optional(),
  version: versionSchema,
  includeHtml: z.boolean().default(true),
});

export const renderTemplateAction: ActionType<
  RenderTemplateInput,
  RenderTemplateOutput
> = {
  id: RENDER_TEMPLATE_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-file-html",
  sideEffects: false,
  inputSchema: {
    type: "object",
    properties: titledProperties(
      {
        tenantId: TENANT_INPUT,
        slug: { ...STRING, maxLength: MAX_SLUG_LENGTH },
        locale: { ...STRING, maxLength: MAX_LOCALE_LENGTH },
        variables: { type: "object" },
        version: { ...STRING, default: "published" },
        includeHtml: { ...BOOLEAN, default: true },
      },
      texts.hint,
    ),
    required: ["slug"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties(
      {
        subject: STRING,
        preheader: STRING,
        html: STRING,
        text: STRING,
        locale: STRING,
        version: COUNT,
        missing: { type: "array", items: STRING },
      },
      texts.output,
    ),
  },
  async execute(input) {
    const { parsed, tenantId } = await parseActionInput(
      RENDER_TEMPLATE_ACTION_ID,
      renderInputSchema,
      input,
    );
    const { html, ...rendered } = await renderTemplate(tenantId, parsed.slug, {
      locale: parsed.locale,
      variables: parsed.variables,
      version: parsed.version,
    });
    if (!parsed.includeHtml) return rendered;
    return { ...rendered, html };
  },
};
