import {
  Hook,
  type HookHandler,
  RegisterHook,
  RegisterTenantDataExportContributor,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { MODULE_ID } from "../constants";
import { convertOnDatabaseReady } from "./stored-data";
import { forgetDeletion, purgeTenantMailingData } from "./tenant-deletion";
import { contributeTenantExport } from "./tenant-export";
import { pseudonymiseDeletedUser } from "./user-deletion";

export { pseudonymOf } from "./user-deletion";

interface HookRegistration {
  register(): void;
  unregister(): void;
}

function hookRegistration<H extends Hook>(
  hook: H,
  handler: HookHandler<H>,
): HookRegistration {
  return {
    register: () => RegisterHook(hook, handler, { moduleId: MODULE_ID }),
    unregister: () => UnregisterHook(hook, handler),
  };
}

const HOOKS: readonly HookRegistration[] = [
  {
    register: () =>
      RegisterTenantDataExportContributor(MODULE_ID, contributeTenantExport),
    unregister: () =>
      UnregisterHook(Hook.TENANT_DATA_EXPORT, contributeTenantExport),
  },
  hookRegistration(Hook.TENANT_BEING_PROVISIONED, forgetDeletion),
  hookRegistration(Hook.TENANT_DELETED, purgeTenantMailingData),
  hookRegistration(Hook.USER_DELETED, pseudonymiseDeletedUser),
  hookRegistration(Hook.DATABASE_INITIALIZED, convertOnDatabaseReady),
];

export function registerHooks(): void {
  for (const hook of HOOKS) hook.register();
}

export function unregisterHooks(): void {
  for (const hook of HOOKS) hook.unregister();
}
