import type { JsonSchema } from "@antelopejs/interface-dms-automation";

/**
 * The automation builder runs node names, descriptions and field titles
 * through `processI18n`: a `$`-prefixed text is a key of the module's locales.
 */
export const AUTOMATION_TEXTS = "$dms_mailing.automation.";

/** The kinds of node the module declares, as the locale tree groups them. */
export type NodeKind = "triggers" | "actions" | "data";

/** The `$` keys of one node's texts. */
export interface NodeTexts {
  name: string;
  description: string;
  /** The hint of a setting or an input. */
  hint: (field: string) => string;
  /** The hint of an output. */
  output: (field: string) => string;
}

/** The segment of a node id in the locale tree: `mailing.send-template` is `sendTemplate`. */
const segmentOf = (id: string): string =>
  id
    .replace(/^mailing\./, "")
    .replace(/-(\w)/g, (_match, letter: string) => letter.toUpperCase());

/** The `$` keys of the texts of the node `id`, of the given kind. */
export function nodeTexts(kind: NodeKind, id: string): NodeTexts {
  const base = `${AUTOMATION_TEXTS}${kind}.${segmentOf(id)}`;
  return {
    name: `${base}.name`,
    description: `${base}.description`,
    hint: (field) => `${base}.fields.${field}`,
    output: (field) => `${base}.outputs.${field}`,
  };
}

/** The `$` key of a hint shared by every node that declares the field. */
export const sharedHint = (field: string): string =>
  `${AUTOMATION_TEXTS}hints.${field}`;

/**
 * The properties of a schema, each titled by the `$` key of its shared field
 * label, and given a default description from `describe` unless the property
 * already carries one or is listed in `undescribed`.
 */
export function titledProperties(
  properties: Record<string, JsonSchema>,
  describe?: (field: string) => string,
  undescribed: readonly string[] = [],
): Record<string, JsonSchema> {
  const skipped = new Set(undescribed);
  return Object.fromEntries(
    Object.entries(properties).map(([name, schema]) => {
      const property: JsonSchema = {
        title: `${AUTOMATION_TEXTS}fields.${name}`,
        ...schema,
      };
      if (describe && !skipped.has(name) && !schema.description) {
        property.description = describe(name);
      }
      return [name, property];
    }),
  );
}
