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
 * Once the DMS database is ready, starts converting the authors stored as
 * names into user ids, in the background: the DMS awaits this hook before it
 * serves. A failure is logged; the hook fires on every start, and each run
 * finds nothing left to change.
 */
const adoptAuthorsOnDatabaseReady: HookHandler<
  Hook.DATABASE_INITIALIZED
> = () => {
  void adoptAllMemberAuthors().catch((error: unknown) => {
    Logging.Error("Adopting the template authors failed:", error);
  });
};

export function registerAuthorAdoption(): void {
  RegisterHook(Hook.DATABASE_INITIALIZED, adoptAuthorsOnDatabaseReady, {
    moduleId: MODULE_ID,
  });
}

export function unregisterAuthorAdoption(): void {
  UnregisterHook(Hook.DATABASE_INITIALIZED, adoptAuthorsOnDatabaseReady);
}
