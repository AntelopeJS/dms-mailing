import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import {
  type ActionType,
  type ExecutionCtx,
  internal,
  type JsonObject,
  type JsonValue,
  type LogLevel,
  type ProcedureOrigin,
  type TriggerType,
} from "@antelopejs/interface-dms-automation";
import { DAY_MS } from "../../constants";
import { type MailingSend, SendModel } from "../../db";
import { declaration, mailing } from "./declarations";
import { insertSend } from "./rows";

export interface LoggedEntry {
  level: LogLevel;
  message: string;
  value?: JsonValue;
}

/** A step context that keeps what the action logs. */
export interface RecordingCtx extends ExecutionCtx {
  logged: LoggedEntry[];
}

export function stepCtx(
  procedureId = "procedure-1",
  dryRun = false,
): RecordingCtx {
  const logged: LoggedEntry[] = [];
  return {
    procedureId,
    runId: `run-${randomUUID()}`,
    nodeId: "node-1",
    dryRun,
    logged,
    log(level, message, value) {
      logged.push({ level, message, value });
    },
  };
}

/**
 * Runs `run` as the step `ctx` describes, as the automation module runs an
 * action: what it calls reads the step's run, caused by the runs of `chain`,
 * through `GetProcedureOrigin`.
 */
export function asStep<T>(
  ctx: ExecutionCtx,
  run: () => Promise<T>,
  chain: readonly string[] = [],
): Promise<T> {
  return internal.RunAsProcedureOrigin(
    {
      procedureId: ctx.procedureId,
      procedureName: ctx.procedureName ?? ctx.procedureId,
      runId: ctx.runId,
      chain,
    },
    run,
  );
}

/** The origin of a run of `procedureId`, named as the procedure by default. */
export function procedureRun(
  procedureId: string,
  runId: string,
  chain: readonly string[] = [],
  procedureName = procedureId,
): ProcedureOrigin {
  return { procedureId, procedureName, runId, chain };
}

/** How many runs of one procedure dms-automation lets a chain of runs hold. */
const MAX_RUNS_PER_LOOP = 3;

/**
 * The run of `procedureId` that dms-automation starts for an event a trigger
 * emits with `origin`, or `undefined` when it stops the loop: its
 * `causeOfRun` refuses a run whose procedure already ran
 * {@link MAX_RUNS_PER_LOOP} times in `[...origin.chain, origin.procedureId]`.
 */
export function startedRun(
  procedureId: string,
  origin: ProcedureOrigin | undefined,
): ProcedureOrigin | undefined {
  const causes = origin ? [...origin.chain, origin.procedureId] : [];
  const runs = causes.filter((id) => id === procedureId).length;
  if (runs >= MAX_RUNS_PER_LOOP) return undefined;
  return {
    procedureId,
    procedureName: procedureId,
    runId: `run-${randomUUID()}`,
    chain: causes,
  };
}

/** What an armed trigger received, and how to disarm it. */
export interface Capture<TPayload> {
  received: TPayload[];
  /** The origin each payload came with, in the order of `received`. */
  origins: (ProcedureOrigin | undefined)[];
  stop: () => Promise<void>;
}

/** Arms `trigger` with `config` and keeps every payload it emits. */
export async function capture<TConfig, TPayload extends JsonValue>(
  trigger: TriggerType<TConfig, TPayload>,
  config: TConfig,
): Promise<Capture<TPayload>> {
  const received: TPayload[] = [];
  const origins: (ProcedureOrigin | undefined)[] = [];
  const handle = await trigger.activate(config, (payload, origin) => {
    received.push(payload);
    origins.push(origin);
  });
  return { received, origins, stop: () => trigger.deactivate(handle) };
}

/** A workspace row of its own, for tests that check isolation. */
export async function newTenant(): Promise<string> {
  const tenantId = randomUUID();
  await GetModel(TenantModel).insert({ _id: tenantId, name: tenantId });
  return tenantId;
}

/** A template declared live as version 1 in a workspace, as a project ships it. */
export async function declareIn(
  slug: string,
  tenantId = DEFAULT_TENANT_ID,
  name: Record<string, string> = { en: `Declared ${slug}` },
) {
  const { DeclareTemplate } = await mailing();
  return DeclareTemplate(declaration(slug, { tenantId, name }));
}

/** What a promise rejected with; absent when it resolved. */
export async function failureOf(
  run: Promise<unknown>,
): Promise<Error | undefined> {
  return run.then(
    () => undefined,
    (error: unknown) =>
      error instanceof Error ? error : new Error(String(error)),
  );
}

/** A send row of a workspace's log; `fields` set what a test is about. */
export async function seedSend(
  tenantId: string,
  fields: Partial<MailingSend> & { createdAt?: Date } = {},
): Promise<string> {
  const { createdAt, ...rest } = fields;
  const sends = GetModel(SendModel, tenantId);
  const id = await insertSend(sends, {
    templateId: "template",
    templateSlug: "seeded",
    locale: "en",
    requestedLocale: "en",
    templateVersion: 1,
    recipientEmail: "seeded@example.test",
    status: "delivered",
    stage: "delivered",
    latencyMs: 10,
    json_variables: "{}",
    opens: 0,
    clicks: 0,
    isTest: false,
    ...rest,
  });
  if (createdAt) await sends.table.get(id).update({ createdAt }).run();
  return id;
}

/** The timestamp `days` days before now. */
export const daysAgo = (days: number): Date =>
  new Date(Date.now() - days * DAY_MS);

/** The test-run simulation of `action`, failing when it declares none. */
export function dryRunOf<TInput, TOutput extends JsonObject | void>(
  action: ActionType<TInput, TOutput>,
): (input: TInput, ctx: ExecutionCtx) => Promise<TOutput> {
  return (input, ctx) => {
    if (!action.dryRun) throw new Error(`${action.id} declares no dryRun`);
    return action.dryRun(input, ctx);
  };
}
