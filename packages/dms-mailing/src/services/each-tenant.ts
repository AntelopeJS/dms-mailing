import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantModel } from "@antelopejs/interface-dms/db";

/**
 * Runs `task` in every workspace, one after the other. A failure is logged
 * under `label` and never stops the other workspaces.
 */
export async function forEachTenant(
  label: string,
  task: (tenantId: string) => Promise<void>,
): Promise<void> {
  try {
    for (const { _id } of await GetModel(TenantModel).getAll())
      await task(_id).catch((error: unknown) => {
        Logging.Error(`${label} of workspace ${_id} failed:`, error);
      });
  } catch (error) {
    Logging.Error(`${label} failed:`, error);
  }
}
