import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel, TenantModel } from "@antelopejs/interface-dms/db";
import {
  type MailingTemplate,
  type MailingTemplateVersion,
  SettingsModel,
  TemplateModel,
  TemplateVersionModel,
} from "../db";
import { isText } from "../validation/guards";
import { parseJsonObject } from "../validation/json";
import { DECLARATION_AUTHOR, displayName } from "./authors";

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

async function rewriteAuthors(tenantId: string): Promise<void> {
  const templates = GetModel(TemplateModel, tenantId);
  const versions = GetModel(TemplateVersionModel, tenantId);
  const stored = storedAuthors(
    await templates.getAll(),
    await versions.getAll(),
  );
  stored.delete(DECLARATION_AUTHOR);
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

/**
 * Rewrites, in one workspace, the template authors stored as a name or an
 * e-mail into the user id of the one member or platform owner they name. A
 * value that is already a user id, names nobody or names several people
 * stays, as does the label of a declaration. A workspace is converted once,
 * with the names its members have then.
 */
export async function adoptMemberAuthors(tenantId: string): Promise<void> {
  const settings = GetModel(SettingsModel, tenantId);
  const stored = await settings.get(tenantId);
  if (stored?.areAuthorsAdopted) return;
  await rewriteAuthors(tenantId);
  if (stored) await settings.update(tenantId, { areAuthorsAdopted: true });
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
