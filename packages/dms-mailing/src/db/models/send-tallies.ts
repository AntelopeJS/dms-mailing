import type { SendStatus } from "@antelopejs/interface-dms-mailing";
import type { ValueProxy } from "@antelopejs/interface-database";
import { DAY_MS } from "../../constants";
import type { MailingSend } from "../tables";

/** What a tally splits the sends by, besides the traits every figure reads. */
export type TallyGroup =
  | { by: "none" }
  | { by: "template" }
  | { by: "source" }
  | { by: "domain" }
  | { by: "day"; from: Date };

/** The value a tally is grouped on: a slug, a domain, a source or a day. */
export type TallyKey = string | number;

/** The traits of a send the figures read, besides its group. */
export interface SendTraits {
  key: TallyKey;
  status: SendStatus;
  /** Opened or clicked at least once. */
  hasOpens: boolean;
  hasClicks: boolean;
  isTest: boolean;
  isResolved: boolean;
}

/** The sends alike in every trait, counted together. */
export interface SendTally extends SendTraits {
  count: number;
  /** When the earliest and the latest of them were made, in epoch ms. */
  firstAtMs: number;
  lastAtMs: number;
}

/** The sends with one latency, counted together. */
export interface LatencyTally extends Pick<MailingSend, "latencyMs"> {
  count: number;
}

/** The same, with the day of the window each of the sends was made on. */
export interface DatedLatencyTally extends LatencyTally {
  /** One per send, counted from the window's start in whole days. */
  days: number[];
}

/** Recipients who asked for a locale the template did not carry. */
export interface FallbackTally {
  requested: string;
  used: string;
  count: number;
  firstAtMs: number;
}

const MS_PER_SECOND = 1000;
const LAST_ELEMENT = -1;

/** When a send was made in whole epoch ms; `epoch()` carries float noise. */
export const epochMs = (row: ValueProxy<MailingSend>) =>
  row.key("createdAt").epoch().mul(MS_PER_SECOND).round();

/** The day a send was made on, counted from `from` in whole days. */
export const dayOf = (row: ValueProxy<MailingSend>, from: Date) =>
  epochMs(row).sub(from.getTime()).div(DAY_MS).floor();

export function groupKey(row: ValueProxy<MailingSend>, group: TallyGroup) {
  switch (group.by) {
    case "none":
      return "";
    case "template":
      return row.key("templateSlug");
    case "domain":
      return row.key("recipientEmail").split("@").index(LAST_ELEMENT);
    case "source":
      return row.key("source").default("");
    case "day":
      return dayOf(row, group.from);
  }
}
