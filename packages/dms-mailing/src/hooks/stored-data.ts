import {
  Hook,
  type HookHandler,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { MODULE_ID } from "../constants";
import { adoptMemberAuthors } from "../services/author-adoption";
import { forEachTenant } from "../services/each-tenant";
import { mergeSuppressionTwins } from "../services/suppressions";

async function convertStoredData(): Promise<void> {
  await forEachTenant("Adopting the template authors", adoptMemberAuthors);
  await forEachTenant("Merging the suppression list", mergeSuppressionTwins);
}

/**
 * Once the DMS database is ready, starts converting what earlier releases
 * stored, in the background: the DMS awaits this hook before it serves. The
 * hook fires on every start, and a repeated run finds nothing left to change.
 */
const convertOnDatabaseReady: HookHandler<Hook.DATABASE_INITIALIZED> = () => {
  void convertStoredData();
};

export function registerStoredDataConversion(): void {
  RegisterHook(Hook.DATABASE_INITIALIZED, convertOnDatabaseReady, {
    moduleId: MODULE_ID,
  });
}

export function unregisterStoredDataConversion(): void {
  UnregisterHook(Hook.DATABASE_INITIALIZED, convertOnDatabaseReady);
}
