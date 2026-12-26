import type {
  Block,
  Condition,
  ConditionOperator,
  LocaleContent,
  LogoBlock,
  LogoFormat,
  LogoVariant,
  TemplateContent,
  TextAlign,
} from "@antelopejs/interface-dms-mailing";
import { z } from "zod";

/** What a stored JSON column holds, checked when it is read back. */
export type StoredSchema<T> = z.ZodType<T, unknown>;

/** A string that is one of the keys of `members`, which lists every member. */
export function oneOf<T extends string>(
  members: Record<T, true>,
): StoredSchema<T> {
  return z
    .string()
    .refine((value): value is T => Object.hasOwn(members, value));
}

const conditionOperators = {
  truthy: true,
  falsy: true,
  eq: true,
  ne: true,
  gt: true,
  lt: true,
} satisfies Record<ConditionOperator, true>;

const textAligns = {
  left: true,
  center: true,
  right: true,
} satisfies Record<TextAlign, true>;

const logoFormats = {
  full: true,
  collapsed: true,
} satisfies Record<LogoFormat, true>;

const logoVariants = {
  light: true,
  dark: true,
  auto: true,
} satisfies Record<LogoVariant, true>;

const storedConditionSchema: StoredSchema<Condition> = z
  .object({
    path: z.string(),
    operator: oneOf(conditionOperators),
    value: z.string(),
  })
  .passthrough();

const align = oneOf(textAligns);
const base = { id: z.string(), visibleIf: storedConditionSchema.nullable() };

/**
 * A block as the module stores it: the shape of {@link Block} and nothing
 * more, without the bounds an edit is held to, so every block the module
 * wrote reads back unchanged.
 */
const storedBlockSchema: StoredSchema<Block> = z.lazy(() => storedBlockUnion);

/** Built once: the lazy schema above returns it for every nested block. */
const storedBlockUnion = z.discriminatedUnion("type", [
  z
    .object({
      ...base,
      type: z.literal("logo"),
      format: oneOf(logoFormats),
      variant: oneOf(logoVariants),
      align,
      width: z.union([z.literal("auto"), z.number()]),
    })
    .passthrough(),
  z
    .object({
      ...base,
      type: z.literal("hero"),
      imageUrl: z.string(),
      alt: z.string(),
    })
    .passthrough(),
  z
    .object({
      ...base,
      type: z.literal("heading"),
      text: z.string(),
      align,
      size: z.number(),
    })
    .passthrough(),
  z
    .object({
      ...base,
      type: z.literal("paragraph"),
      text: z.string(),
      align,
    })
    .passthrough(),
  z
    .object({ ...base, type: z.literal("code"), text: z.string() })
    .passthrough(),
  z
    .object({
      ...base,
      type: z.literal("list"),
      source: z.string(),
      labelPath: z.string(),
      valuePath: z.string(),
    })
    .passthrough(),
  z
    .object({
      ...base,
      type: z.literal("total"),
      label: z.string(),
      value: z.string(),
    })
    .passthrough(),
  z
    .object({
      ...base,
      type: z.literal("button"),
      text: z.string(),
      href: z.string(),
      align,
    })
    .passthrough(),
  z
    .object({
      ...base,
      type: z.literal("if"),
      condition: storedConditionSchema,
      children: z.array(storedBlockSchema),
      elseChildren: z.array(storedBlockSchema).nullable(),
    })
    .passthrough(),
  z.object({ ...base, type: z.literal("divider") }).passthrough(),
  z
    .object({
      ...base,
      type: z.literal("footer"),
      text: z.string(),
      unsubscribeLabel: z.string(),
      preferencesLabel: z.string(),
    })
    .passthrough(),
]);

/**
 * The `formatVersion` {@link serializeContent} writes. Content stored before
 * the logo became a block carries none, and reads back with a logo block on
 * top of every locale.
 */
export const CONTENT_FORMAT_VERSION = 2;

/** The id of the logo block a content stored without a `formatVersion` gets. */
export const LEGACY_LOGO_BLOCK_ID = "logo_layout";

const legacyLogoBlock = (): LogoBlock => ({
  id: LEGACY_LOGO_BLOCK_ID,
  type: "logo",
  format: "full",
  variant: "auto",
  align: "center",
  width: "auto",
  visibleIf: null,
});

const withLegacyLogo = (locale: LocaleContent): LocaleContent => ({
  ...locale,
  blocks: [legacyLogoBlock(), ...locale.blocks],
});

/**
 * `content` as it reads once the logo is a block. The e-mail frame drew the
 * design system's logo above every e-mail before that, so content stored
 * without a `formatVersion` opens every locale with the block that draws the
 * same logo, the same way. The block has a fixed id: every read of one stored
 * row yields the same content, so a draft and a published version of the same
 * template still compare equal.
 */
export function upgradeStoredContent(
  content: TemplateContent,
  formatVersion: number | undefined,
): TemplateContent {
  if (formatVersion !== undefined) return content;
  return {
    ...content,
    locales: Object.fromEntries(
      Object.entries(content.locales).map(([code, locale]) => [
        code,
        withLegacyLogo(locale),
      ]),
    ),
  };
}

/**
 * The text a template's content is stored as: its `formatVersion` and its
 * locales. Every write of a content column goes through here, so content
 * stored without a `formatVersion` is only ever content written before it.
 */
export function serializeContent(content: TemplateContent): string {
  return JSON.stringify({
    formatVersion: CONTENT_FORMAT_VERSION,
    locales: content.locales,
  });
}

/**
 * Stored {@link TemplateContent}: `json_content`, `json_draft`, a version's.
 * Content stored without a `formatVersion` reads back with the logo block
 * its e-mails always drew (see {@link upgradeStoredContent}).
 */
export const storedContentSchema: StoredSchema<TemplateContent> = z
  .object({
    formatVersion: z.number().optional(),
    locales: z.record(
      z.string(),
      z
        .object({
          subject: z.string(),
          preheader: z.string(),
          blocks: z.array(storedBlockSchema),
        })
        .passthrough(),
    ),
  })
  .passthrough()
  .transform(({ formatVersion, ...content }) =>
    upgradeStoredContent(content, formatVersion),
  );
