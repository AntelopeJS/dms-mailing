import type {
  ActionType,
  ExecutionCtx,
  JsonSchema,
} from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import { type MailingSuppression, normalizeAddress } from "../db";
import { liftSuppression, suppressionEntryOf } from "../services/suppressions";
import { SUPPRESSION_REASONS, type SuppressionReason } from "../types";
import {
  MAX_ADDRESS_LENGTH,
  suppressionAddressSchema,
} from "../validation/suppressions.schema";
import { parseInput, TENANT_INPUT } from "./action-input";
import { runAsAutomation } from "./origin";
import { automationActor, resolveTenant } from "./tenant";
import { nodeTexts, titledProperties } from "./texts";

export type UnsuppressAddressInput = {
  tenantId?: string;
  email: string;
  force?: boolean;
};

export type UnsuppressAddressOutput = {
  removed: boolean;
  email: string;
  wasSuppressed: boolean;
  reason?: SuppressionReason;
  refused: boolean;
};

const UNSUPPRESS_ADDRESS_ACTION_ID = "mailing.unsuppress-address";
const texts = nodeTexts("actions", UNSUPPRESS_ADDRESS_ACTION_ID);

/**
 * Reasons that record what a provider said about the address: a procedure
 * lifts them only with `force`.
 */
const PROVIDER_ASSERTED_REASONS = new Set<SuppressionReason>([
  "hard_bounce",
  "complaint",
]);

const liftInputSchema = z.object({
  email: suppressionAddressSchema,
  force: z.boolean().default(false),
});

const STRING: JsonSchema = { type: "string" };

const liftRule =
  (force: boolean) =>
  (row: MailingSuppression): boolean =>
    force || !PROVIDER_ASSERTED_REASONS.has(row.reason);

async function prepareCall(input: UnsuppressAddressInput) {
  const parsed = parseInput(
    UNSUPPRESS_ADDRESS_ACTION_ID,
    liftInputSchema,
    input,
  );
  const tenantId = await resolveTenant(
    UNSUPPRESS_ADDRESS_ACTION_ID,
    input.tenantId,
  );
  return { ...parsed, tenantId, mayLift: liftRule(parsed.force) };
}

const outputOf = (
  email: string,
  row: MailingSuppression | undefined,
  outcome: { removed: boolean; refused: boolean },
): UnsuppressAddressOutput => ({
  removed: outcome.removed,
  email: normalizeAddress(email),
  wasSuppressed: row !== undefined,
  reason: row?.reason,
  refused: outcome.refused,
});

async function lift(
  input: UnsuppressAddressInput,
  ctx: ExecutionCtx,
): Promise<UnsuppressAddressOutput> {
  const { email, tenantId, mayLift } = await prepareCall(input);
  const outcome = await runAsAutomation(ctx, () =>
    liftSuppression(
      tenantId,
      { email },
      automationActor(ctx.procedureId),
      mayLift,
    ),
  );
  return outputOf(email, outcome.row, outcome);
}

async function simulate(
  input: UnsuppressAddressInput,
  ctx: ExecutionCtx,
): Promise<UnsuppressAddressOutput> {
  const { email, tenantId, mayLift } = await prepareCall(input);
  const row = await suppressionEntryOf(tenantId, email);
  const refused = row !== undefined && !mayLift(row);
  ctx.log("info", `test run: "${email}" not lifted in tenant "${tenantId}"`);
  return outputOf(email, row, {
    removed: row !== undefined && !refused,
    refused,
  });
}

export const unsuppressAddressAction: ActionType<
  UnsuppressAddressInput,
  UnsuppressAddressOutput
> = {
  id: UNSUPPRESS_ADDRESS_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-envelope-open",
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
      force: {
        type: "boolean",
        default: false,
        description: texts.hint("force"),
      },
    }),
    required: ["email"],
  },
  outputSchema: {
    type: "object",
    properties: titledProperties({
      removed: {
        type: "boolean",
        description: texts.output("removed"),
      },
      email: { ...STRING, description: texts.output("email") },
      wasSuppressed: {
        type: "boolean",
        description: texts.output("wasSuppressed"),
      },
      reason: {
        ...STRING,
        enum: SUPPRESSION_REASONS,
        description: texts.output("reason"),
      },
      refused: {
        type: "boolean",
        description: texts.output("refused"),
      },
    }),
  },
  execute: lift,
  dryRun: simulate,
};
