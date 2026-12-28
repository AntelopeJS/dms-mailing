import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  Hook,
  type HookHandler,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { closeTenantLifecycleAdmission } from "@antelopejs/interface-dms/tenant-lifecycle";
import { MODULE_ID } from "../constants";
import {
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
 * It closes the workspace first: this handler can run before the DMS's own,
 * and a writer in progress reads the closure to know its rows must go.
 */
export const purgeTenantMailingData: HookHandler<Hook.TENANT_DELETED> = async (
  tenantId,
) => {
  await closeTenantLifecycleAdmission(tenantId);
  for (const purge of PURGES) await purge(tenantId);
};

export function registerTenantDeletion(): void {
  RegisterHook(Hook.TENANT_DELETED, purgeTenantMailingData, {
    moduleId: MODULE_ID,
  });
}

export function unregisterTenantDeletion(): void {
  UnregisterHook(Hook.TENANT_DELETED, purgeTenantMailingData);
}
