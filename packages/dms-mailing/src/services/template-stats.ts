import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type FallbackTally,
  type MailingTemplate,
  SendModel,
  type SendTally,
} from "../db";
import {
  aggregate,
  byFirstSend,
  countOf,
  leftForProvider,
  tallyGroups,
} from "./metrics";
import { PROBLEM_STATUSES } from "../types";

/**
 * What a template card and the details drawer say about recent sends, counted
 * like the Overview: a send to a suppressed address never left.
 */
export interface TemplateStats {
  id: string;
  slug: string;
  sends: number;
  /** `null` when no send was delivered: the rate cannot be stated. */
  openRate: number | null;
  problems: number;
  lastSentAt: string | null;
}

export interface SourceCount {
  source: string;
  count: number;
}

/** Recipients who asked for a locale the template did not carry. */
export interface FallbackCount {
  requested: string;
  used: string;
  count: number;
}

export interface TemplatePerformance extends TemplateStats {
  sources: SourceCount[];
  fallbacks: FallbackCount[];
}

const MAX_SOURCES = 5;

const isProblem = (send: SendTally): boolean =>
  PROBLEM_STATUSES.includes(send.status);

function lastSentAt(sends: SendTally[]): string | null {
  if (!sends.length) return null;
  return new Date(
    Math.max(...sends.map((send) => send.lastAtMs)),
  ).toISOString();
}

/** A template's figures, from its sends tallied by any group. */
export function statsOf(
  id: string,
  slug: string,
  logged: SendTally[],
): TemplateStats {
  const sends = logged.filter(leftForProvider);
  const { sends: count, openRate } = aggregate(sends);
  return {
    id,
    slug,
    sends: count,
    openRate,
    problems: countOf(sends, isProblem),
    lastSentAt: lastSentAt(sends),
  };
}

/**
 * Sends per code path that made them, busiest first, from tallies by source;
 * a tie keeps the source whose first send came first.
 */
export function sourcesOf(bySource: SendTally[]): SourceCount[] {
  return [...tallyGroups(bySource.filter(leftForProvider))]
    .map(([source, rows]) => ({ source: String(source), count: countOf(rows) }))
    .sort((left, right) => right.count - left.count)
    .slice(0, MAX_SOURCES);
}

/**
 * The locale fallbacks, the one whose first send came first, first; a tie on
 * the millisecond follows the requested then the used locale.
 */
export function fallbacksOf(fallbacks: FallbackTally[]): FallbackCount[] {
  return [...fallbacks]
    .sort(
      byFirstSend(
        (fallback) => fallback.firstAtMs,
        (fallback) => `${fallback.requested}>${fallback.used}`,
      ),
    )
    .map(({ requested, used, count }) => ({ requested, used, count }));
}

export function performanceOf(
  id: string,
  slug: string,
  bySource: SendTally[],
  fallbacks: FallbackTally[],
): TemplatePerformance {
  return {
    ...statsOf(id, slug, bySource),
    sources: sourcesOf(bySource),
    fallbacks: fallbacksOf(fallbacks),
  };
}

/** The period a template's figures cover; open-ended without `to`. */
export interface PerformanceWindow {
  from: Date;
  to?: Date;
}

/** A template's figures over its real sends of the window. */
export async function templatePerformanceIn(
  tenantId: string,
  template: Pick<MailingTemplate, "_id" | "slug">,
  window: PerformanceWindow,
): Promise<TemplatePerformance> {
  const sends = GetModel(SendModel, tenantId);
  const scope = { ...window, isTestLeftOut: true, templateSlug: template.slug };
  const [bySource, fallbacks] = await Promise.all([
    sends.tally(scope, { by: "source" }),
    sends.tallyFallbacks(scope),
  ]);
  return performanceOf(template._id, template.slug, bySource, fallbacks);
}
