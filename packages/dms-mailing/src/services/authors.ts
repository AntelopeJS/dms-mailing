import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { batchedRead } from "../batched-read";

export interface NamedUser {
  name?: string;
  email: string;
}

/** The name a person goes by: their name, else their e-mail. */
export function displayName(user: NamedUser): string {
  return user.name || user.email;
}

/**
 * Who made a change. `ref` is what template rows store: a member's user id,
 * so deleting the user leaves nothing about them; `name` is what automation
 * events carry.
 */
export interface Author {
  ref: string;
  name: string;
}

/** A member of the workspace, stored by user id. */
export function memberAuthor(user: NamedUser & { _id: string }): Author {
  return { ref: user._id, name: displayName(user) };
}

/** Who a declaration's writes are shown as by default. */
export const DECLARATION_AUTHOR = "system";

/** A declaration's author: a label no account stands behind. */
export function labelAuthor(label: string): Author {
  return { ref: label, name: label };
}

/**
 * The display name of each stored author reference that is a user id. Any
 * other value (a declaration label, a name or e-mail stored before authors
 * were ids, a pseudonym, blank) is left out: it reads as itself.
 */
export async function authorNames(
  refs: Iterable<string>,
): Promise<Map<string, string>> {
  const distinct = [...new Set(refs)].filter(Boolean);
  if (!distinct.length) return new Map();
  const users = await GetModel(UserModel).getBy("_id", ...distinct);
  return new Map(users.map((user) => [user._id, displayName(user)]));
}

const readAuthorNames = batchedRead(authorNames);

/**
 * The name one stored author reference reads as; the rows of a page share one
 * read.
 */
export async function authorName(ref: string): Promise<string> {
  return (await readAuthorNames(ref)).get(ref) ?? ref;
}

interface AuthoredRow {
  updatedBy: string;
  draftUpdatedBy?: string;
  publishedBy?: string;
}

/** `row` with every author field read as a name, as the API answers it. */
export async function withAuthorNames<Row extends AuthoredRow>(
  row: Row,
): Promise<Row> {
  const names = await authorNames([
    row.updatedBy,
    row.draftUpdatedBy ?? "",
    row.publishedBy ?? "",
  ]);
  row.updatedBy = names.get(row.updatedBy) ?? row.updatedBy;
  if (row.draftUpdatedBy !== undefined)
    row.draftUpdatedBy = names.get(row.draftUpdatedBy) ?? row.draftUpdatedBy;
  if (row.publishedBy !== undefined)
    row.publishedBy = names.get(row.publishedBy) ?? row.publishedBy;
  return row;
}
