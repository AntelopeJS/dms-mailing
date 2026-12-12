import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";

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

/** A declaration's author: a label no account stands behind. */
export function labelAuthor(label: string): Author {
  return { ref: label, name: label };
}

/**
 * The name each stored author reference reads as. A user id reads as that
 * user's display name; any other value (a declaration label, a name or
 * e-mail stored before authors were ids, a pseudonym, blank) reads as itself.
 */
export async function authorNames(
  refs: Iterable<string>,
): Promise<Map<string, string>> {
  const users = GetModel(UserModel);
  const distinct = [...new Set(refs)].filter(Boolean);
  const names = await Promise.all(
    distinct.map(async (ref) => {
      const user = await users.get(ref);
      return [ref, user ? displayName(user) : ref] as const;
    }),
  );
  return new Map(names);
}

/** The name one stored author reference reads as. */
export async function authorName(ref: string): Promise<string> {
  return (await authorNames([ref])).get(ref) ?? ref;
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
