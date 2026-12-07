import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

type Messages = { [key: string]: string | Messages };

const LOCALES = join(__dirname, "../../../frontend-vue/i18n/locales");
const messages: z.ZodType<Messages> = z.lazy(() =>
  z.record(z.string(), z.union([z.string(), messages])),
);

/** The messages of one shipped locale, by their dotted key. */
export type LocaleCatalog = Map<string, string>;

function flatten(tree: Messages, prefix: string): [string, string][] {
  return Object.entries(tree).flatMap(([key, node]) => {
    const text = z.string().safeParse(node);
    return text.success
      ? [[`${prefix}${key}`, text.data]]
      : flatten(messages.parse(node), `${prefix}${key}.`);
  });
}

/** Every message of `mailing-<language>.json`, as the frontend resolves it. */
export function readCatalog(language: string): LocaleCatalog {
  const text = readFileSync(join(LOCALES, `mailing-${language}.json`), "utf8");
  return new Map(flatten(messages.parse(JSON.parse(text)), ""));
}
