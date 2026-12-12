import { Logging } from "@antelopejs/interface-core/logging";
import {
  Hook,
  type HookHandler,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { MODULE_ID } from "../constants";
import { adoptAllMemberAuthors } from "../services/author-adoption";

/**
 * Once the DMS database is ready, converts the authors stored as names into
 * user ids. A failure is logged and never reaches the DMS start; the hook
 * fires on every start, and each run finds nothing left to change.
 */
const adoptAuthorsOnDatabaseReady: HookHandler<
  Hook.DATABASE_INITIALIZED
> = async () => {
  try {
    await adoptAllMemberAuthors();
  } catch (error) {
    Logging.Error("Adopting the template authors failed:", error);
  }
};

export function registerAuthorAdoption(): void {
  RegisterHook(Hook.DATABASE_INITIALIZED, adoptAuthorsOnDatabaseReady, {
    moduleId: MODULE_ID,
  });
}

export function unregisterAuthorAdoption(): void {
  UnregisterHook(Hook.DATABASE_INITIALIZED, adoptAuthorsOnDatabaseReady);
}
