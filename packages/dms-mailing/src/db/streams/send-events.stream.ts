import type { SendStatus } from "@antelopejs/interface-dms-mailing";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  EventField,
  type EventRetention,
  Filterable,
  RegisterEventStream,
  TimeField,
  WorkspaceEvent,
} from "@antelopejs/interface-event-store";
import { MODULE_DEFAULT_SETTINGS } from "../../types";
import { SettingsModel } from "../models/settings.model";

async function sendEventRetention(tenantId: string): Promise<EventRetention> {
  const settings = await GetModel(SettingsModel, tenantId).get(tenantId);
  const days =
    settings?.logRetentionDays ?? MODULE_DEFAULT_SETTINGS.logRetentionDays;
  return days > 0 ? { days } : "forever";
}

@RegisterEventStream("mailing_send_events", {
  retention: sendEventRetention,
  storedIn: { schema: TENANT_SCHEMA_NAME },
})
export class MailingSendEvent extends WorkspaceEvent {
  @Filterable()
  @EventField("string")
  declare sendId: string;

  /**
   * A provider event, or the status the send started with (`suppressed`
   * when nothing was sent).
   */
  @EventField("string")
  declare type: SendStatus;

  @TimeField()
  declare at: Date;

  /** The JSON-serialized details the provider reported. */
  @EventField("string")
  declare json_details: string;
}
