import type { SendSummary, SendTally, SendTraits, TallyKey } from "../../db";
import { isResolvedStage } from "../../types";
import {
  aggregate,
  dailySeries,
  dailyValues,
  type DateRange,
  isDeliveryUntracked,
  leftForProvider,
  type ProviderTracking,
  type SeriesPoint,
  type Totals,
  type TotalsExtractor,
} from "../../services/metrics";
import type { SendWindow } from "../../services/send-stats";
import { DAY_MS } from "../../services/window";

/** The tallies of sends read in memory, the way the database counts them. */
export function tallySends(
  sends: SendSummary[],
  keyOf: (send: SendSummary) => TallyKey = () => "",
): SendTally[] {
  const tallies = new Map<string, SendTally>();
  for (const send of sends) {
    const at = new Date(send.createdAt).getTime();
    const traits: SendTraits = {
      key: keyOf(send),
      status: send.status,
      hasOpens: send.opens > 0 || send.clicks > 0,
      hasClicks: send.clicks > 0,
      isTest: send.isTest === true,
      isResolved: isResolvedStage(send.stage),
    };
    const id = JSON.stringify(traits);
    const tally = tallies.get(id);
    if (tally) {
      tally.count += 1;
      tally.firstAtMs = Math.min(tally.firstAtMs, at);
      tally.lastAtMs = Math.max(tally.lastAtMs, at);
    } else
      tallies.set(id, { ...traits, count: 1, firstAtMs: at, lastAtMs: at });
  }
  return [...tallies.values()];
}

/** Sends tallied per day of `range`, as the database tallies a window. */
export const tallyByDay = (
  sends: SendSummary[],
  range: DateRange,
): SendTally[] =>
  tallySends(sends, (send) =>
    Math.floor((send.createdAt.getTime() - range.from.getTime()) / DAY_MS),
  );

/** Sends tallied per template, as the database tallies them. */
export const tallyByTemplate = (sends: SendSummary[]): SendTally[] =>
  tallySends(sends, (send) => send.templateSlug);

/** Sends tallied per source, as the database tallies a template's sends. */
export const tallyBySource = (sends: SendSummary[]): SendTally[] =>
  tallySends(sends, (send) => send.source ?? "");

/** A period as the send log's strip reads it from the database. */
export const windowOf = (sends: SendSummary[]): SendWindow => ({
  tallies: tallySends(sends),
  latencies: sends
    .filter((send) => !send.isTest && leftForProvider(send))
    .map(({ latencyMs }) => ({ latencyMs, count: 1 })),
});

export const totalsOf = (sends: SendSummary[]): Totals =>
  aggregate(tallySends(sends));

export const isUntracked = (
  sends: SendSummary[],
  tracking: ProviderTracking | null,
): boolean => isDeliveryUntracked(tallySends(sends), tracking);

export const seriesOf = (
  sends: SendSummary[],
  from: Date,
  to: Date,
): SeriesPoint[] => dailySeries(tallyByDay(sends, { from, to }), { from, to });

export const valuesOf = (
  sends: SendSummary[],
  range: DateRange,
  extract: TotalsExtractor,
): number[] => dailyValues(tallyByDay(sends, range), range, extract);
