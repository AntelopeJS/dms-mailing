import type {
  DeclareWebhookSecretResult,
  WebhookSecretDeclaration,
  WebhookSecretOutcome,
} from "@antelopejs/interface-dms-mailing";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { SettingsModel } from "../db";
import type { MailingSettingsValues } from "../types";
import { webhookSecretDeclarationSchema } from "../validation/declarations.schema";
import { parseDeclared } from "./declaration-error";
import { webhookSecretMatches } from "./events";
import { getSettings } from "./settings";

const SET: WebhookSecretOutcome = "set";
const MAX_ATTEMPTS = 5;

/**
 * What declaring `secret` does to the stored one: nothing when it is already
 * stored, nothing when the workspace owner set or rotated it and the caller
 * did not ask to replace it, else a write.
 */
export function webhookSecretOutcome(
  stored: Pick<MailingSettingsValues, "webhookSecret" | "webhookSecretSource">,
  secret: string,
  replaceRotated: boolean,
): WebhookSecretOutcome {
  if (webhookSecretMatches(secret, stored.webhookSecret)) return "unchanged";
  if (stored.webhookSecretSource === "operator" && !replaceRotated)
    return "kept";
  return SET;
}

/**
 * Sets the workspace's webhook secret a project ships as code. The secret is
 * never returned, and a refusal names the rule it broke, never the value. A
 * secret rotated meanwhile is read again, and kept as the owner's.
 */
export async function declareWebhookSecret(
  input: WebhookSecretDeclaration,
): Promise<DeclareWebhookSecretResult> {
  const { tenantId, secret, replaceRotated } = parseDeclared(
    webhookSecretDeclarationSchema,
    input,
    "invalid_webhook_secret",
    "webhook secret declaration",
  );
  const model = GetModel(SettingsModel, tenantId);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const stored = await getSettings(tenantId);
    const outcome = webhookSecretOutcome(stored, secret, replaceRotated);
    if (outcome !== SET) return { outcome };
    const isWritten = await model.updateIf(
      tenantId,
      "webhookSecret",
      stored.webhookSecret || "",
      { webhookSecret: secret, webhookSecretSource: "declared" },
    );
    if (isWritten) return { outcome };
  }
  throw new Error("The webhook secret changed repeatedly; declare it again");
}
