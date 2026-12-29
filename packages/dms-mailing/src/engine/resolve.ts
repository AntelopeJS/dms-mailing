import type {
  TemplateVariables,
  TemplateVariableValue,
  Block,
  FooterBlock,
  IfBlock,
  ListBlock,
  LocaleContent,
} from "@antelopejs/interface-dms-mailing";
import {
  PREFERENCES_URL_PATH,
  SYSTEM_VARIABLE_PATHS,
  UNSUBSCRIBE_URL_PATH,
} from "../constants";
import type { ResolvedBlock, ResolvedEmail, ResolvedListRow } from "../types";
import { evaluateCondition } from "./conditions";
import { safeUrl } from "./fallback-html";
import { formatValue, type ValueFormat } from "./formats";
import { getPath, isPresent } from "./paths";
import { footerLinkPaths, systemUrlOf } from "./system-variables";
import { type InterpolationMode, interpolate } from "./tokens";

interface ResolveState {
  data: TemplateVariables;
  mode: InterpolationMode;
  missing: Set<string>;
  hidden: string[];
  format?: ValueFormat;
}

/** A blocked image source: the hero is left out rather than drawn broken. */
const BLOCKED_IMAGE = "";

type BlockResolver = (block: Block, state: ResolveState) => ResolvedBlock[];

function text(state: ResolveState, value: string): string {
  const result = interpolate(value, state.data, state.mode, state.format);
  for (const path of result.missing) state.missing.add(path);
  return result.text;
}

/**
 * A link or image target, filtered here so both renderers (the Vue e-mail
 * and the fallback) receive a scheme a mail client may follow.
 */
function url(state: ResolveState, value: string, blocked?: string): string {
  return safeUrl(text(state, value), blocked);
}

/**
 * A footer link's target, read from the data the caller passed. A link whose
 * label was cleared is left out, whatever URL the caller gave.
 */
function systemUrl(
  state: ResolveState,
  block: FooterBlock,
  path: string,
): string {
  if (!footerLinkPaths(block).includes(path)) return "";
  const value = systemUrlOf(state.data, path);
  return value ? safeUrl(value) : "";
}

/**
 * The label of a footer link that shows. One whose tokens are all blank gives
 * way to the URL, so the recipient never loses the link.
 */
function linkLabel(state: ResolveState, label: string, href: string): string {
  if (!href) return label;
  const written = text(state, label);
  return written.trim() ? written : href;
}

function footer(block: FooterBlock, state: ResolveState): ResolvedBlock {
  const unsubscribeUrl = systemUrl(state, block, UNSUBSCRIBE_URL_PATH);
  const preferencesUrl = systemUrl(state, block, PREFERENCES_URL_PATH);
  return {
    id: block.id,
    type: "footer",
    text: text(state, block.text),
    unsubscribeLabel: linkLabel(state, block.unsubscribeLabel, unsubscribeUrl),
    preferencesLabel: linkLabel(state, block.preferencesLabel, preferencesUrl),
    unsubscribeUrl,
    preferencesUrl,
  };
}

/** A list cell: a money value or a date in it is written for the locale. */
function cell(
  item: TemplateVariableValue,
  path: string,
  state: ResolveState,
): string {
  const value = getPath(item, path);
  return isPresent(value) ? formatValue(value, "", state.format) : "";
}

function listRows(block: ListBlock, state: ResolveState): ResolvedListRow[] {
  const source = getPath(state.data, block.source);
  if (!Array.isArray(source)) {
    state.missing.add(block.source);
    return [];
  }
  return source.map((item) => ({
    label: cell(item, block.labelPath, state),
    value: cell(item, block.valuePath, state),
  }));
}

function branch(block: IfBlock, state: ResolveState): ResolvedBlock[] {
  const isTrue = evaluateCondition(block.condition, state.data);
  const chosen = isTrue ? block.children : (block.elseChildren ?? []);
  const skipped = isTrue ? (block.elseChildren ?? []) : block.children;
  for (const child of skipped) state.hidden.push(child.id);
  return resolveBlocks(chosen, state);
}

const RESOLVERS: Record<Block["type"], BlockResolver> = {
  logo: (block) =>
    block.type === "logo"
      ? [
          {
            id: block.id,
            type: "logo",
            format: block.format,
            variant: block.variant,
            align: block.align,
            width: block.width,
          },
        ]
      : [],
  hero: (block, state) =>
    block.type === "hero"
      ? [
          {
            id: block.id,
            type: "hero",
            imageUrl: url(state, block.imageUrl, BLOCKED_IMAGE),
            alt: text(state, block.alt),
          },
        ]
      : [],
  heading: (block, state) =>
    block.type === "heading"
      ? [
          {
            id: block.id,
            type: "heading",
            text: text(state, block.text),
            align: block.align,
            size: block.size,
          },
        ]
      : [],
  paragraph: (block, state) =>
    block.type === "paragraph"
      ? [
          {
            id: block.id,
            type: "paragraph",
            text: text(state, block.text),
            align: block.align,
          },
        ]
      : [],
  code: (block, state) =>
    block.type === "code"
      ? [{ id: block.id, type: "code", text: text(state, block.text) }]
      : [],
  list: (block, state) =>
    block.type === "list"
      ? [{ id: block.id, type: "list", rows: listRows(block, state) }]
      : [],
  total: (block, state) =>
    block.type === "total"
      ? [
          {
            id: block.id,
            type: "total",
            label: text(state, block.label),
            value: text(state, block.value),
          },
        ]
      : [],
  button: (block, state) =>
    block.type === "button"
      ? [
          {
            id: block.id,
            type: "button",
            text: text(state, block.text),
            href: url(state, block.href),
            align: block.align,
          },
        ]
      : [],
  if: (block, state) => (block.type === "if" ? branch(block, state) : []),
  divider: (block) => [{ id: block.id, type: "divider" }],
  footer: (block, state) =>
    block.type === "footer" ? [footer(block, state)] : [],
};

/**
 * Visibility decides before a block is resolved, not after: resolving first
 * would record a hidden block's unresolved paths in `state.missing`, and a
 * preview would list a variable the e-mail never shows.
 */
function resolveBlocks(blocks: Block[], state: ResolveState): ResolvedBlock[] {
  return blocks.flatMap((block) => {
    if (block.visibleIf && !evaluateCondition(block.visibleIf, state.data)) {
      state.hidden.push(block.id);
      return [];
    }
    return RESOLVERS[block.type](block, state);
  });
}

const isUserPath = (path: string): boolean =>
  !SYSTEM_VARIABLE_PATHS.includes(path);

/**
 * Resolves `content` against `data`. A real send passes `send` so a missing
 * value leaves a blank; previews keep the token visible. `format` writes the
 * typed values (money, dates) for the e-mail's locale: see `valueFormatOf`.
 */
export function resolveEmail(
  content: LocaleContent,
  data: TemplateVariables,
  mode: InterpolationMode = "preview",
  format?: ValueFormat,
): ResolvedEmail {
  const state: ResolveState = {
    data,
    mode,
    missing: new Set(),
    hidden: [],
    format,
  };
  const subject = text(state, content.subject);
  const preheader = text(state, content.preheader);
  const blocks = resolveBlocks(content.blocks, state);
  return {
    subject,
    preheader,
    blocks,
    missing: [...state.missing].filter(isUserPath).sort(),
    hiddenBlockIds: state.hidden,
  };
}
