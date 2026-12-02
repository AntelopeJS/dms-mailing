import { join } from "node:path";
import {
  compileDesign,
  type DesignSource,
  dmsDefaultDesign,
  readDesign,
} from "@antelopejs/dms-design";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { EMAIL_PALETTE_VARIABLES, type EmailPalette } from "../engine";

const DESIGN_DIRECTORY = "design";
const COLOR =
  /^(?:#[0-9a-f]{6}|rgba\(\d{1,3}, \d{1,3}, \d{1,3}, (?:0|1|0?\.\d+)\))$/u;

/** The palette of the design system compiled from the DMS default and `project`, read from its light values. */
export function emailPaletteOf(project?: DesignSource): EmailPalette {
  const dms = dmsDefaultDesign();
  const sources = project ? [...dms.sources, project] : dms.sources;
  const light = new Map(
    Object.entries(compileDesign(sources, dms).resolved.light),
  );
  const value = (field: keyof EmailPalette): string => {
    const variable = EMAIL_PALETTE_VARIABLES[field];
    const resolved = light.get(variable);
    if (resolved === undefined) {
      throw new Error(`the design system resolves no ${variable}`);
    }
    if (!COLOR.test(resolved)) {
      throw new Error(
        `the design system resolves ${variable} to a value that is not a color`,
      );
    }
    return resolved;
  };
  return {
    page: value("page"),
    card: value("card"),
    heading: value("heading"),
    text: value("text"),
    surface: value("surface"),
    border: value("border"),
    action: value("action"),
    actionInk: value("actionInk"),
    footer: value("footer"),
  };
}

async function projectPalette(): Promise<EmailPalette> {
  try {
    const { projectPath } = await GetRuntimeInfo();
    return emailPaletteOf(readDesign(join(projectPath, DESIGN_DIRECTORY)));
  } catch (error) {
    Logging.Warn(
      `[dms-mailing] the project's design system is unreadable, e-mails drawn without the DMS front end use the DMS default colors: ${String(error)}`,
    );
    return emailPaletteOf();
  }
}

let palette: Promise<EmailPalette> | undefined;

/** The palette of the project's `design/`, compiled on the first e-mail the module draws without the DMS front end. */
export function projectEmailPalette(): Promise<EmailPalette> {
  palette ??= projectPalette();
  return palette;
}
