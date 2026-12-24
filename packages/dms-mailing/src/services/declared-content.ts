import type { LocaleContent } from "@antelopejs/interface-dms-mailing";
import { collectContentVariablePaths } from "../engine/coverage";
import { normalizePath } from "../engine/paths";
import type { ParsedTemplateDeclaration } from "../validation/declarations.schema";
import { DeclarationError } from "./declaration-error";
import { localesWithoutSubject } from "./templates";

/**
 * A pictograph (✔ and ❤ included, with or without a variation selector), a
 * flag or a keycap. ©, ® and ™ are pictographs that text uses as symbols, so
 * they pass, unless a variation selector asks for their emoji form.
 */
const EMOJI = /(?![©®™](?!️))\p{Extended_Pictographic}|\p{Emoji_Presentation}|⃣/u;
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const LIST_SEPARATOR = ", ";
const PATH_SEPARATOR = ".";

interface Rule {
  code: string;
  /** What is wrong with the declaration, `undefined` when nothing is. */
  problem: (
    declaration: ParsedTemplateDeclaration,
    locales: readonly string[] | null,
  ) => string | undefined;
}

/**
 * The first emoji in a value's JSON text, whole (a flag or a keycap is one
 * emoji of several code points). The text of the keys joins it, but the keys
 * are the schema's own, plain ASCII.
 */
function emojiIn(value: ParsedTemplateDeclaration["name"] | LocaleContent) {
  for (const { segment } of GRAPHEMES.segment(JSON.stringify(value))) {
    if (EMOJI.test(segment)) return segment;
  }
  return undefined;
}

function emojiProblem({
  name,
  content,
}: ParsedTemplateDeclaration): string | undefined {
  const places = [["name", name] as const, ...Object.entries(content.locales)];
  for (const [place, value] of places) {
    const found = emojiIn(value);
    if (found) return `has an emoji in ${place}: ${found}`;
  }
  return undefined;
}

/** Whether `path` is declared, or sits under a declared path. */
function isCovered(path: string, declared: readonly string[]): boolean {
  return declared.some(
    (known) => path === known || path.startsWith(`${known}${PATH_SEPARATOR}`),
  );
}

const RULES: Rule[] = [
  {
    code: "nothing_to_publish",
    problem: ({ content }) =>
      Object.keys(content.locales).length ? undefined : "declares no locale",
  },
  {
    code: "empty_subject",
    problem: ({ content }) => {
      const blank = localesWithoutSubject(content);
      return blank.length
        ? `has no subject in: ${blank.join(LIST_SEPARATOR)}`
        : undefined;
    },
  },
  {
    code: "missing_locale",
    problem: ({ content }, locales) => {
      if (!locales) return "has no list of configured locales";
      const missing = locales.filter(
        (locale) => !Object.hasOwn(content.locales, locale),
      );
      return missing.length
        ? `misses the configured locales: ${missing.join(LIST_SEPARATOR)}`
        : undefined;
    },
  },
  { code: "emoji", problem: emojiProblem },
  {
    code: "undeclared_variable",
    problem: ({ content, variables }) => {
      const declared = variables.map((variable) =>
        normalizePath(variable.path),
      );
      const undeclared = collectContentVariablePaths(content).filter(
        (path) => !isCovered(path, declared),
      );
      return undeclared.length
        ? `uses variables it does not declare: ${undeclared.join(LIST_SEPARATOR)}`
        : undefined;
    },
  },
];

/**
 * Refuses a declared template that is empty, has a blank subject, misses one
 * of the configured `locales`, holds an emoji or uses a variable it does not
 * declare. The `DeclarationError` names the slug and the problem.
 */
export function assertDeclaredContent(
  declaration: ParsedTemplateDeclaration,
  locales: readonly string[] | null,
): void {
  for (const { code, problem } of RULES) {
    const found = problem(declaration, locales);
    if (found)
      throw new DeclarationError(
        code,
        `Template "${declaration.slug}" ${found}`,
      );
  }
}
