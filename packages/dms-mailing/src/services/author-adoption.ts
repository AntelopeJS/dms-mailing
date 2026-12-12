import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel, TenantModel } from "@antelopejs/interface-dms/db";
import {
  type MailingTemplate,
  type MailingTemplateVersion,
  TemplateModel,
  TemplateVersionModel,
} from "../db";
import { isText } from "../validation/guards";
import { parseJsonObject } from "../validation/json";
import { displayName } from "./authors";

/** The author values a template row holds, the latest published version's included. */
function templateAuthors(template: MailingTemplate): unknown[] {
  const published = template.json_published_version
    ? parseJsonObject(template.json_published_version).publishedBy
    : undefined;
  return [
    template.updatedBy,
    template.draftUpdatedBy,
    template.publishedBy,
    published,
  ];
}

function storedAuthors(
  templates: MailingTemplate[],
  versions: MailingTemplateVersion[],
): Set<string> {
  const values = [
    ...templates.flatMap(templateAuthors),
    ...versions.map((version) => version.publishedBy),
  ];
  return new Set(values.filter(isText).filter(Boolean));
}

/** The workspace's members and the platform owners, each user once. */
async function candidatesOf(tenantId: string): Promise<User[]> {
  const users = GetModel(UserModel);
  const members = await GetModel(TenantMemberModel, tenantId).getAll();
  const found = await Promise.all(
    members.map((member) => users.get(member.userId)),
  );
  const candidates = new Map<string, User>();
  for (const user of [...found, ...(await users.getOwners())])
    if (user) candidates.set(user._id, user);
  return [...candidates.values()];
}

/** The one candidate `value` names by display name or e-mail, if exactly one. */
function uniqueMatch(candidates: User[], value: string): User | undefined {
  const lowered = value.toLowerCase();
  const matches = candidates.filter(
    (user) =>
      displayName(user) === value || user.email.toLowerCase() === lowered,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Rewrites, in one workspace, the template authors stored as a name or an
 * e-mail into the user id of the one member or platform owner they name. A
 * value that is already a user id, names nobody or names several people
 * stays. A repeated run finds nothing left to change.
 */
export async function adoptMemberAuthors(tenantId: string): Promise<void> {
  const templates = GetModel(TemplateModel, tenantId);
  const versions = GetModel(TemplateVersionModel, tenantId);
  const stored = storedAuthors(
    await templates.getAll(),
    await versions.getAll(),
  );
  if (stored.size === 0) return;
  const candidates = await candidatesOf(tenantId);
  const users = GetModel(UserModel);
  for (const value of stored) {
    if (await users.get(value)) continue;
    const user = uniqueMatch(candidates, value);
    if (!user) continue;
    await templates.replaceAuthor(value, user._id);
    await versions.replaceAuthor(value, user._id);
  }
}

/** Adopts the authors of every workspace; one workspace failing never stops the others. */
export async function adoptAllMemberAuthors(): Promise<void> {
  const tenants = await GetModel(TenantModel).getAll();
  for (const tenant of tenants) {
    try {
      await adoptMemberAuthors(tenant._id);
    } catch (error) {
      Logging.Error(
        `Adopting the template authors of workspace ${tenant._id} failed:`,
        error,
      );
    }
  }
}
