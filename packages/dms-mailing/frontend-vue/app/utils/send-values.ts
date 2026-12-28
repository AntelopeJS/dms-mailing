import type { VariableDefinition, VariableType } from '../types/mailing'
import { cloneJson } from './clone'
import {
	childObject,
	isBoolean,
	isJsonObject,
	isNumber,
	isString,
	jsonText,
	ownValue,
} from './guards'
import type { JsonObject, JsonValue } from './guards'
import { isPresent, listRoot, normalizePath, readPath } from './paths'

/**
 * How a value of a real send is entered: typed (as text or as a number),
 * ticked, or a list or an object taken as is from the test data (neither has a
 * one-line form).
 */
type SendValueKind = 'text' | 'number' | 'boolean' | 'list' | 'object'

/** One variable the real-send dialog asks a value for. */
export interface SendField {
	path: string
	required: boolean
	kind: SendValueKind
}

/** The dialog's values, by variable path. */
export type SendValues = Record<string, JsonValue | undefined>

const PATH_SEPARATOR = '.'
/** Writing this key replaces the object's prototype instead of adding a value. */
const PROTOTYPE_KEY = '__proto__'

const KIND_BY_TYPE: Partial<Record<VariableType, SendValueKind>> = {
	boolean: 'boolean',
	array: 'list',
}

/** The types typed as a number when the test data has no value to follow. */
const NUMERIC_TYPES = new Set<VariableType>(['number', 'money'])

function kindOfValue(value: JsonValue | undefined): SendValueKind {
	if (isBoolean(value)) return 'boolean'
	if (isNumber(value)) return 'number'
	if (Array.isArray(value)) return 'list'
	return isJsonObject(value) ? 'object' : 'text'
}

function declaredKind(
	type: VariableType,
	value: JsonValue | undefined,
): SendValueKind {
	const isTypedNumber = !isPresent(value) && NUMERIC_TYPES.has(type)
	return KIND_BY_TYPE[type] ?? (isTypedNumber ? 'number' : kindOfValue(value))
}

/** Whether `path` holds `other` (`order` holds `order.number`). */
function isAncestor(path: string, other: string): boolean {
	return other.startsWith(`${path}${PATH_SEPARATOR}`)
}

/**
 * The variables a real send needs values for: the declared ones first, then
 * the ones the content uses without declaring them, never required. An
 * undeclared path whose children are asked for (`{{order}}` next to
 * `{{order.number}}`) gets no field of its own: its children build it. A path
 * into a list of the test data (`order.lines.length`) stands for that list,
 * which is sent whole.
 */
export function sendFields(
	declared: VariableDefinition[],
	detected: string[],
	testData: JsonObject,
): SendField[] {
	const rootOf = (path: string): string =>
		listRoot(normalizePath(path), (candidate) =>
			Array.isArray(readPath(testData, candidate)),
		)
	const fields = new Map<string, SendField>()
	for (const { path: declaredPath, type, required } of declared) {
		const path = rootOf(declaredPath)
		const isInList = path !== normalizePath(declaredPath)
		fields.set(path, {
			path,
			required: required || !!fields.get(path)?.required,
			kind: isInList ? 'list' : declaredKind(type, readPath(testData, path)),
		})
	}
	const paths = [...new Set(detected.map(rootOf))].filter(
		(path) => path && !fields.has(path),
	)
	const every = [...fields.keys(), ...paths]
	const undeclared = paths
		.filter((path) => !every.some((other) => isAncestor(path, other)))
		.map((path) => ({
			path,
			required: false,
			kind: kindOfValue(readPath(testData, path)),
		}))
	return [...fields.values(), ...undeclared]
}

type ValueReader<T> = (value: JsonValue | undefined) => T

const INITIAL_VALUES: Record<
	SendValueKind,
	ValueReader<JsonValue | undefined>
> = {
	text: (value) => (isPresent(value) ? jsonText(value) : ''),
	number: (value) => (isPresent(value) ? jsonText(value) : ''),
	boolean: (value) => Boolean(value),
	list: (value) => (isPresent(value) ? value : undefined),
	object: (value) => (isPresent(value) ? value : undefined),
}

/** The values the dialog opens with: the template's test data. */
export function initialSendValues(
	fields: SendField[],
	testData: JsonObject,
): SendValues {
	return Object.fromEntries(
		fields.map((field) => [
			field.path,
			INITIAL_VALUES[field.kind](readPath(testData, field.path)),
		]),
	)
}

const HAS_VALUE: Record<SendValueKind, ValueReader<boolean>> = {
	text: (value) => isString(value) && value.trim() !== '',
	number: (value) => isString(value) && value.trim() !== '',
	boolean: () => true,
	list: isPresent,
	object: isPresent,
}

/** The required variables still without a value: the send waits for them. */
export function missingRequiredPaths(
	fields: SendField[],
	values: SendValues,
): string[] {
	return fields
		.filter((field) => field.required)
		.filter((field) => !HAS_VALUE[field.kind](ownValue(values, field.path)))
		.map((field) => field.path)
}

function setPath(target: JsonObject, path: string, value: JsonValue): void {
	const segments = path.split(PATH_SEPARATOR)
	if (segments.includes(PROTOTYPE_KEY)) return
	const last = segments.at(-1) ?? path
	const parent = segments.slice(0, -1).reduce(childObject, target)
	parent[last] = value
}

/**
 * A value as the send carries it. A number typed the way it prints goes as a
 * number, so a condition reads the `0` of a real send as the preview did.
 */
function sentValue(field: SendField, value: JsonValue): JsonValue {
	if (field.kind !== 'number') return cloneJson(value)
	const number = Number(value)
	return Number.isFinite(number) && String(number) === value ? number : value
}

function depth(field: SendField): number {
	return field.path.split(PATH_SEPARATOR).length
}

/**
 * The `data` a real send carries: every value given, nested by its path. The
 * shallow paths go first, copied, so a value typed for `order.number` always
 * wins over the `order` object taken from the test data.
 */
export function buildSendData(
	fields: SendField[],
	values: SendValues,
): JsonObject {
	const data: JsonObject = {}
	fields
		.filter((field) => HAS_VALUE[field.kind](ownValue(values, field.path)))
		.sort((left, right) => depth(left) - depth(right))
		.forEach((field) => {
			const value = ownValue(values, field.path)
			if (value !== undefined)
				setPath(data, field.path, sentValue(field, value))
		})
	return data
}
