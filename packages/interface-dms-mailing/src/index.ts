import { InterfaceFunction } from "@antelopejs/interface-core";
import type { EmailAddress } from "@antelopejs/interface-email";
import type {
  JsonObject,
  TemplateContent,
  TemplateVariables,
  VariableDefinition,
} from "./template-content";

export type * from "./template-content";

/**
 * A file a send carries, as bytes the caller already holds. Every recipient of
 * the call gets the same files.
 */
export interface SendAttachment {
  /**
   * The name the recipient sees: the module keeps its last path segment,
   * without line breaks.
   */
  filename: string;
  /** The MIME type (`application/pdf`); the provider guesses it when absent. */
  contentType?: string;
  /** The file's bytes; a `Buffer` is one. */
  content: Uint8Array;
}

/** Parameters of a template send triggered from application code. */
export interface SendTemplateParams {
  /** The workspace whose template is sent. The caller authorizes it. */
  tenantId: string;
  /**
   * One recipient or several; each gets a message of its own. A text such as
   * `Marie Curie <marie@example.com>, paul@example.com` counts as the two
   * recipients it names.
   */
  to: EmailAddress | EmailAddress[];
  /**
   * The locale to send, in any letter case. A template without it sends its
   * base language, else the workspace's fallback locale, else `en`, else the
   * first locale it has.
   */
  locale?: string;
  variables?: TemplateVariables;
  /** Sent instead of the template's own content, neither saved nor published. */
  content?: TemplateContent;
  /** Labels the send log and the template's **Called from** figures. */
  source?: string;
  /**
   * Marks a test send: its subject starts with `[TEST] `, it uses the draft
   * when there is one, a template that is not live is accepted, and the figures
   * leave it out. The suppression list still applies.
   */
  isTest?: boolean;
  /**
   * Files the e-mail carries: at most 10, adding up to at most 10 MiB, or the
   * send rejects with `code` `attachments_too_large`. The send log keeps their
   * names, types, sizes and SHA-256 hashes, never their bytes, so a send with
   * attachments cannot be sent again from the dashboard.
   */
  attachments?: SendAttachment[];
  /**
   * Copied on every message of the send. An address on the tenant's
   * suppression list is left out, and the send log keeps those that were
   * copied. One that is no e-mail address fails the send. There is no `bcc`.
   */
  cc?: EmailAddress[];
  /**
   * Where replies go, instead of the workspace's reply-to address. One that is
   * no e-mail address fails the send.
   */
  replyTo?: EmailAddress;
}

/**
 * Outcome of a template send.
 *
 * For a single recipient the fields describe that one message. For several
 * recipients they describe the call as a whole: `sendId` and `messageId` stay
 * those of the first recipient, `status` degrades to the worst outcome and
 * `error` carries the first error.
 */
export interface SendTemplateResult {
  /** The id of the send in the log; empty when the log could not be written. */
  sendId: string;
  /**
   * Where the send stands. For several recipients, the worst one, from best to
   * worst: `clicked`, `opened`, `delivered`, `sent`, `queued`, `unsubscribed`,
   * `suppressed`, `spam`, `bounced`, `failed`.
   */
  status: SendStatus;
  /** The provider's id of the message, which its events carry. */
  messageId?: string;
  /**
   * The provider's error, or `$dms_mailing.errors.suppressed.` followed by
   * `hard_bounce`, `complaint`, `unsubscribe` or `manual`.
   */
  error?: string;
  /**
   * One entry per recipient, in the order they were given. Absent on the
   * per-recipient entries themselves.
   */
  results?: SendTemplateResult[];
}

/**
 * Delivery event reported by an e-mail provider webhook. A hard `bounced`, a
 * `spam` complaint or an `unsubscribed` event puts the address on the
 * tenant's suppression list; on a test send, only the hard `bounced` does.
 */
export interface EmailEvent {
  /** A free label recorded with the event; it matches nothing. */
  provider: string;
  /** The provider's id of the message, not the `sendId` of the log. */
  messageId: string;
  type: SendEventType;
  /**
   * When it happened. Without it, an event with a `details.eventId` takes the
   * date of its send, and one without either takes the time it is received.
   */
  at?: Date;
  /**
   * What the provider says about it. The module reads `eventId` (a repeated one
   * is recorded once), `reason` (the provider's words), `bounceType` (`soft`,
   * `transient` or `temporary`, else `hard` or `permanent`; without it the SMTP
   * class of `reason` decides), `url` and `userAgent`.
   */
  details?: JsonObject;
}

/** What a provider can report about a send. */
export type SendEventType =
  | "queued"
  | "sent"
  | "delivered"
  | "opened"
  | "clicked"
  | "bounced"
  | "spam"
  | "failed"
  | "unsubscribed";

/**
 * Where a send stands. `suppressed` never comes from a provider: the address
 * is on the tenant's suppression list (a hard bounce, a spam complaint, an
 * unsubscription or a manual entry), so nothing was sent to it.
 */
export type SendStatus = SendEventType | "suppressed";

/**
 * Renders a live template and sends it to the given recipients. A test send
 * also takes a template that is not live. A recipient on the suppression list
 * gets no e-mail: its entry in `results` says `suppressed`.
 *
 * A provider's refusal is a `failed` result. So is a recipient that is no
 * single e-mail address, which the provider never sees. A call that sends
 * nothing rejects with a `code`: `no_recipient`, `template_not_found`,
 * `template_not_live`, `invalid_content`, `missing_variables` or
 * `attachments_too_large`. The call is neither transactional nor idempotent: a
 * `failed` result with a `messageId` may have left, and a second call sends
 * again.
 */
export const SendTemplate =
  InterfaceFunction<
    (slug: string, params: SendTemplateParams) => Promise<SendTemplateResult>
  >();

/**
 * Records a provider event against the send it belongs to, found by tenant and
 * `messageId`. The caller authenticates the event first.
 *
 * Resolves `true` when it records the event, and `false` for a message no send
 * carries, a repeated event, a send that retention is deleting or one whose
 * recipient deleted their account. A repeated event is one with a known
 * `details.eventId` or, without an id, one of equal `type`, `at` and `details`.
 * A storage failure rejects, and part of the event may be stored.
 */
export const RecordEmailEvent =
  InterfaceFunction<
    (tenantId: string, event: EmailEvent) => Promise<boolean>
  >();

/** The locale a localized text is read in when the reader's has no text. */
export const LOCALIZED_TEXT_FALLBACK_LOCALE = "en";

/**
 * A text of 1 to 120 characters per language, keyed by language code:
 * `{ en: "Welcome", fr: "Bienvenue" }`. Each user reads the text of their
 * language, else the `en` one ({@link LOCALIZED_TEXT_FALLBACK_LOCALE}), which
 * a declaration must therefore hold.
 */
export type LocalizedText = Record<string, string>;

/**
 * A template a project ships as code. `slug` is the stable key the caller
 * chooses: declaring it again never creates a second template.
 */
export interface TemplateDeclaration {
  /** Explicit, non-blank workspace id. The caller authorizes and provisions it. */
  tenantId: string;
  /** Lowercase letters, digits and dashes, starting with a letter or a digit; at most 64 characters. */
  slug: string;
  /** The name the dashboard shows, per language; an `en` text is required. */
  name: LocalizedText;
  /** A category id the workspace settings declare; none when absent. */
  category?: string;
  /** What customers receive, per locale. Every locale needs a subject. */
  content: TemplateContent;
  /** The variables callers send, checked like the editor's declarations. */
  variables?: VariableDefinition[];
  /** The data set the editor's preview and test send use. */
  testData?: JsonObject;
  /**
   * Shown as the author of what the declaration writes, at most 120 characters;
   * `system` when absent.
   */
  author?: string;
}

/**
 * What a declaration did. A declaration writes once, when the tenant is
 * provisioned:
 *
 * - `created`: the template (or category) was missing, and was written; a
 *   template is published as version 1.
 * - `kept`: the tenant already had it, and it was left as it is.
 */
export type DeclarationOutcome = "created" | "kept";

export interface DeclareTemplateResult {
  templateId: string;
  slug: string;
  outcome: DeclarationOutcome;
  /** Last published version, or 0; not a guarantee that the template is live. */
  version: number;
}

/** A template category a project ships as code, keyed by its `id`. */
export interface TemplateCategoryDeclaration {
  /** Explicit, non-blank workspace id. The caller authorizes and provisions it. */
  tenantId: string;
  /**
   * Lowercase letters, digits and dashes, starting with a letter or a digit; at
   * most 120 characters.
   */
  id: string;
  /**
   * The label the dashboard shows, per language; an `en` text is required, and
   * no other category has the same label in a language.
   */
  label: LocalizedText;
  /** A Phosphor icon name, such as `i-ph-tag`. */
  icon: string;
}

export interface DeclareTemplateCategoryResult {
  id: string;
  outcome: DeclarationOutcome;
}

/**
 * The workspace's sender a project ships as code: what the settings'
 * Sender section holds.
 */
export interface SenderDeclaration {
  /** Explicit, non-blank workspace id. The caller authorizes and provisions it. */
  tenantId: string;
  /** The address e-mails are sent from. */
  email: string;
  /** The name shown next to it; none when absent. */
  name?: string;
  /** Where replies go; to the sender address when absent. */
  replyTo?: string;
}

/**
 * The webhook secret a project ships as code: what the provider sends with
 * each event so the module accepts it.
 */
export interface WebhookSecretDeclaration {
  /** Explicit, non-blank workspace id. The caller authorizes and provisions it. */
  tenantId: string;
  /** At least 32 and at most 120 characters, as in the settings form. */
  secret: string;
  /**
   * Replaces a secret the workspace owner set or rotated in the settings.
   * Without it, such a secret is kept.
   */
  replaceRotated?: boolean;
}

/**
 * What a webhook secret declaration did: `set` stored it, `unchanged` found
 * it already stored, `kept` left the secret the workspace owner set or
 * rotated in place.
 */
export type WebhookSecretOutcome = "set" | "unchanged" | "kept";

/** The outcome only: the secret is never returned. */
export interface DeclareWebhookSecretResult {
  outcome: WebhookSecretOutcome;
}

/**
 * A provider event of an imported send. Its `at` is kept as given: the
 * timeline and the metrics read it.
 */
export interface ImportedSendEvent {
  type: SendEventType;
  at: Date;
  details?: JsonObject;
}

/**
 * A send that happened elsewhere (another provider, a demo data set), written
 * into the send log as it was. `importId` is the stable key the caller
 * chooses within a tenant: importing it again skips a retained send. Retention
 * also removes this deduplication record. Keep retry payloads immutable.
 */
export interface ImportedSend {
  /** At most 200 characters. Prefix it by provider when you import from several. */
  importId: string;
  /** A template of the workspace; its published version is recorded. */
  templateSlug: string;
  to: EmailAddress;
  /** When it was sent: the send's date in the log and in every metric. */
  sentAt: Date;
  /** Locale it was sent in; the workspace fallback locale when absent. */
  locale?: string;
  variables?: JsonObject;
  provider?: string;
  /** The provider's id of the message: its later events find the send by it. */
  providerMessageId?: string;
  /** Labels the send log; `import` when absent. */
  source?: string;
  isTest?: boolean;
  /**
   * What happened to it, in any order. The send's status, counters and
   * error follow from them as if a webhook had reported them; without any,
   * the send is `sent`.
   */
  events?: ImportedSendEvent[];
}

export interface SendImport {
  /** Explicit, non-blank workspace id. The caller authorizes and provisions it. */
  tenantId: string;
  sends: ImportedSend[];
}

export interface ImportSendsResult {
  /** Sends written by this call. */
  imported: number;
  /** Sends whose `importId` was already imported, left untouched. */
  skipped: number;
  /** The send id of every entry, in the order given. */
  sendIds: string[];
}

/**
 * Writes a template from code, once: call it from
 * `Hook.TENANT_BEING_PROVISIONED`. A slug the tenant does not have yet is
 * created and published; a slug it has is left as it is, since the template
 * belongs to the tenant from its creation on: see {@link DeclarationOutcome}.
 *
 * A refused declaration writes nothing and rejects with a `code`:
 * `invalid_template`, `unknown_category`, `nothing_to_publish`,
 * `empty_subject`, `missing_locale`, `emoji` or `undeclared_variable`. The
 * content rules run on a `kept` slug too. Of two concurrent calls with a new
 * slug, one gets `kept`. A storage failure can reject after the template is
 * published.
 */
export const DeclareTemplate =
  InterfaceFunction<
    (declaration: TemplateDeclaration) => Promise<DeclareTemplateResult>
  >();

/**
 * Adds a template category to the workspace settings from code, once: call it
 * from `Hook.TENANT_BEING_PROVISIONED`. An id the settings already hold is
 * left as it is. Serialization is process-local; coordinate concurrent
 * settings writers. A refused declaration rejects with `invalid_category`.
 */
export const DeclareTemplateCategory =
  InterfaceFunction<
    (
      declaration: TemplateCategoryDeclaration,
    ) => Promise<DeclareTemplateCategoryResult>
  >();

/**
 * Writes the workspace's sender (from name, address, reply-to): call it once,
 * when the project provisions the workspace (`Hook.TENANT_BEING_PROVISIONED`).
 * The declared sender replaces the stored one; later edits in the settings
 * are the user's.
 * Do not run it concurrently with another settings writer of the same
 * workspace, such as `DeclareTemplateCategory`: each rewrites the whole
 * settings row. A missing or invalid address rejects with `invalid_sender`.
 */
export const DeclareSender =
  InterfaceFunction<(declaration: SenderDeclaration) => Promise<void>>();

/**
 * Sets the workspace's webhook secret from code, for a project that needs a
 * known secret (a demo, a fixed provider configuration): call it from
 * `Hook.TENANT_BEING_PROVISIONED`. Idempotent: the same secret again is
 * `unchanged`. A secret the workspace owner set or rotated in the settings is
 * `kept` unless `replaceRotated` is true. A refused secret throws a
 * `DeclarationError` (`invalid_webhook_secret`) that names the rule, never
 * the value.
 */
export const DeclareWebhookSecret =
  InterfaceFunction<
    (
      declaration: WebhookSecretDeclaration,
    ) => Promise<DeclareWebhookSecretResult>
  >();

/**
 * Writes past sends and their events into the send log with their own dates:
 * an import, not a send. Nothing is delivered, and no suppression,
 * automation or notification follows. Idempotent on each `importId`.
 * Deduplicates events like the webhook. Batches are not transactional; retry
 * a partial failure with the same immutable payload and authorized tenantId.
 *
 * An invalid entry rejects the call with `invalid_import` and names the field,
 * and an unknown template with `template_not_found`, both before any write.
 */
export const ImportSends =
  InterfaceFunction<(params: SendImport) => Promise<ImportSendsResult>>();
