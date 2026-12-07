import { GetRegisteredHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { MODULE_ID } from "../../constants";
import {
  pseudonymOf,
  registerTenantDeletion,
  registerUserDeletion,
} from "../../hooks";

describe("[unit] hooks/gdpr", () => {
  it("purges on workspace deletion under the module id", () => {
    registerTenantDeletion();
    const moduleIds = GetRegisteredHooks(Hook.TENANT_DELETED).map(
      (hook) => hook.moduleId,
    );
    expect(moduleIds).to.include(MODULE_ID);
  });

  it("pseudonymises on account deletion under the module id", () => {
    registerUserDeletion();
    const moduleIds = GetRegisteredHooks(Hook.USER_DELETED).map(
      (hook) => hook.moduleId,
    );
    expect(moduleIds).to.include(MODULE_ID);
  });

  it("gives one user one undeliverable address that hides the user", () => {
    const address = pseudonymOf("user-1");

    expect(pseudonymOf("user-1")).to.equal(address);
    expect(pseudonymOf("user-2")).to.not.equal(address);
    expect(address).to.match(/^deleted-[0-9a-f]+@pseudonymised\.invalid$/);
    expect(address).to.not.contain("user-1");
  });
});
