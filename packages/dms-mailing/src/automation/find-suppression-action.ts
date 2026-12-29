import type { ActionType } from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import { normalizeAddress } from "../db";
import { suppressionEntryOf } from "../services/suppressions";
import { SUPPRESSION_REASONS, type SuppressionReason } from "../types";
import {
  MAX_ADDRESS_LENGTH,
  suppressionAddressSchema,
} from "../validation/suppressions.schema";
import {
  BOOLEAN,
  parseActionInput,
  STRING,
  TENANT_INPUT,
} from "./action-input";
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
    properties: titledProperties(
      {
        tenantId: TENANT_INPUT,
        email: {
          ...STRING,
          format: "email",
          maxLength: MAX_ADDRESS_LENGTH,
        },
      },
      texts.hint,
    ),
    required: ["email"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties(
      {
        suppressed: BOOLEAN,
        suppressionId: STRING,
        email: STRING,
        reason: { ...STRING, enum: [...SUPPRESSION_REASONS] },
        detail: STRING,
        sendId: STRING,
        createdAt: STRING,
      },
      texts.output,
    ),
  },
  async execute(input) {
    const {
      parsed: { email },
      tenantId,
    } = await parseActionInput(
      FIND_SUPPRESSION_ACTION_ID,
      findInputSchema,
      input,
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
