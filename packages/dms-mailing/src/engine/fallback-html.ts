import type { ResolvedBlock, ResolvedEmail } from "../types";
import type { EmailPalette } from "./email-palette";

const ESCAPES = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
  ["'", "&#39;"],
]);

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ESCAPES.get(char) ?? char);

const LINE_BREAK = /\r?\n/g;

/** Escaped text whose line breaks survive as `<br>`, as typed in the editor. */
const escapeLines = (value: string): string =>
  escapeHtml(value).replace(LINE_BREAK, "<br>");

const SAFE_SCHEMES = ["http:", "https:", "mailto:"];
const BLOCKED_HREF = "#";
/** What a URL parser drops wherever it stands in a link. */
const IGNORED_IN_URL = /[\t\n\r]/g;
/** A scheme, after the spaces and control characters a URL parser skips. */
const SCHEME_PATTERN = /^[\s\p{Cc}]*([a-z][a-z0-9+.-]*:)/iu;

/**
 * A link target can be an interpolated variable, so it is data the sender does
 * not control. Escaping the entities keeps it inside the attribute; this keeps
 * the scheme, read as a URL parser does, to one a mail client may follow. A target with no scheme is
 * relative (or still an unresolved token) and passes through; a blocked one
 * becomes `blocked`.
 */
export const safeUrl = (
  value: string,
  blocked: string = BLOCKED_HREF,
): string => {
  const scheme = SCHEME_PATTERN.exec(value.replace(IGNORED_IN_URL, ""))?.[1];
  if (!scheme) return value;
  return SAFE_SCHEMES.includes(scheme.toLowerCase()) ? value : blocked;
};

const FONT =
  "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const WRAP = "overflow-wrap:anywhere;word-break:break-word";
const CODE_FONT = "font-family:'SF Mono',Monaco,'Courier New',monospace";
const BLOCK_SPACING = "margin:0 0 16px";
const FOOTER_LINK_SEPARATOR = " · ";
const CONTENT_WIDTH = 600;
const VIEWPORT = "width=device-width, initial-scale=1";

type BlockHtml = (block: ResolvedBlock, palette: EmailPalette) => string;

const textStyle = (palette: EmailPalette): string =>
  `${FONT};font-size:15px;line-height:1.6;color:${palette.text};${WRAP}`;

const divider = (palette: EmailPalette): string =>
  `<hr style="border:0;border-top:1px solid ${palette.border};margin:32px 0">`;

const link = (label: string, href: string, palette: EmailPalette): string =>
  href
    ? `<a href="${escapeHtml(safeUrl(href))}" style="color:${palette.footer};text-decoration:underline">${escapeHtml(label)}</a>`
    : "";

const row = (
  label: string,
  value: string,
  weight: string,
  palette: EmailPalette,
): string =>
  `<tr><td style="${textStyle(palette)};font-weight:${weight}">${escapeHtml(label)}</td><td align="right" style="${textStyle(palette)};font-weight:${weight};text-align:right">${escapeHtml(value)}</td></tr>`;

const table = (rows: string): string =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${BLOCK_SPACING}">${rows}</table>`;

const TEXT_RENDERERS = {
  heading: (block, palette) =>
    block.type === "heading"
      ? `<h1 style="${FONT};font-size:${block.size}px;font-weight:600;color:${palette.heading};text-align:${block.align};margin:0 0 24px;${WRAP}">${escapeLines(block.text)}</h1>`
      : "",
  paragraph: (block, palette) =>
    block.type === "paragraph"
      ? `<p style="${textStyle(palette)};text-align:${block.align};${BLOCK_SPACING}">${escapeLines(block.text)}</p>`
      : "",
  code: (block, palette) =>
    block.type === "code"
      ? `<div style="background:${palette.surface};border-radius:6px;margin:24px 0;padding:20px;text-align:center"><p style="${CODE_FONT};font-size:32px;font-weight:700;letter-spacing:6px;color:${palette.heading};margin:0;${WRAP}">${escapeHtml(block.text)}</p></div>`
      : "",
  button: (block, palette) =>
    block.type === "button" && block.href
      ? `<div style="text-align:${block.align};margin:24px 0"><a href="${escapeHtml(safeUrl(block.href))}" style="${FONT};display:inline-block;padding:12px 24px;border-radius:6px;background:${palette.action};color:${palette.actionInk};text-decoration:none;font-size:15px;font-weight:600">${escapeHtml(block.text)}</a></div>`
      : "",
} satisfies Record<string, BlockHtml>;

const footerHtml: BlockHtml = (block, palette) => {
  if (block.type !== "footer") return "";
  const links = [
    link(block.unsubscribeLabel, block.unsubscribeUrl, palette),
    link(block.preferencesLabel, block.preferencesUrl, palette),
  ]
    .filter(Boolean)
    .join(FOOTER_LINK_SEPARATOR);
  if (!block.text.trim() && !links) return "";
  const linkLine = links ? `<br>${links}` : "";
  return `${divider(palette)}<p style="${FONT};font-size:12px;line-height:1.5;color:${palette.footer};text-align:center;margin:0;${WRAP}">${escapeLines(block.text)}${linkLine}</p>`;
};

const LAYOUT_RENDERERS = {
  logo: () => "",
  hero: (block) =>
    block.type === "hero" && block.imageUrl
      ? `<img src="${escapeHtml(safeUrl(block.imageUrl))}" alt="${escapeHtml(block.alt)}" style="display:block;width:100%;border-radius:8px;margin:0 0 20px">`
      : "",
  list: (block, palette) =>
    block.type === "list"
      ? table(
          block.rows
            .map((item) => row(item.label, item.value, "400", palette))
            .join(""),
        )
      : "",
  total: (block, palette) =>
    block.type === "total"
      ? table(row(block.label, block.value, "600", palette))
      : "",
  divider: (_block, palette) => divider(palette),
  footer: footerHtml,
} satisfies Record<string, BlockHtml>;

const RENDERERS: Record<ResolvedBlock["type"], BlockHtml> = {
  ...TEXT_RENDERERS,
  ...LAYOUT_RENDERERS,
};

const FOOTER_TYPE = "footer";

const renderBlocks = (blocks: ResolvedBlock[], palette: EmailPalette): string =>
  blocks.map((block) => RENDERERS[block.type](block, palette)).join("");

/**
 * The e-mail without the DMS front end: the same blocks, in the same order and
 * look as the Vue template, the footer last, under its divider.
 */
export function renderFallbackHtml(
  email: ResolvedEmail,
  locale: string,
  palette: EmailPalette,
): string {
  const body = renderBlocks(
    email.blocks.filter((block) => block.type !== FOOTER_TYPE),
    palette,
  );
  const footer = renderBlocks(
    email.blocks.filter((block) => block.type === FOOTER_TYPE),
    palette,
  );
  return `<!DOCTYPE html><html lang="${escapeHtml(locale)}"><head><meta charset="utf-8"><meta name="viewport" content="${VIEWPORT}"><title>${escapeHtml(email.subject)}</title></head><body style="margin:0;background:${palette.page};${FONT}"><span style="display:none;max-height:0;overflow:hidden">${escapeHtml(email.preheader)}</span><table role="presentation" width="100%"><tr><td align="center" style="padding:20px 0 48px"><table role="presentation" width="${CONTENT_WIDTH}" style="max-width:${CONTENT_WIDTH}px;width:100%;background:${palette.card};border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,0.1)"><tr><td style="padding:40px">${body}${footer}</td></tr></table></td></tr></table></body></html>`;
}
