import { GetModel } from "@antelopejs/interface-database-decorators";
import { type Hook, type HookHandler } from "@antelopejs/interface-dms/hooks";
import { closeTenantLifecycleAdmission } from "@antelopejs/interface-dms/tenant-lifecycle";
import {
  DeletedWorkspaceModel,
  RetentionRunModel,
  SendEventModel,
  SendModel,
  SettingsModel,
  SuppressionModel,
  TemplateModel,
  TemplateVersionModel,
  WebhookStatusModel,
} from "../db";

/** One deletion per model holding a workspace's mailing data. */
const PURGES: ReadonlyArray<(tenantId: string) => Promise<number | void>> = [
  (tenantId) => GetModel(SendModel, tenantId).table.delete().run(),
  (tenantId) => new SendEventModel(tenantId).deleteAll(),
  (tenantId) => GetModel(SuppressionModel, tenantId).table.delete().run(),
  (tenantId) => GetModel(TemplateVersionModel, tenantId).table.delete().run(),
  (tenantId) => GetModel(TemplateModel, tenantId).table.delete().run(),
  (tenantId) => GetModel(SettingsModel, tenantId).table.delete().run(),
  (tenantId) => GetModel(WebhookStatusModel, tenantId).table.delete().run(),
  (tenantId) => GetModel(RetentionRunModel, tenantId).table.delete().run(),
];

/**
 * Deletes every mailing row of a deleted workspace. A repeated deletion finds
 * nothing left, so the handler needs no operation id.
 *
 * It closes the workspace first, which throws when the deletion is refused:
 * this handler can run before the DMS's own. The mark then tells the writers in
 * progress that their rows must go.
 */
export const purgeTenantMailingData: HookHandler<Hook.TENANT_DELETED> = async (
  tenantId,
) => {
  await closeTenantLifecycleAdmission(tenantId);
  await GetModel(DeletedWorkspaceModel, tenantId).mark(tenantId);
  for (const purge of PURGES) await purge(tenantId);
};

/** A workspace created again under the id of a deleted one keeps its rows. */
export const forgetDeletion: HookHandler<
  Hook.TENANT_BEING_PROVISIONED
> = async ({ tenantId }) => {
  await GetModel(DeletedWorkspaceModel, tenantId).delete(tenantId);
};
