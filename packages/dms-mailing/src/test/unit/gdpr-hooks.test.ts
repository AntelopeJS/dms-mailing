import { GetRegisteredHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { MODULE_ID } from "../../constants";
import { pseudonymOf, registerHooks, unregisterHooks } from "../../hooks";

const LIFECYCLE_HOOKS = [
  Hook.TENANT_DATA_EXPORT,
  Hook.TENANT_DELETED,
  Hook.TENANT_BEING_PROVISIONED,
  Hook.USER_DELETED,
  Hook.DATABASE_INITIALIZED,
] as const;

const countModuleHooks = (hook: Hook): number =>
  GetRegisteredHooks(hook).filter((entry) => entry.moduleId === MODULE_ID)
    .length;

describe("[unit] hooks/gdpr", () => {
  it("registers and unregisters every module lifecycle hook under the module id", () => {
    const before = LIFECYCLE_HOOKS.map((hook) => countModuleHooks(hook));
    registerHooks();
    try {
      for (const [index, hook] of LIFECYCLE_HOOKS.entries()) {
        expect(countModuleHooks(hook)).to.equal(before[index] + 1);
      }
    } finally {
      unregisterHooks();
    }
    for (const [index, hook] of LIFECYCLE_HOOKS.entries()) {
      expect(countModuleHooks(hook)).to.equal(before[index]);
    }
  });

  it("gives one user one undeliverable address that hides the user", () => {
    const address = pseudonymOf("user-1");

    expect(pseudonymOf("user-1")).to.equal(address);
    expect(pseudonymOf("user-2")).to.not.equal(address);
    expect(address).to.match(/^deleted-[0-9a-f]+@pseudonymised\.invalid$/);
    expect(address).to.not.contain("user-1");
  });
});
