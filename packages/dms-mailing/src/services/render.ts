import { Logging } from "@antelopejs/interface-core/logging";
import {
  GenerateHtml,
  RegisterHtmlTemplate,
} from "@antelopejs/interface-dms/html-render";
import { getConfig } from "../config";
import { EMAIL_TEMPLATE_NAME } from "../constants";
import { renderFallbackHtml } from "../engine";
import type { ResolvedEmail } from "../types";
import { projectEmailPalette } from "./email-palette";

/** Props the `EmailMailingTemplate` Vue component receives from the DMS renderer. */
interface MailingEmailProps {
  locale: string;
  email: ResolvedEmail;
}

const MailingEmailTemplate =
  RegisterHtmlTemplate<MailingEmailProps>(EMAIL_TEMPLATE_NAME);

/** What the renders last showed of the DMS renderer. */
interface RendererState {
  isDown: boolean;
  /** How many renders used the fallback HTML since it went down, previews included. */
  fallbacks: number;
}

/** Replaced each time the renderer goes down or answers again. */
let renderer: RendererState = { isDown: false, fallbacks: 0 };

/**
 * Logs the first failure of an outage only. A render that started before the
 * last change says nothing about the renderer since.
 */
function noteFailure(startedIn: RendererState, reason: string): void {
  if (renderer.isDown) {
    renderer.fallbacks++;
    return;
  }
  if (renderer !== startedIn) return;
  renderer = { isDown: true, fallbacks: 1 };
  Logging.Warn(
    `[dms-mailing] html-render unavailable, using fallback until it answers: ${reason}`,
  );
}

/** Ends the outage a render started in; one that started before proves nothing. */
function noteAnswer(startedIn: RendererState): void {
  if (!renderer.isDown || renderer !== startedIn) return;
  Logging.Warn(
    `[dms-mailing] html-render answers again; renders that used the fallback: ${renderer.fallbacks}`,
  );
  renderer = { isDown: false, fallbacks: 0 };
}

/**
 * The HTML of `email`: through the DMS renderer, which already drops Vue's
 * SSR markers (dms-frontend 0.5.4), else the module's fallback HTML when the
 * configuration turns HTML rendering off or the renderer fails.
 */
export async function renderEmailHtml(
  email: ResolvedEmail,
  locale: string,
): Promise<string> {
  if (!getConfig().useHtmlRender) {
    return renderFallbackHtml(email, locale, await projectEmailPalette());
  }
  const startedIn = renderer;
  try {
    const html = await GenerateHtml(MailingEmailTemplate, { locale, email });
    noteAnswer(startedIn);
    return html;
  } catch (error) {
    noteFailure(startedIn, String(error));
    return renderFallbackHtml(email, locale, await projectEmailPalette());
  }
}
