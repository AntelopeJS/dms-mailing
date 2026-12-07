import type {
  ActionType,
  JsonSchema,
} from "@antelopejs/interface-dms-automation";
import {
  isProviderFailing,
  providerHealthOf,
} from "../services/provider-banner";
import { readCapabilities } from "../services/provider";
import { TENANT_INPUT } from "./action-input";
import { resolveTenant } from "./tenant";
import { nodeTexts, titledProperties } from "./texts";

export type ProviderHealthInput = { tenantId?: string };

export type ProviderHealthOutput = {
  providerName: string;
  reachable: boolean;
  failing: boolean;
  healthy: boolean;
  recentFailures: number;
  transportFailures: number;
  suppressedFailures: number;
  recentSends: number;
  since: string;
  openTracking: boolean;
  clickTracking: boolean;
  batch: boolean;
};

const PROVIDER_HEALTH_ACTION_ID = "mailing.provider-health";
const texts = nodeTexts("actions", PROVIDER_HEALTH_ACTION_ID);

const COUNT: JsonSchema = { type: "number", minimum: 0 };
const BOOLEAN: JsonSchema = { type: "boolean" };

export const providerHealthAction: ActionType<
  ProviderHealthInput,
  ProviderHealthOutput
> = {
  id: PROVIDER_HEALTH_ACTION_ID,
  name: texts.name,
  description: texts.description,
  icon: "i-ph-plugs",
  sideEffects: false,
  inputSchema: {
    type: "object",
    properties: titledProperties({ tenantId: TENANT_INPUT }),
  },
  outputSchema: {
    type: "object",
    properties: titledProperties({
      providerName: {
        type: "string",
        description: texts.output("providerName"),
      },
      reachable: {
        ...BOOLEAN,
        description: texts.output("reachable"),
      },
      failing: {
        ...BOOLEAN,
        description: texts.output("failing"),
      },
      healthy: {
        ...BOOLEAN,
        description: texts.output("healthy"),
      },
      recentFailures: {
        ...COUNT,
        description: texts.output("recentFailures"),
      },
      transportFailures: {
        ...COUNT,
        description: texts.output("transportFailures"),
      },
      suppressedFailures: {
        ...COUNT,
        description: texts.output("suppressedFailures"),
      },
      recentSends: { ...COUNT, description: texts.output("recentSends") },
      since: { type: "string", description: texts.output("since") },
      openTracking: BOOLEAN,
      clickTracking: BOOLEAN,
      batch: BOOLEAN,
    }),
  },
  async execute(input) {
    const tenantId = await resolveTenant(
      PROVIDER_HEALTH_ACTION_ID,
      input.tenantId,
    );
    const [health, capabilities] = await Promise.all([
      providerHealthOf(tenantId, new Date()),
      readCapabilities(),
    ]);
    const failing = isProviderFailing(health);
    const features = capabilities?.features;
    return {
      providerName: health.providerName,
      reachable: health.providerReachable,
      failing,
      healthy: health.providerReachable && !failing,
      recentFailures: health.recentFailures,
      transportFailures: health.transportFailures,
      suppressedFailures: health.suppressedFailures,
      recentSends: health.recentSends,
      since: health.since.toISOString(),
      openTracking: features?.openTracking ?? false,
      clickTracking: features?.clickTracking ?? false,
      batch: features?.batch ?? false,
    };
  },
};
