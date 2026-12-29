import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";

/** Prefix of what a procedure writes as its author: `automation:<procedure id>`. */
const AUTOMATION_ACTOR_PREFIX = "automation:";

/** The author a procedure's write records. */
export const automationActor = (procedureId: string): string =>
  `${AUTOMATION_ACTOR_PREFIX}${procedureId}`;

/**
 * The workspace an action acts in: its `tenantId` input, else the default one,
 * checked to exist so a mistyped id cannot read or write a phantom workspace.
 */
export async function resolveTenant(
  actionId: string,
  tenantId: string | undefined,
): Promise<string> {
  const resolved = tenantId?.trim() || DEFAULT_TENANT_ID;
  if (!(await GetModel(TenantModel).get(resolved)))
    throw new Error(`${actionId}: unknown tenant "${resolved}"`);
  return resolved;
}
