import type {
  ActionType,
  JsonObject,
  JsonSchema,
} from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import { MAX_SLUG_LENGTH } from "../constants";
import { renderTemplate } from "../services/render-template";
import { jsonObjectSchema } from "../validation/json.schema";
import { parseInput, TENANT_INPUT } from "./action-input";
import {
  localeInputSchema,
  MAX_LOCALE_LENGTH,
  slugInputSchema,
} from "./get-template-action";
import { resolveTenant } from "./tenant";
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

const STRING: JsonSchema = { type: "string" };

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
    properties: titledProperties({
      tenantId: TENANT_INPUT,
      slug: {
        ...STRING,
        maxLength: MAX_SLUG_LENGTH,
        description: texts.hint("slug"),
      },
      locale: {
        ...STRING,
        maxLength: MAX_LOCALE_LENGTH,
        description: texts.hint("locale"),
      },
      variables: {
        type: "object",
        description: texts.hint("variables"),
      },
      version: {
        ...STRING,
        default: "published",
        description: texts.hint("version"),
      },
      includeHtml: {
        type: "boolean",
        default: true,
        description: texts.hint("includeHtml"),
      },
    }),
    required: ["slug"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties({
      subject: { ...STRING, description: texts.output("subject") },
      preheader: { ...STRING, description: texts.output("preheader") },
      html: {
        ...STRING,
        description: texts.output("html"),
      },
      text: { ...STRING, description: texts.output("text") },
      locale: { ...STRING, description: texts.output("locale") },
      version: {
        type: "number",
        minimum: 0,
        description: texts.output("version"),
      },
      missing: {
        type: "array",
        items: STRING,
        description: texts.output("missing"),
      },
    }),
  },
  async execute(input) {
    const parsed = parseInput(
      RENDER_TEMPLATE_ACTION_ID,
      renderInputSchema,
      input,
    );
    const tenantId = await resolveTenant(
      RENDER_TEMPLATE_ACTION_ID,
      input.tenantId,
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
