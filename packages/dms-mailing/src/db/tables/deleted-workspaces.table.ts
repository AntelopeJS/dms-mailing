import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const MAILING_DELETED_WORKSPACES_TABLE_NAME =
  "mailing_deleted_workspaces";

/** A workspace whose mailing data was deleted, one row keyed by its id. */
@RegisterTable(MAILING_DELETED_WORKSPACES_TABLE_NAME, TENANT_SCHEMA_NAME)
export class MailingDeletedWorkspace extends Table {
  @Field("string")
  declare _id: string;

  @Field("date")
  declare deletedAt: Date;
}
