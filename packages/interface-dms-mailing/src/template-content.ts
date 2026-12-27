/** A value as JSON carries it. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | JsonObject;

/** A JSON object: string keys, JSON values. */
export type JsonObject = { [key: string]: JsonValue };

/**
 * An amount in the smallest unit `Intl.NumberFormat` shows for its currency:
 * cents for `EUR`, whole forints for `HUF`, although ISO 4217 divides the
 * forint by 100. Like the DMS's composed-text `money` parameter,
 * `{ value: 987420, currency: "EUR" }` reads "€9,874.20" in English,
 * "9 874,20 €" in French.
 */
export type MoneyValue = {
  /** The amount in that unit: `4800` is 48 euros in `EUR`, 4,800 forints in `HUF`. */
  value: number;
  /** ISO 4217 code. One that is not three letters writes `value` as a plain number. */
  currency: string;
};

/**
 * One value a template reads: a string, a number, a boolean, `null`, a `Date`
 * or a {@link MoneyValue}, and lists and records of the same. Anything else, a
 * class instance or a function among them, is not a template variable.
 *
 * A money value and a `Date` are written in the send's locale wherever they
 * appear, list rows included. A `Date` is a long date in the server's time
 * zone. An ISO 8601 string is written as a date only at a path the template
 * declares `date`: a day (`2026-11-14`) as that calendar day, a moment as its
 * day in the server's time zone. Any other value is written as given.
 */
export type TemplateVariableValue =
  | string
  | number
  | boolean
  | null
  | Date
  | MoneyValue
  | TemplateVariableValue[]
  | TemplateVariables;

/**
 * The variables of a send, by name. A template reads them by path
 * (`order.lines.0.name`): the keys a record owns, a list's elements by index
 * and a list's `length`.
 */
export type TemplateVariables = { [name: string]: TemplateVariableValue };

/**
 * How a {@link Condition} tests its value: `truthy` (filled in), `falsy`
 * (empty), `eq`, `ne`, `gt` and `lt` against {@link Condition.value}.
 */
export type ConditionOperator = "truthy" | "falsy" | "eq" | "ne" | "gt" | "lt";

/** A rule on one variable: what shows a block, or picks a branch of an `if`. */
export interface Condition {
  /** The path of the variable, such as `customer.isPro`. */
  path: string;
  operator: ConditionOperator;
  /** What `eq`, `ne`, `gt` and `lt` compare with; `truthy` and `falsy` ignore it. */
  value: string;
}

/** Where a block sits across the width of the e-mail. */
export type TextAlign = "left" | "center" | "right";

/** The discriminant of {@link Block}. */
export type BlockType =
  | "logo"
  | "hero"
  | "heading"
  | "paragraph"
  | "code"
  | "list"
  | "total"
  | "button"
  | "if"
  | "divider"
  | "footer";

/** What every block holds. */
export interface BlockBase {
  /** A non-empty id the caller chooses. */
  id: string;
  type: BlockType;
  /** Shows the block only when the rule holds; `null` always shows it. */
  visibleIf: Condition | null;
}

/** Which logo of the design system: the full one or the icon-only one. */
export type LogoFormat = "full" | "collapsed";

/** `auto` draws `light` and swaps to `dark` in mail clients in dark mode. */
export type LogoVariant = "light" | "dark" | "auto";

/**
 * Pixels (an integer from 40 to 520, the card's content width), or `auto`: 60
 * px tall at the image's own ratio, as the DMS e-mails draw their logo.
 */
export type LogoWidth = number | "auto";

/**
 * The design system's logo, drawn where the block sits. The block stores no
 * image address: the logo is read from the design system when the e-mail is
 * drawn, and nothing is drawn when the design system has no logo a mail client
 * can load.
 */
export interface LogoBlock extends BlockBase {
  type: "logo";
  format: LogoFormat;
  variant: LogoVariant;
  align: TextAlign;
  width: LogoWidth;
}

/** An image: the **Image** block of the editor. */
export interface HeroBlock extends BlockBase {
  type: "hero";
  imageUrl: string;
  /** The text a reader without the image gets. */
  alt: string;
}

export interface HeadingBlock extends BlockBase {
  type: "heading";
  text: string;
  align: TextAlign;
  /** The font size in pixels: an integer from 12 to 48. */
  size: number;
}

export interface ParagraphBlock extends BlockBase {
  type: "paragraph";
  text: string;
  align: TextAlign;
}

/** A code to copy, such as a one-time password. */
export interface CodeBlock extends BlockBase {
  type: "code";
  text: string;
}

/** One row per item of a list variable. */
export interface ListBlock extends BlockBase {
  type: "list";
  /** The path of the list variable, such as `order.lines`. */
  source: string;
  /** The path of a row's label, read from the item. */
  labelPath: string;
  /** The path of a row's value, read from the item. */
  valuePath: string;
}

/** A label and a value, such as the total of an order. */
export interface TotalBlock extends BlockBase {
  type: "total";
  label: string;
  value: string;
}

/** A call to action: a `text` that links to `href`. */
export interface ButtonBlock extends BlockBase {
  type: "button";
  text: string;
  href: string;
  align: TextAlign;
}

/** Two groups of blocks, of which a rule on a variable shows one. */
export interface IfBlock extends BlockBase {
  type: "if";
  condition: Condition;
  /** Shown when `condition` holds. */
  children: Block[];
  /** Shown when it does not; `null` shows nothing. */
  elseChildren: Block[] | null;
}

export interface DividerBlock extends BlockBase {
  type: "divider";
}

/**
 * The legal line and its links. A link needs its label and its URL, which the
 * caller passes in `variables` as `unsubscribeUrl` or `preferencesUrl`; without
 * either, it is left out.
 */
export interface FooterBlock extends BlockBase {
  type: "footer";
  text: string;
  /** The text of the unsubscribe link; an empty one removes the link. */
  unsubscribeLabel: string;
  /** The text of the preferences link; an empty one removes the link. */
  preferencesLabel: string;
}

/** One block of an e-mail, told apart by its `type`. */
export type Block =
  | LogoBlock
  | HeroBlock
  | HeadingBlock
  | ParagraphBlock
  | CodeBlock
  | ListBlock
  | TotalBlock
  | ButtonBlock
  | IfBlock
  | DividerBlock
  | FooterBlock;

/** The e-mail in one locale. The subject, the preheader and the texts and links of the blocks can hold `{{path}}` tokens. */
export interface LocaleContent {
  subject: string;
  /** The line a mail client shows after the subject. */
  preheader: string;
  blocks: Block[];
}

/** What a template sends, per locale. */
export interface TemplateContent {
  /** The content by locale code, such as `en` or `fr`. */
  locales: Record<string, LocaleContent>;
}

/**
 * The type of a declared variable. `text` is a long text and `array` a list;
 * `date` also writes the ISO strings at its path as dates.
 */
export type VariableType =
  | "string"
  | "text"
  | "number"
  | "money"
  | "date"
  | "url"
  | "boolean"
  | "array";

/** A variable a template expects from its callers. */
export interface VariableDefinition {
  /** Where a send reads it, such as `customer.firstName`. */
  path: string;
  type: VariableType;
  /**
   * Whether a send needs it. The workspace's **Missing variables** setting
   * decides whether a send without it is refused.
   */
  required: boolean;
}
