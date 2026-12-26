import { defineLocaleChecks } from "@antelopejs/tooling-configs/locales";
import { readdirSync, readFileSync } from "node:fs";

const SOURCE = new URL("src/", import.meta.url);
const LOCALES = new URL("frontend-vue/i18n/locales/", import.meta.url);

/** `$key` as written; one ending on a dot is completed at run time. */
const BACKEND_KEY = /\$(dms_mailing\.[\w.]+)/g;
/** A whole quoted key, the value of a `…KEY` or `…PREFIX` constant aside. */
const EDITOR_KEY = /(?<!(?:KEY|PREFIX) = )['`](dms_mailing\.[a-z_.]+)['`]/g;

/**
 * Each `$key` of `src`, tests included, has a message of its own. The shared
 * check skips tests and lets a constant name the start of a key.
 */
function* backendFailures(
  catalogs: ReadonlyMap<string, ReadonlyMap<string, string>>,
) {
  const files = readdirSync(SOURCE, { recursive: true, encoding: "utf8" });
  const keys = files
    .filter((file) => file.endsWith(".ts"))
    .flatMap((file) => [
      ...readFileSync(
        new URL(file.replaceAll("\\", "/"), SOURCE),
        "utf8",
      ).matchAll(BACKEND_KEY),
    ])
    .map(([, key = ""]) => key)
    .filter((key) => !key.endsWith("."));
  for (const [locale, messages] of catalogs)
    for (const key of new Set(keys))
      if (!messages.has(key))
        yield `${locale}: src names "${key}", which has no message`;
}

/** vue-i18n reads a dot in a key as a level, so it never finds such a name. */
function* dottedNames() {
  for (const file of readdirSync(LOCALES))
    for (const [, name] of readFileSync(
      new URL(file, LOCALES),
      "utf8",
    ).matchAll(/"([^"\\]*\.[^"\\]*)"\s*:/g))
      yield `${file}: "${name}" has a dot in its name`;
}

export default defineLocaleChecks({
  namespaces: [
    "overview",
    "templates",
    "editor",
    "sends",
    "settings",
    "metrics",
    "funnel",
    "errors",
    "blocks",
    "automation",
  ].map((name) => `dms_mailing.${name}`),
  keys: [
    { directory: "components/editor", atLeast: 1 },
    { directory: "components", atLeast: 1 },
    { directory: "composables", atLeast: 0 },
  ].map(({ directory, atLeast }) => ({
    in: `frontend-vue/app/${directory}`,
    pattern: EDITOR_KEY,
    keys: (key: string) => [key],
    atLeast,
  })),
  pluralForms: { "fr-FR": 3 },
  forbidden: [
    { locale: "fr-FR", pattern: /\btemplates?\b/i, use: "« modèle »" },
  ],
  *check(catalogs) {
    yield* backendFailures(catalogs);
    yield* dottedNames();
  },
});
