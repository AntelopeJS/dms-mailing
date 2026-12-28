import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DeletedWorkspaceModel, SendEventModel, SendModel } from "../db";

/**
 * Removes what a writer just stored when its workspace was deleted meanwhile.
 * A deletion marks the workspace before it deletes anything: it takes the rows
 * stored before the mark, and their writer removes those stored after.
 *
 * The write itself succeeded, so a check that fails is logged and the rows stay.
 * @returns Whether the rows were removed
 */
export async function removeIfWorkspaceDeleted(
  tenantId: string,
  remove: () => Promise<number | void>,
): Promise<boolean> {
  try {
    if (!(await GetModel(DeletedWorkspaceModel, tenantId).get(tenantId)))
      return false;
    await remove();
    return true;
  } catch (error) {
    Logging.Error(
      `[dms-mailing] Could not check whether workspace ${tenantId} was deleted:`,
      error,
    );
    return false;
  }
}

/** {@link removeIfWorkspaceDeleted} for sends and their events. */
export async function removeSendsIfWorkspaceDeleted(
  tenantId: string,
  sendIds: string[],
): Promise<void> {
  await removeIfWorkspaceDeleted(tenantId, async () => {
    await GetModel(SendModel, tenantId).table.getAll(sendIds).delete().run();
    await new SendEventModel(tenantId).deleteBySends(sendIds);
  });
}
