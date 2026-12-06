import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { expect } from "chai";

const AUTOMATION_INTERFACE = "@antelopejs/interface-dms-automation";

const LOAD_WITHOUT_AUTOMATION = `
const Module = require("node:module");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === ${JSON.stringify(AUTOMATION_INTERFACE)}) {
    const error = new Error("Cannot find module '" + request + "'");
    error.code = "MODULE_NOT_FOUND";
    throw error;
  }
  return resolve.call(this, request, ...rest);
};
require(process.argv[1]);
const automation = require(process.argv[2]);
automation.registerAutomationNodes().then(() => console.log("loaded"));
`;

describe("[unit] module without the automation interface", () => {
  it("loads and registers nothing when the optional package is not installed", () => {
    const dist = join(__dirname, "../..");
    const child = spawnSync(
      process.execPath,
      [
        "-e",
        LOAD_WITHOUT_AUTOMATION,
        join(dist, "index.js"),
        join(dist, "automation/index.js"),
      ],
      { encoding: "utf8" },
    );

    expect(child.stderr).to.equal("");
    expect(child.stdout.trim()).to.equal("loaded");
  });
});
