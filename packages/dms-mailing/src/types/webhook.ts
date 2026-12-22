/** Why the webhook refused a request, as the settings tell it. */
export type WebhookRefusal = "missing_secret" | "bad_secret" | "invalid_event";

/** The last request the webhook accepted. */
export interface WebhookReceipt {
  at: Date;
  provider: string;
  type: string;
  /**
   * Whether a send carries the event's message id, even when the event added
   * nothing to it (a repeat, say). The test event matches none.
   */
  isMatched: boolean;
  /** Sent by the settings' "Send a test event" button. */
  isTest: boolean;
}

/** The last request the webhook refused. */
interface WebhookRejection {
  at: Date;
  provider: string;
  reason: WebhookRefusal;
}

/** What the settings show about the webhook. */
export interface WebhookStatus {
  lastReceived: WebhookReceipt | null;
  lastRefused: WebhookRejection | null;
}
