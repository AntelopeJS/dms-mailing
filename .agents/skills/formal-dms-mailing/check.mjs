import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkSpec, EXIT } from "@antelopejs/tooling-configs/formal";

const SCRIPT = fileURLToPath(import.meta.url);
const SKILL = dirname(SCRIPT);
const REPO = resolve(SKILL, "../../..");
const SPEC = "MailingEvents";
const COVERED_RECORD = join(SKILL, "covered.json");
const EVENTS_SOURCE = "packages/dms-mailing/src/services/events.ts";
const TYPES_SOURCE = "packages/dms-mailing/src/types/sends.ts";
const IMPORT_SOURCE = "packages/dms-mailing/src/services/send-import.ts";
/** The files the model is read from, whose digests `covered.json` records. */
const COVERS = [
  EVENTS_SOURCE,
  TYPES_SOURCE,
  "packages/dms-mailing/src/db/models/sends.model.ts",
  "packages/dms-mailing/src/db/models/send-events.model.ts",
  "packages/dms-mailing/src/db/streams/send-events.stream.ts",
  "packages/dms-mailing/src/crons/retention.ts",
  IMPORT_SOURCE,
];

/**
 * The invariants each configuration breaks on the current code, with the number of states in TLC's shortest
 * counterexample. SKILL.md tells each one as a finding.
 *
 * @type {Record<string, Record<string, number>>}
 */
const FINDINGS = {
  fold: { StatusFollowsEventTime: 9 },
  race: { CountedOnce: 9 },
  import: { ImportedEventsAttached: 12, CountedOnce: 6 },
  "import-retry": { ImportedTimelineComplete: 24 },
};

/**
 * The text a `const` of a source file is initialised with.
 *
 * @param {string} file A repository path
 * @param {string} name The constant
 * @returns {string} What follows its `=`, up to the `;` that ends the line
 */
function initializer(file, name) {
  const source = readFileSync(join(REPO, file), "utf8");
  const match = new RegExp(String.raw`^(?:export )?const ${name}\b[^=]*=\s*([\s\S]*?);$`, "m").exec(source);
  if (!match) throw new Error(`cannot read ${name} from ${file}; MailingTables.tla is built from it, update check.mjs`);
  return match[1];
}

/**
 * Whether `importSends` writes an imported send before its events, read from the order of its calls to `importOne`,
 * which writes the send, and to `insertForActiveSends`.
 *
 * @returns {boolean} `true` when the send is written first
 */
function importWritesSendFirst() {
  const source = readFileSync(join(REPO, IMPORT_SOURCE), "utf8");
  const start = source.indexOf("async function importSends(");
  const body = start < 0 ? "" : source.slice(start, source.indexOf("\n}\n", start));
  const send = body.indexOf("importOne(");
  const event = body.indexOf("insertForActiveSends(");
  if (send < 0 || event < 0) {
    throw new Error(`cannot read the write order of importSends from ${IMPORT_SOURCE}; MailingTables.tla is built from it, update check.mjs`);
  }
  return send < event;
}

/**
 * @param {string} text An initializer
 * @param {RegExp} pattern A global pattern with one or two groups
 * @returns {string[][]} The groups of each match
 */
function groups(text, pattern) {
  return Array.from(text.matchAll(pattern), (match) => match.slice(1));
}

/**
 * @param {string[]} items Strings
 * @returns {string} A TLA+ set of them
 */
function tlaSet(items) {
  return `{${items.map((item) => JSON.stringify(item)).join(", ")}}`;
}

/**
 * @param {string[][]} entries Field and TLA+ value pairs
 * @returns {string} A TLA+ record of them, or an empty function when there is none
 */
function tlaRecord(entries) {
  if (entries.length === 0) return String.raw`[field \in {} |-> 0]`;
  return `[${entries.map(([field, value]) => `${field} |-> ${value}`).join(", ")}]`;
}

/**
 * The status tables of `services/events.ts` and the webhook's event types, as the TLA+ module the spec extends.
 *
 * @returns {string} `MailingTables.tla`
 */
function tablesModule() {
  const rank = groups(initializer(EVENTS_SOURCE, "RANK"), /(\w+): (\d+)/g);
  const counters = groups(initializer(EVENTS_SOURCE, "COUNTERS"), /(\w+): "(\w+)"/g);
  const deferrable = groups(initializer(EVENTS_SOURCE, "DEFERRABLE_STATUSES"), /"(\w+)"/g).flat();
  const eventTypes = groups(initializer(TYPES_SOURCE, "SEND_EVENT_TYPES"), /"(\w+)"/g).flat();
  const attempts = initializer(EVENTS_SOURCE, "MAX_ACTIVITY_ATTEMPTS");
  const statuses = rank.map(([status]) => status);
  const unranked = [...eventTypes, ...deferrable, "delivered"].filter((status) => !statuses.includes(status));
  if (unranked.length > 0) throw new Error(`RANK in ${EVENTS_SOURCE} has no rank for ${unranked.join(", ")}`);
  if (!/^\d+$/.test(attempts)) throw new Error(`MAX_ACTIVITY_ATTEMPTS in ${EVENTS_SOURCE} is not a number`);
  return [
    "---- MODULE MailingTables ----",
    `SendStatuses == ${tlaSet(statuses)}`,
    `SendEventTypes == ${tlaSet(eventTypes)}`,
    `Rank == ${tlaRecord(rank)}`,
    `DeferrableStatuses == ${tlaSet(deferrable)}`,
    `Counters == ${tlaRecord(counters.map(([type, field]) => [type, JSON.stringify(field)]))}`,
    `MaxActivityAttempts == ${attempts}`,
    `ImportSendFirst == ${importWritesSendFirst() ? "TRUE" : "FALSE"}`,
    "====",
    "",
  ].join("\n");
}

/**
 * Writes the spec, both configurations and the tables read from the code into one folder.
 *
 * @param {string} dir The folder
 */
function writeModel(dir) {
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(SKILL, `${SPEC}.tla`), join(dir, `${SPEC}.tla`));
  for (const config of Object.keys(FINDINGS)) copyFileSync(join(SKILL, `${config}.cfg`), join(dir, `${config}.cfg`));
  writeFileSync(join(dir, "MailingTables.tla"), tablesModule());
}

/**
 * Checks one configuration with the pinned TLC; exits 1 when a rule differs from FINDINGS.
 *
 * @param {string} config `fold`, `race` or `import`
 * @returns {Promise<void>}
 */
async function checkConfig(config) {
  if (!Object.hasOwn(FINDINGS, config)) throw new Error(`unknown configuration ${config}`);
  const dir = mkdtempSync(join(tmpdir(), "formal-dms-mailing-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  writeModel(dir);
  await checkSpec({ dir, spec: SPEC, config, findings: FINDINGS[config] });
}

/**
 * The SHA-256 of each file of `COVERS`, as the code stands now.
 *
 * @returns {Record<string, string>} Each covered path and its digest
 */
function coveredDigests() {
  return Object.fromEntries(
    COVERS.map((file) => [file, createHash("sha256").update(readFileSync(join(REPO, file))).digest("hex")]),
  );
}

/**
 * @param {unknown} value A parsed JSON value
 * @returns {value is Record<string, unknown>} Whether it is a JSON object
 */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Prints the `ModelInSync` rule: every covered file still has the digest `covered.json` recorded when the model was
 * last read against the code.
 *
 * @returns {boolean} Whether it holds
 */
function checkModelInSync() {
  /** @type {unknown} */
  const recorded = JSON.parse(readFileSync(COVERED_RECORD, "utf8"));
  const current = coveredDigests();
  const stale = Object.keys(current).filter(
    (file) => !isRecord(recorded) || !Object.hasOwn(recorded, file) || recorded[file] !== current[file],
  );
  if (stale.length === 0) {
    console.log(`holds  ModelInSync (${Object.keys(current).length} covered files)`);
    return true;
  }
  console.log(
    `BROKEN ModelInSync: ${stale.join(", ")} changed since covered.json; update the model to the code, then run check.mjs --sync`,
  );
  return false;
}

/**
 * Checks that the model was synced with the covered code, then every configuration, each in its own process because
 * a changed rule exits it.
 *
 * @returns {number} The worst exit code
 */
function checkAll() {
  let worst = checkModelInSync() ? EXIT.ok : EXIT.changed;
  for (const config of Object.keys(FINDINGS)) {
    const run = spawnSync(process.execPath, [SCRIPT, config], { stdio: "inherit" });
    worst = Math.max(worst, run.status ?? EXIT.tool);
  }
  return worst;
}

/**
 * `check.mjs` checks every rule, `check.mjs <config>` one configuration, `check.mjs --model <dir>` writes the model
 * TLC reads without running it, and `check.mjs --sync` records the covered files' digests in `covered.json`.
 *
 * @param {string[]} args The command line
 * @returns {Promise<number>} The exit code
 */
async function main(args) {
  const [first, second] = args;
  if (first === undefined) return checkAll();
  if (first === "--sync") {
    writeFileSync(COVERED_RECORD, `${JSON.stringify(coveredDigests(), null, 2)}\n`);
    return EXIT.ok;
  }
  if (first === "--model" && second) {
    writeModel(resolve(second));
    return EXIT.ok;
  }
  await checkConfig(first);
  return EXIT.ok;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`check: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = EXIT.tool;
}
