import type {
  ActionType,
  JsonSchema,
} from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import {
  type TemplateNeedingAttention,
  templatesNeedingAttention,
} from "../services/template-attention";
import { TEMPLATE_ATTENTION_REASONS } from "../types";
import {
  BOOLEAN,
  COUNT,
  parseActionInput,
  STRING,
  TENANT_INPUT,
} from "./action-input";
import { TEMPLATE_STATUSES } from "./template-published-trigger";
import { nodeTexts, titledProperties } from "./texts";

export type ListAttentionInput = {
  tenantId?: string;
  reasons?: string[];
  limit?: number;
};

export type ListAttentionOutput = {
  templates: TemplateNeedingAttention[];
  count: number;
  truncated: boolean;
};

const LIST_ATTENTION_ACTION_ID = "mailing.list-attention";
const texts = nodeTexts("actions", LIST_ATTENTION_ACTION_ID);

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const listAttentionInputSchema = z.object({
  reasons: z.array(z.enum(TEMPLATE_ATTENTION_REASONS)).default([]),
  limit: z.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
});

const REASON: JsonSchema = { ...STRING, enum: [...TEMPLATE_ATTENTION_REASONS] };

export const listAttentionAction: ActionType<
  ListAttentionInput,
  ListAttentionOutput
> = {
  id: LIST_ATTENTION_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-warning-circle",
  sideEffects: false,
  inputSchema: {
    type: "object",
    properties: titledProperties(
      {
        tenantId: TENANT_INPUT,
        reasons: { type: "array", items: REASON },
        limit: {
          type: "number",
          multipleOf: 1,
          minimum: 1,
          maximum: MAX_LIMIT,
          default: DEFAULT_LIMIT,
        },
      },
      texts.hint,
    ),
  },
  outputSchema: {
    type: "object",
    properties: titledProperties(
      {
        templates: {
          type: "array",
          items: {
            type: "object",
            properties: {
              templateId: STRING,
              slug: STRING,
              status: { ...STRING, enum: TEMPLATE_STATUSES },
              reasons: { type: "array", items: REASON },
            },
          },
        },
        count: COUNT,
        truncated: BOOLEAN,
      },
      texts.output,
    ),
  },
  async execute(input) {
    const {
      parsed: { reasons, limit },
      tenantId,
    } = await parseActionInput(
      LIST_ATTENTION_ACTION_ID,
      listAttentionInputSchema,
      input,
    );
    const { templates, count } = await templatesNeedingAttention(
      tenantId,
      reasons,
      limit,
    );
    return { templates, count, truncated: count > limit };
  },
};
