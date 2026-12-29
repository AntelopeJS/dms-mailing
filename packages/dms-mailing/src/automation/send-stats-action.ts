import type { ActionType } from "@antelopejs/interface-dms-automation";
import { z } from "zod";
import type { DateRange } from "../services/metrics";
import { type SendStats, sendStatsFor } from "../services/send-stats";
import { previousWindow, requestedWindow } from "../services/window";
import {
  BOOLEAN,
  COUNT,
  NUMBER,
  optionalDate,
  parseActionInput,
  STRING,
  TENANT_INPUT,
} from "./action-input";
import { nodeTexts, titledProperties } from "./texts";

export type SendStatsInput = {
  tenantId?: string;
  from?: string;
  to?: string;
  compare?: boolean;
};

type PreviousStats = {
  sends: number;
  deliverability?: number;
  problems: number;
  latencyMedian?: number;
};

export type SendStatsOutput = {
  from: string;
  to: string;
  sends: number;
  tests: number;
  delivered: number;
  deliverability?: number;
  isDeliveryUntracked: boolean;
  problems: number;
  bounced: number;
  failed: number;
  spam: number;
  queued: number;
  oldestQueuedAt?: string;
  latencyMedian: number;
  sendsDelta?: number;
  previous?: PreviousStats;
};

const SEND_STATS_ACTION_ID = "mailing.send-stats";
const texts = nodeTexts("actions", SEND_STATS_ACTION_ID);

const sendStatsInputSchema = z.object({
  from: optionalDate,
  to: optionalDate,
  compare: z.boolean().default(false),
});

const orAbsent = <T>(value: T | null): T | undefined => value ?? undefined;

function statsOutput(range: DateRange, stats: SendStats): SendStatsOutput {
  const { compared } = stats;
  return {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    sends: stats.sends,
    tests: stats.tests,
    delivered: stats.delivered,
    deliverability: orAbsent(stats.deliverability),
    isDeliveryUntracked: stats.isDeliveryUntracked,
    problems: stats.problems,
    bounced: stats.bounced,
    failed: stats.failed,
    spam: stats.spam,
    queued: stats.queued,
    oldestQueuedAt: orAbsent(stats.oldestQueuedAt),
    latencyMedian: stats.latencyMedian ?? 0,
    sendsDelta: orAbsent(stats.sendsDelta),
    previous: compared
      ? {
          sends: compared.sends,
          deliverability: orAbsent(compared.deliverability),
          problems: compared.problems,
          latencyMedian: orAbsent(compared.latencyMedian),
        }
      : undefined,
  };
}

export const sendStatsAction: ActionType<SendStatsInput, SendStatsOutput> = {
  id: SEND_STATS_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-chart-bar",
  sideEffects: false,
  inputSchema: {
    type: "object",
    properties: titledProperties(
      {
        tenantId: TENANT_INPUT,
        from: { ...STRING, format: "date-time" },
        to: { ...STRING, format: "date-time" },
        compare: { ...BOOLEAN, default: false },
      },
      texts.hint,
    ),
  },
  outputSchema: {
    type: "object",
    properties: titledProperties(
      {
        from: STRING,
        to: STRING,
        sends: COUNT,
        tests: COUNT,
        delivered: COUNT,
        deliverability: { ...NUMBER, minimum: 0, maximum: 100 },
        isDeliveryUntracked: BOOLEAN,
        problems: COUNT,
        bounced: COUNT,
        failed: COUNT,
        spam: COUNT,
        queued: COUNT,
        oldestQueuedAt: STRING,
        latencyMedian: COUNT,
        sendsDelta: NUMBER,
        previous: {
          type: "object",
          properties: {
            sends: COUNT,
            deliverability: NUMBER,
            problems: COUNT,
            latencyMedian: COUNT,
          },
        },
      },
      texts.output,
      ["bounced", "failed", "spam", "queued"],
    ),
  },
  async execute(input) {
    const {
      parsed: { from, to, compare },
      tenantId,
    } = await parseActionInput(
      SEND_STATS_ACTION_ID,
      sendStatsInputSchema,
      input,
    );
    const range = requestedWindow(from, to);
    const stats = await sendStatsFor(
      tenantId,
      range,
      compare ? previousWindow(range) : null,
    );
    return statsOutput(range, stats);
  },
};
