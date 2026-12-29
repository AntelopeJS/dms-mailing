import { GetRegisteredHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { MODULE_ID } from "../../constants";
import { pseudonymOf, registerHooks, unregisterHooks } from "../../hooks";

const hasModuleHook = (hook: Hook): boolean =>
  GetRegisteredHooks(hook).some((entry) => entry.moduleId === MODULE_ID);

describe("[unit] hooks/gdpr", () => {
  afterEach(() => {
    unregisterHooks();
  });

  it("registers and unregisters every module lifecycle hook under the module id", () => {
    registerHooks();
    expect(hasModuleHook(Hook.TENANT_DATA_EXPORT)).to.equal(true);
    expect(hasModuleHook(Hook.TENANT_DELETED)).to.equal(true);
    expect(hasModuleHook(Hook.TENANT_BEING_PROVISIONED)).to.equal(true);
    expect(hasModuleHook(Hook.USER_DELETED)).to.equal(true);
    expect(hasModuleHook(Hook.DATABASE_INITIALIZED)).to.equal(true);

    unregisterHooks();
    expect(hasModuleHook(Hook.TENANT_DATA_EXPORT)).to.equal(false);
    expect(hasModuleHook(Hook.TENANT_DELETED)).to.equal(false);
    expect(hasModuleHook(Hook.TENANT_BEING_PROVISIONED)).to.equal(false);
    expect(hasModuleHook(Hook.USER_DELETED)).to.equal(false);
    expect(hasModuleHook(Hook.DATABASE_INITIALIZED)).to.equal(false);
  });

  it("gives one user one undeliverable address that hides the user", () => {
    const address = pseudonymOf("user-1");

    expect(pseudonymOf("user-1")).to.equal(address);
    expect(pseudonymOf("user-2")).to.not.equal(address);
    expect(address).to.match(/^deleted-[0-9a-f]+@pseudonymised\.invalid$/);
    expect(address).to.not.contain("user-1");
  });
});
