import { GetModel } from "@antelopejs/interface-database-decorators";
import { observeTenantLifecycle } from "@antelopejs/interface-dms/tenant-lifecycle";
import { SendEventModel, SendModel } from "../db";

/**
 * Whether what a writer just stored outlives its workspace. A deletion closes
 * the workspace before it deletes anything: it takes what was stored before
 * the closure, and the writer removes what it stored after.
 */
export async function isWorkspaceDeleted(tenantId: string): Promise<boolean> {
  return (await observeTenantLifecycle(tenantId)).closed;
}

/** Removes the sends just written, and their events, when their workspace was deleted. */
export async function removeSendsIfWorkspaceDeleted(
  tenantId: string,
  sendIds: string[],
): Promise<void> {
  if (!(await isWorkspaceDeleted(tenantId))) return;
  await GetModel(SendModel, tenantId).table.getAll(sendIds).delete().run();
  await new SendEventModel(tenantId).deleteBySends(sendIds);
}
