import { forEachTenant } from "../services/each-tenant";
import { refreshTemplateAttention } from "../services/template-attention";
import type { CronJob } from "./jobs";

/**
 * Hourly: a draft turns stale and a live template's last send leaves the
 * stats window as time passes, with no write to say so.
 */
const ATTENTION_SCHEDULE = "5 * * * *";

const runAttentionRefresh = (): Promise<void> =>
  forEachTenant(
    "Refreshing the templates needing attention",
    refreshTemplateAttention,
  );

export const ATTENTION_JOB: CronJob = {
  name: "mailing-attention",
  schedule: ATTENTION_SCHEDULE,
  run: runAttentionRefresh,
};
