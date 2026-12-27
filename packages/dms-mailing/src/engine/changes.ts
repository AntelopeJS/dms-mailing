import type {
  Block,
  BlockType,
  LocaleContent,
  TemplateContent,
  VariableDefinition,
} from "@antelopejs/interface-dms-mailing";
import { isDeepStrictEqual } from "node:util";

export type TemplateChangeKind =
  | "locale_added"
  | "locale_removed"
  | "subject"
  | "preheader"
  | "block_added"
  | "block_removed"
  | "block_changed"
  | "blocks_reordered"
  | "variable_added"
  | "variable_removed"
  | "variable_changed";

/**
 * One difference between the published template and the draft: per locale
 * for the content, per path for the variable declarations (the contract
 * callers send against), which belong to no locale.
 */
export interface TemplateChange {
  /** Blank for a change of the variable declarations. */
  locale: string;
  kind: TemplateChangeKind;
  blockId?: string;
  blockType?: BlockType;
  /** The declared path a variable change is about. */
  variable?: string;
}

/** The locale a change of the variable declarations carries: none. */
const CONTRACT_LOCALE = "";

interface BlockSnapshot {
  id: string;
  type: BlockType;
  fields: object;
  /** The branch the block sits in: a condition's key and which one, blank at the top. */
  branch: string;
}

const NESTED_KEYS = new Set(["children", "elseChildren"]);

function ownFields(block: Block): object {
  return Object.fromEntries(
    Object.entries(block).filter(([key]) => !NESTED_KEYS.has(key)),
  );
}

/** The key of a block: its id, numbered from the second block holding it on. */
function keyOf(id: string, taken: Map<string, BlockSnapshot>): string {
  let key = id;
  for (let copy = 2; taken.has(key); copy++) key = JSON.stringify([id, copy]);
  return key;
}

/** Every block by its key, in reading order. */
function snapshotBlocks(
  blocks: Block[],
  branch = "",
  snapshots = new Map<string, BlockSnapshot>(),
): Map<string, BlockSnapshot> {
  for (const block of blocks) {
    const key = keyOf(block.id, snapshots);
    const { id, type } = block;
    snapshots.set(key, { id, type, fields: ownFields(block), branch });
    if (block.type !== "if") continue;
    snapshotBlocks(block.children, `then:${key}`, snapshots);
    snapshotBlocks(block.elseChildren ?? [], `else:${key}`, snapshots);
  }
  return snapshots;
}

function blockChanges(
  locale: string,
  before: Map<string, BlockSnapshot>,
  after: Map<string, BlockSnapshot>,
): TemplateChange[] {
  const removed = [...before]
    .filter(([key]) => !after.has(key))
    .map(([, snapshot]) => blockChange(locale, "block_removed", snapshot));
  const touched = [...after].flatMap(([key, snapshot]) => {
    const previous = before.get(key);
    if (!previous) return [blockChange(locale, "block_added", snapshot)];
    if (isDeepStrictEqual(previous.fields, snapshot.fields)) return [];
    return [blockChange(locale, "block_changed", snapshot)];
  });
  return [...touched, ...removed];
}

function blockChange(
  locale: string,
  kind: TemplateChangeKind,
  snapshot: BlockSnapshot,
): TemplateChange {
  return { locale, kind, blockId: snapshot.id, blockType: snapshot.type };
}

/** Whether a block both contents hold moved, in the order or to another branch. */
function isReordered(
  before: Map<string, BlockSnapshot>,
  after: Map<string, BlockSnapshot>,
): boolean {
  const placesIn = (
    blocks: Map<string, BlockSnapshot>,
    others: Map<string, BlockSnapshot>,
  ) =>
    [...blocks]
      .filter(([key]) => others.has(key))
      .map(([key, { branch }]) => [key, branch]);
  return !isDeepStrictEqual(placesIn(before, after), placesIn(after, before));
}

function localeChanges(
  locale: string,
  before: LocaleContent,
  after: LocaleContent,
): TemplateChange[] {
  const changes: TemplateChange[] = [];
  if (before.subject !== after.subject)
    changes.push({ locale, kind: "subject" });
  if (before.preheader !== after.preheader)
    changes.push({ locale, kind: "preheader" });
  const blocksBefore = snapshotBlocks(before.blocks);
  const blocksAfter = snapshotBlocks(after.blocks);
  changes.push(...blockChanges(locale, blocksBefore, blocksAfter));
  if (isReordered(blocksBefore, blocksAfter))
    changes.push({ locale, kind: "blocks_reordered" });
  return changes;
}

/**
 * What publishing `draft` would change for customers who receive `published`,
 * locale by locale. An empty list means the draft carries nothing new.
 */
export function diffContents(
  published: TemplateContent,
  draft: TemplateContent,
): TemplateChange[] {
  const locales = new Set([
    ...Object.keys(published.locales),
    ...Object.keys(draft.locales),
  ]);
  return [...locales].sort().flatMap((locale) => {
    const before = published.locales[locale];
    const after = draft.locales[locale];
    if (!before) return [{ locale, kind: "locale_added" as const }];
    if (!after) return [{ locale, kind: "locale_removed" as const }];
    return localeChanges(locale, before, after);
  });
}

function declarationsByPath(
  variables: VariableDefinition[],
): Map<string, VariableDefinition> {
  return new Map(variables.map((variable) => [variable.path, variable]));
}

function variableChange(
  kind: TemplateChangeKind,
  variable: string,
): TemplateChange {
  return { locale: CONTRACT_LOCALE, kind, variable };
}

/**
 * What publishing the draft's variable declarations would change in the
 * contract, path by path. Their order is not part of it.
 */
export function diffVariables(
  published: VariableDefinition[],
  draft: VariableDefinition[],
): TemplateChange[] {
  const before = declarationsByPath(published);
  const after = declarationsByPath(draft);
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort();
  return paths.flatMap((path) => {
    const previous = before.get(path);
    const next = after.get(path);
    if (previous === undefined) return [variableChange("variable_added", path)];
    if (next === undefined) return [variableChange("variable_removed", path)];
    return isDeepStrictEqual(previous, next)
      ? []
      : [variableChange("variable_changed", path)];
  });
}
