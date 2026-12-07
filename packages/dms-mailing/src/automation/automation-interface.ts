import type { ProcedureOrigin } from "@antelopejs/interface-dms-automation";

const AUTOMATION_INTERFACE_PACKAGE = "@antelopejs/interface-dms-automation";

/** The optional automation interface package. */
export type AutomationInterface =
  typeof import("@antelopejs/interface-dms-automation");

interface ModuleLoadError extends Error {
  code?: string;
}

let automationInterfacePromise:
  | Promise<AutomationInterface | undefined>
  | undefined;
let automationInterface: AutomationInterface | undefined;

function isMissingAutomationInterface(error: ModuleLoadError): boolean {
  const firstLine = error.message.split("\n", 1)[0] ?? "";
  return (
    ["MODULE_NOT_FOUND", "ERR_MODULE_NOT_FOUND"].includes(error.code ?? "") &&
    (firstLine === `Cannot find module '${AUTOMATION_INTERFACE_PACKAGE}'` ||
      firstLine.startsWith(
        `Cannot find package '${AUTOMATION_INTERFACE_PACKAGE}' imported from `,
      ))
  );
}

async function importAutomationInterface(): Promise<
  AutomationInterface | undefined
> {
  try {
    automationInterface = await import("@antelopejs/interface-dms-automation");
    return automationInterface;
  } catch (error) {
    if (error instanceof Error && isMissingAutomationInterface(error))
      return undefined;
    throw error;
  }
}

/**
 * The automation interface package, loaded once; `undefined` when it is not
 * installed, so the module runs without it.
 */
export function loadAutomationInterface(): Promise<
  AutomationInterface | undefined
> {
  automationInterfacePromise ??= importAutomationInterface();
  return automationInterfacePromise;
}

/**
 * The run whose step executes in the caller's async chain, as
 * `GetProcedureOrigin` answers; `undefined` outside a step, and without the
 * package {@link loadAutomationInterface} loads.
 */
export function procedureOrigin(): ProcedureOrigin | undefined {
  return automationInterface?.GetProcedureOrigin();
}

/** {@link procedureOrigin} as the JSON a row keeps, to hand back later. */
export function procedureOriginJson(): string | undefined {
  const origin = procedureOrigin();
  if (!origin) return undefined;
  const { procedureId, procedureName, runId, chain } = origin;
  return JSON.stringify({ procedureId, procedureName, runId, chain });
}
