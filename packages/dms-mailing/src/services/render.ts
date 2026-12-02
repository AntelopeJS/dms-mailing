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
export interface MailingEmailProps {
  locale: string;
  email: ResolvedEmail;
}

const MailingEmailTemplate =
  RegisterHtmlTemplate<MailingEmailProps>(EMAIL_TEMPLATE_NAME);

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
  try {
    return await GenerateHtml(MailingEmailTemplate, { locale, email });
  } catch (error) {
    Logging.Warn(
      `[dms-mailing] html-render unavailable, using fallback: ${String(error)}`,
    );
    return renderFallbackHtml(email, locale, await projectEmailPalette());
  }
}
