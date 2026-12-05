import type {
  ActionType,
  JsonSchema,
} from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import { normalizeAddress } from "../db";
import { suppressionEntryOf } from "../services/suppressions";
import { SUPPRESSION_REASONS, type SuppressionReason } from "../types";
import {
  MAX_ADDRESS_LENGTH,
  suppressionAddressSchema,
} from "../validation/suppressions.schema";
import { parseInput, TENANT_INPUT } from "./action-input";
import { resolveTenant } from "./tenant";
import { nodeTexts, titledProperties } from "./texts";

export type FindSuppressionInput = { tenantId?: string; email: string };

export type FindSuppressionOutput = {
  suppressed: boolean;
  suppressionId?: string;
  email: string;
  reason?: SuppressionReason;
  detail?: string;
  sendId?: string;
  createdAt?: string;
};

const FIND_SUPPRESSION_ACTION_ID = "mailing.find-suppression";
const texts = nodeTexts("actions", FIND_SUPPRESSION_ACTION_ID);

const STRING: JsonSchema = { type: "string" };

const findInputSchema = z.object({ email: suppressionAddressSchema });

export const findSuppressionAction: ActionType<
  FindSuppressionInput,
  FindSuppressionOutput
> = {
  id: FIND_SUPPRESSION_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-magnifying-glass",
  sideEffects: false,
  inputSchema: {
    type: "object",
    properties: titledProperties({
      tenantId: TENANT_INPUT,
      email: {
        ...STRING,
        format: "email",
        maxLength: MAX_ADDRESS_LENGTH,
        description: texts.hint("email"),
      },
    }),
    required: ["email"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties({
      suppressed: {
        type: "boolean",
        description: texts.output("suppressed"),
      },
      suppressionId: { ...STRING, description: texts.output("suppressionId") },
      email: {
        ...STRING,
        description: texts.output("email"),
      },
      reason: {
        ...STRING,
        enum: SUPPRESSION_REASONS,
        description: texts.output("reason"),
      },
      detail: { ...STRING, description: texts.output("detail") },
      sendId: {
        ...STRING,
        description: texts.output("sendId"),
      },
      createdAt: { ...STRING, description: texts.output("createdAt") },
    }),
  },
  async execute(input) {
    const { email } = parseInput(
      FIND_SUPPRESSION_ACTION_ID,
      findInputSchema,
      input,
    );
    const tenantId = await resolveTenant(
      FIND_SUPPRESSION_ACTION_ID,
      input.tenantId,
    );
    const row = await suppressionEntryOf(tenantId, email);
    if (!row) return { suppressed: false, email: normalizeAddress(email) };
    return {
      suppressed: true,
      suppressionId: row._id,
      email: row.email,
      reason: row.reason,
      detail: row.detail || undefined,
      sendId: row.sendId || undefined,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  },
};
