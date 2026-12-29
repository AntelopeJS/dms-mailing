import type {
  JsonObject,
  TemplateVariables,
  TemplateVariableValue,
} from "@antelopejs/interface-dms-mailing";
import type { MailingSend } from "../db";
import { isObject, isText } from "../validation/guards";
import { parseJsonObject } from "../validation/json";
import {
  parseStored,
  storedDatePathsSchema,
} from "../validation/stored.schema";

/** The keys that lead to a value, a list's elements by index. */
type KeyPath = string[];

function datePathsIn(
  value: TemplateVariableValue,
  path: KeyPath = [],
): KeyPath[] {
  if (value instanceof Date) return [path];
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    datePathsIn(item, [...path, key]),
  );
}

/** What a send row keeps of its variables: JSON, which writes a `Date` as text, and where those were. */
export function storedVariablesOf(
  variables: TemplateVariables = {},
): Pick<MailingSend, "json_variables" | "json_date_paths"> {
  const paths = datePathsIn(variables);
  return {
    json_variables: JSON.stringify(variables),
    json_date_paths: paths.length ? JSON.stringify(paths) : undefined,
  };
}

const keyOf = (path: KeyPath): string => JSON.stringify(path);

/** The variables a send was given, each `Date` as one again. */
export function sentVariablesOf(
  send: Pick<MailingSend, "json_variables" | "json_date_paths">,
): TemplateVariables {
  const variables: JsonObject = parseJsonObject(send.json_variables || "{}");
  if (!send.json_date_paths) return variables;
  const dates = new Set(
    parseStored(send.json_date_paths, storedDatePathsSchema, "date paths").map(
      keyOf,
    ),
  );
  const restored = (
    value: TemplateVariableValue,
    path: KeyPath,
  ): TemplateVariableValue => {
    if (isText(value)) return dates.has(keyOf(path)) ? new Date(value) : value;
    if (Array.isArray(value))
      return value.map((item, index) =>
        restored(item, [...path, String(index)]),
      );
    return isObject(value) ? restoredIn(value, path) : value;
  };
  const restoredIn = (
    record: TemplateVariables,
    path: KeyPath,
  ): TemplateVariables =>
    Object.fromEntries(
      Object.entries(record).map(([key, item]) => [
        key,
        restored(item, [...path, key]),
      ]),
    );
  return restoredIn(variables, []);
}
