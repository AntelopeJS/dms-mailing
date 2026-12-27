import type {
  TemplateVariables,
  TemplateVariableValue,
  Condition,
  ConditionOperator,
} from "@antelopejs/interface-dms-mailing";
import { plainText } from "./formats";
import { getPath } from "./paths";

type Evaluator = (
  actual: TemplateVariableValue | undefined,
  expected: string,
) => boolean;

/** Whether a value is filled in: an empty list is not. */
const isFilled = (actual: TemplateVariableValue | undefined): boolean =>
  Array.isArray(actual) ? actual.length > 0 : Boolean(actual);

/** A value as a number; `NaN`, which no comparison passes, for a blank one. */
const numberOf = (actual: TemplateVariableValue | undefined): number =>
  plainText(actual ?? "").trim() ? Number(actual) : Number.NaN;

const EVALUATORS: Record<ConditionOperator, Evaluator> = {
  truthy: isFilled,
  falsy: (actual) => !isFilled(actual),
  eq: (actual, expected) => plainText(actual) === expected,
  ne: (actual, expected) => plainText(actual) !== expected,
  gt: (actual, expected) => numberOf(actual) > Number(expected),
  lt: (actual, expected) => numberOf(actual) < Number(expected),
};

/** Whether `data` passes the condition a block is shown under. */
export function evaluateCondition(
  condition: Condition,
  data: TemplateVariables,
): boolean {
  const evaluate = EVALUATORS[condition.operator];
  return evaluate(getPath(data, condition.path), condition.value);
}
