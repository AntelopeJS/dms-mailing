import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  MAILING_DELETED_WORKSPACES_TABLE_NAME,
  MailingDeletedWorkspace,
} from "../tables";

export class DeletedWorkspaceModel extends BasicDataModel(
  MailingDeletedWorkspace,
  MAILING_DELETED_WORKSPACES_TABLE_NAME,
) {
  /** Marks the workspace deleted; a repeated deletion marks it again. */
  async mark(tenantId: string): Promise<void> {
    await this.table
      .insert({ _id: tenantId, deletedAt: new Date() }, { conflict: "update" })
      .run();
  }
}
