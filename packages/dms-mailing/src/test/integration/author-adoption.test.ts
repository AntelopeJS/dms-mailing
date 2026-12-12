import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { TemplateModel, TemplateVersionModel } from "../../db";
import { pseudonymOf } from "../../hooks/user-deletion";
import { adoptMemberAuthors } from "../../services/author-adoption";
import { checkedRow } from "../helpers/checked";

const SYSTEM = "system";

async function addMember(tenantId: string, name: string, email: string) {
  const [id] = await GetModel(UserModel).insert({
    email,
    name,
    language: "en",
    isValidated: true,
    owner: false,
  });
  await GetModel(TenantMemberModel, tenantId).insert({
    userId: id,
    roleIds: [],
    isTenantOwner: false,
    joinedAt: new Date(),
    invitedBy: null,
  });
  return { id: id ?? "", name, email };
}

function checkedId(id: string | undefined): string {
  return checkedRow(id);
}

function versionFields(templateId: string, publishedBy: string) {
  return {
    templateId,
    version: 1,
    json_content: "{}",
    json_variables: "[]",
    locales: "en",
    publishedAt: new Date(),
    publishedBy,
    json_changes: "[]",
  };
}

describe("[integration] template author adoption", () => {
  it("rewrites a name or e-mail naming one member to their id, and leaves a shared name, a label and a pseudonym alone, on every run", async () => {
    const tenantId = randomUUID();
    const stamp = randomUUID();
    const ana = await addMember(
      tenantId,
      `Ana ${stamp}`,
      `ana-${stamp}@example.test`,
    );
    const nameless = await addMember(
      tenantId,
      "",
      `Nameless-${stamp}@example.test`,
    );
    const twinName = `Twin ${stamp}`;
    await addMember(tenantId, twinName, `twin-a-${stamp}@example.test`);
    await addMember(tenantId, twinName, `twin-b-${stamp}@example.test`);
    const pseudonym = pseudonymOf(stamp);

    const templates = GetModel(TemplateModel, tenantId);
    const versions = GetModel(TemplateVersionModel, tenantId);
    const [mixed] = await templates.insertFields({
      slug: "mixed",
      updatedBy: ana.name,
      draftUpdatedBy: nameless.email.toLowerCase(),
      publishedBy: twinName,
      json_published_version: JSON.stringify({ publishedBy: ana.name }),
    });
    const [untouched] = await templates.insertFields({
      slug: "untouched",
      updatedBy: SYSTEM,
      draftUpdatedBy: pseudonym,
      publishedBy: "",
    });
    const [adoptedVersion] = await versions.insert(
      versionFields(checkedId(mixed), ana.name),
    );
    const [keptVersion] = await versions.insert(
      versionFields(checkedId(untouched), SYSTEM),
    );

    async function snapshot() {
      const first = checkedRow(await templates.get(checkedId(mixed)));
      const second = checkedRow(await templates.get(checkedId(untouched)));
      return {
        mixed: {
          updatedBy: first.updatedBy,
          draftUpdatedBy: first.draftUpdatedBy,
          publishedBy: first.publishedBy,
          latest: JSON.stringify(
            JSON.parse(first.json_published_version ?? "{}"),
          ),
        },
        untouched: {
          updatedBy: second.updatedBy,
          draftUpdatedBy: second.draftUpdatedBy,
          publishedBy: second.publishedBy,
        },
        versions: [
          checkedRow(await versions.get(checkedId(adoptedVersion))).publishedBy,
          checkedRow(await versions.get(checkedId(keptVersion))).publishedBy,
        ],
      };
    }

    await adoptMemberAuthors(tenantId);
    const adopted = await snapshot();
    expect(adopted).to.deep.equal({
      mixed: {
        updatedBy: ana.id,
        draftUpdatedBy: nameless.id,
        publishedBy: twinName,
        latest: JSON.stringify({ publishedBy: ana.id }),
      },
      untouched: {
        updatedBy: SYSTEM,
        draftUpdatedBy: pseudonym,
        publishedBy: "",
      },
      versions: [ana.id, SYSTEM],
    });

    await adoptMemberAuthors(tenantId);
    expect(await snapshot()).to.deep.equal(adopted);
  });
});
