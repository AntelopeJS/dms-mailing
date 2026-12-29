import type { SendStatus } from "@antelopejs/interface-dms-mailing";
import {
  CreationTime,
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import type { SendStage } from "../../types";

export const MAILING_SENDS_TABLE_NAME = "mailing_sends";

@RegisterTable(MAILING_SENDS_TABLE_NAME, TENANT_SCHEMA_NAME)
export class MailingSend extends Table {
  @Field("string")
  declare _id: string;

  @Index()
  @CreationTime()
  @Field("date")
  declare createdAt: Date;

  @Field("string")
  declare templateId: string;

  @Index()
  @Field("string")
  declare templateSlug: string;

  /** Locale the e-mail was rendered in. */
  @Field("string")
  declare locale: string;

  /** Locale the caller asked for; differs from `locale` on a fallback. */
  @Field("string")
  declare requestedLocale: string;

  /** Template version the send used; 0 for a test send of a draft. */
  @Field("number")
  declare templateVersion: number;

  @Index()
  @Field("string")
  declare recipientEmail: string;

  @Field("string")
  declare recipientName?: string;

  @Index()
  @Field("string")
  declare status: SendStatus;

  /** The send log tab a status belongs to, derived from `status`. */
  @Index()
  @Field("string")
  declare stage: SendStage;

  @Field("string")
  declare provider?: string;

  @Index()
  @Field("string")
  declare providerMessageId?: string;

  /** `null` for a send that never reached the provider (suppressed). */
  @Field("number")
  declare latencyMs: number | null;

  @Field("string")
  declare error?: string;

  @Field("string")
  declare source?: string;

  /** JSON of the procedure run whose step made the send; absent for a send no procedure made. */
  @Field("string")
  declare json_origin?: string;

  /** JSON-serialized variables the template was rendered with. */
  @Field("string")
  declare json_variables: string;

  /** JSON list of the paths, each a list of keys, at which `json_variables` holds a `Date` written as text; absent for most sends. */
  @Field("string")
  declare json_date_paths?: string;

  /** JSON list of the name, type, size and SHA-256 of each file the e-mail carried; absent for most sends. */
  @Field("string")
  declare json_attachments?: string;

  /** JSON list of the addresses copied on the e-mail; absent for most sends. */
  @Field("string")
  declare json_cc?: string;

  /** JSON list of the reply-to addresses the e-mail carried; absent when it had none. */
  @Field("string")
  declare json_reply_to?: string;

  /** The call gave `json_reply_to`, which the workspace's settings give otherwise. */
  @Field("boolean")
  declare hasOwnReplyTo?: boolean;

  @Field("number")
  declare opens: number;

  @Field("number")
  declare clicks: number;

  /**
   * JSON list of the `_id`s of the last events the send took, newest last;
   * absent until it takes one that has an identity.
   */
  @Field("string")
  declare json_recent_events?: string;

  @Field("date")
  declare lastEventAt?: Date;

  @Field("date")
  declare lastActivityAt?: Date;

  @Field("string")
  declare revision: string;

  @Field("boolean")
  declare isRetiring?: boolean;

  @Index()
  @Field("boolean")
  declare isTest: boolean;

  /** A bounce the receiving server called temporary (a full mailbox, 4.x.x). */
  @Field("boolean")
  declare isSoftBounce?: boolean;

  /** The send this one repeats, sent again or to another address. */
  @Field("string")
  declare replayOf?: string;

  /** The send that repeated this problem, once someone sent it again. */
  @Field("string")
  declare replayedBy?: string;

  /** When someone dealt with this problem by sending it again. */
  @Field("date")
  declare resolvedAt?: Date;

  /** Who sent it again: a user id. */
  @Field("string")
  declare resolvedBy?: string;
}
