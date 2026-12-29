import { DAY_MS, MAX_WINDOW_DAYS } from "../constants";
import type { DateRange } from "./metrics";

const DEFAULT_WINDOW_DAYS = 30;

/**
 * Every window is read from the send log in full, so none may exceed the cap.
 * Bounds given the wrong way round are swapped: a reversed window is a typo,
 * not a request for a comparison in the future.
 */
export function boundedWindow(first: Date, second: Date): DateRange {
  const [requested, to] =
    first.getTime() <= second.getTime() ? [first, second] : [second, first];
  const earliest = to.getTime() - MAX_WINDOW_DAYS * DAY_MS;
  const from = requested.getTime() < earliest ? new Date(earliest) : requested;
  return { from, to };
}

/**
 * The window a route or procedure asks for: 30 days to now by default,
 * reversed bounds swapped, at most 400 days.
 */
export function requestedWindow(
  from: Date | undefined,
  to: Date | undefined,
  defaultDays = DEFAULT_WINDOW_DAYS,
): DateRange {
  const end = to ?? new Date();
  const start = from ?? new Date(end.getTime() - defaultDays * DAY_MS);
  return boundedWindow(start, end);
}

/** The window of the same length just before `range`. */
export function previousWindow(range: DateRange): DateRange {
  const span = range.to.getTime() - range.from.getTime();
  return {
    from: new Date(range.from.getTime() - span),
    to: new Date(range.from.getTime()),
  };
}
