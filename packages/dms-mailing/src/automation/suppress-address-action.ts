import type {
  ActionType,
  ExecutionCtx,
} from "@antelopejs/interface-dms-automation";
import {
  type MailingSuppression,
  normalizeAddress,
  suppressionIdOf,
} from "../db";
import {
  suppressAddressAndRead,
  suppressionEntryOf,
} from "../services/suppressions";
import { SUPPRESSION_REASONS, type SuppressionReason } from "../types";
import {
  AUTOMATION_SUPPRESSION_REASONS,
  automationSuppressionSchema,
  MAX_ADDRESS_LENGTH,
  MAX_NOTE_LENGTH,
} from "../validation/suppressions.schema";
import {
  BOOLEAN,
  parseActionInput,
  STRING,
  TENANT_INPUT,
} from "./action-input";
import { automationActor } from "./tenant";
import { nodeTexts, titledProperties } from "./texts";

export type SuppressAddressInput = {
  tenantId?: string;
  email: string;
  reason?: string;
  detail?: string;
};

export type SuppressAddressOutput = {
  added: boolean;
  suppressionId: string;
  email: string;
  reason: SuppressionReason;
  createdAt: string;
};

const SUPPRESS_ADDRESS_ACTION_ID = "mailing.suppress-address";
const texts = nodeTexts("actions", SUPPRESS_ADDRESS_ACTION_ID);

const outputOf = (
  added: boolean,
  row: MailingSuppression,
): SuppressAddressOutput => ({
  added,
  suppressionId: row._id,
  email: row.email,
  reason: row.reason,
  createdAt: new Date(row.createdAt).toISOString(),
});

async function prepareCall(input: SuppressAddressInput) {
  const { parsed: entry, tenantId } = await parseActionInput(
    SUPPRESS_ADDRESS_ACTION_ID,
    automationSuppressionSchema,
    input,
  );
  return { entry, tenantId };
}

async function suppress(
  input: SuppressAddressInput,
  ctx: ExecutionCtx,
): Promise<SuppressAddressOutput> {
  const { entry, tenantId } = await prepareCall(input);
  const { added, row } = await suppressAddressAndRead(tenantId, {
    email: entry.email,
    reason: entry.reason,
    sendId: "",
    detail: entry.detail || undefined,
    createdBy: automationActor(ctx.procedureId),
  });
  if (!row)
    throw new Error(
      `${SUPPRESS_ADDRESS_ACTION_ID}: "${entry.email}" was lifted while it was being suppressed`,
    );
  return outputOf(added, row);
}

async function simulate(
  input: SuppressAddressInput,
  ctx: ExecutionCtx,
): Promise<SuppressAddressOutput> {
  const { entry, tenantId } = await prepareCall(input);
  const existing = await suppressionEntryOf(tenantId, entry.email);
  ctx.log(
    "info",
    `test run: "${entry.email}" not suppressed in tenant "${tenantId}"`,
  );
  if (existing) return outputOf(false, existing);
  return {
    added: true,
    suppressionId: suppressionIdOf(tenantId, entry.email),
    email: normalizeAddress(entry.email),
    reason: entry.reason,
    createdAt: new Date().toISOString(),
  };
}

export const suppressAddressAction: ActionType<
  SuppressAddressInput,
  SuppressAddressOutput
> = {
  id: SUPPRESS_ADDRESS_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-prohibit",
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
        reason: {
          ...STRING,
          enum: [...AUTOMATION_SUPPRESSION_REASONS],
          default: "manual",
        },
        detail: { ...STRING, maxLength: MAX_NOTE_LENGTH },
      },
      texts.hint,
    ),
    required: ["email"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties(
      {
        added: BOOLEAN,
        suppressionId: STRING,
        email: STRING,
        reason: { ...STRING, enum: [...SUPPRESSION_REASONS] },
        createdAt: STRING,
      },
      texts.output,
    ),
  },
  execute: suppress,
  dryRun: simulate,
};
