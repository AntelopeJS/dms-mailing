import type {
  MoneyValue,
  TemplateVariableValue,
  VariableDefinition,
} from "@antelopejs/interface-dms-mailing";
import { isText } from "../validation/guards";
import { isPresent, isRecord } from "./paths";

/** How a send writes its typed values: its locale, and the paths typed `date`. */
export interface ValueFormat {
  locale: string;
  datePaths: Set<string>;
}

const FALLBACK_LOCALE = "en";
const DATE_STYLE: Intl.DateTimeFormatOptions = { dateStyle: "long" };
const UTC_DATE_STYLE: Intl.DateTimeFormatOptions = {
  ...DATE_STYLE,
  timeZone: "UTC",
};
/** A calendar day: written as that day, whatever the server's time zone. */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DAY_LENGTH = 10;
/** A moment: written as its day in the server's time zone. */
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const DECIMAL_BASE = 10;
const DATE_TYPE = "date";

/** `locale` when the runtime can format for it, English otherwise. */
export function formattingLocale(locale: string): string {
  try {
    const [supported] = Intl.NumberFormat.supportedLocalesOf(
      locale.replaceAll("_", "-"),
    );
    return supported ?? FALLBACK_LOCALE;
  } catch {
    return FALLBACK_LOCALE;
  }
}

/** The paths a template declares `date`: their ISO strings are written as dates. */
export function valueFormatOf(
  locale: string,
  variables: VariableDefinition[] = [],
): ValueFormat {
  return {
    locale: formattingLocale(locale),
    datePaths: new Set(
      variables
        .filter((variable) => variable.type === DATE_TYPE)
        .map((variable) => variable.path),
    ),
  };
}

function isMoneyValue(
  value: TemplateVariableValue | undefined,
): value is MoneyValue {
  if (!isRecord(value)) return false;
  return (
    typeof value.value === "number" &&
    Number.isFinite(value.value) &&
    typeof value.currency === "string"
  );
}

function formatMoney(money: MoneyValue, locale: string): string {
  try {
    const currency = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: money.currency,
    });
    const digits = currency.resolvedOptions().maximumFractionDigits ?? 0;
    return currency.format(money.value / DECIMAL_BASE ** digits);
  } catch {
    return new Intl.NumberFormat(locale).format(money.value);
  }
}

function formatDate(
  date: Date,
  options: Intl.DateTimeFormatOptions,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, options).format(date);
}

function isoDateOptions(value: string): Intl.DateTimeFormatOptions | null {
  if (ISO_DAY.test(value)) return UTC_DATE_STYLE;
  if (ISO_DATE_TIME.test(value)) return DATE_STYLE;
  return null;
}

/** Whether the calendar has the day an ISO string names, unlike February 30. */
function isRealDay(value: string): boolean {
  const day = value.slice(0, ISO_DAY_LENGTH);
  const date = new Date(day);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

/** An ISO string at a `date` path as the date it names; `null` otherwise. */
function formatIsoDate(value: string, locale: string): string | null {
  const options = isoDateOptions(value);
  if (!options || !isRealDay(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : formatDate(date, options, locale);
}

/** What `String()` writes for a record, which has no text of its own. */
const RECORD_TEXT = "[object Object]";

/**
 * `String(value)` spelled out for each kind a variable can be: a list joins
 * its items with commas, a missing item writing nothing, and a record writes
 * {@link RECORD_TEXT}.
 */
export function plainText(value: TemplateVariableValue | undefined): string {
  if (Array.isArray(value))
    return value
      .map((item) => (isPresent(item) ? plainText(item) : ""))
      .join(",");
  if (value instanceof Date) return value.toString();
  if (isRecord(value)) return RECORD_TEXT;
  return String(value);
}

/**
 * A value as a recipient reads it. A money value and a `Date` format
 * themselves in the send's locale wherever they appear, a list's items
 * included; an ISO string is
 * written as a date only at a path the template declares `date`; anything
 * else, a string already formatted by the caller among them, as given.
 */
export function formatValue(
  value: TemplateVariableValue | undefined,
  path = "",
  format?: ValueFormat,
): string {
  const locale = format?.locale ?? FALLBACK_LOCALE;
  if (Array.isArray(value))
    return value
      .map((item) => (isPresent(item) ? formatValue(item, "", format) : ""))
      .join(",");
  if (isMoneyValue(value)) return formatMoney(value, locale);
  if (value instanceof Date)
    return Number.isNaN(value.getTime())
      ? value.toString()
      : formatDate(value, DATE_STYLE, locale);
  if (isText(value) && format?.datePaths.has(path))
    return formatIsoDate(value, locale) ?? value;
  return plainText(value);
}
