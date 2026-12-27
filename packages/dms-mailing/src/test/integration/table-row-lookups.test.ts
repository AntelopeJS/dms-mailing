import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { z } from "zod";
import { SendModel, SuppressionModel, TemplateModel } from "../../db";
import { blankContent, blankFields } from "../../services/templates";
import type { TemplateStatus } from "../../types";
import { checkedRow, parsedBody } from "../helpers/checked";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession, OWNER_CREDENTIALS } from "../helpers/owner";
import { releasedSuppressionIdOf, sendRow } from "../helpers/rows";

const TABLES = "/api/mailing/tables";
const STAMP = `row-lookup-${Date.now()}`;

const sendsSchema = z.object({
  results: z.array(
    z.object({ _id: z.string(), isRecipientSuppressed: z.boolean() }),
  ),
});
const templatesSchema = z.object({
  results: z.array(
    z.object({
      slug: z.string(),
      updatedBy: z.string(),
      hasSends: z.boolean(),
    }),
  ),
});

describe("[integration] what a table looks up for each row of a page", () => {
  it("offers the suppression list on the problems of a listed address only", async () => {
    const api = authorizedClient((await ensureOwnerSession()).accessToken);
    const listed = `Listed@${STAMP}.test`;
    const free = `free@${STAMP}.test`;
    const listedBefore = `before@${STAMP}.test`;
    const suppressions = GetModel(SuppressionModel, DEFAULT_TENANT_ID);
    await suppressions.add(DEFAULT_TENANT_ID, {
      email: listed,
      reason: "manual",
    });
    await suppressions.insert({
      _id: releasedSuppressionIdOf(listedBefore),
      email: listedBefore,
      reason: "manual",
    });
    const sends = [
      { recipientEmail: listed, stage: "problem" },
      { recipientEmail: free, stage: "problem" },
      { recipientEmail: listed.toLowerCase(), stage: "problem" },
      { recipientEmail: listed, stage: "delivered" },
      { recipientEmail: listedBefore, stage: "problem" },
      { recipientEmail: `Full Text <${listed}>`, stage: "problem" },
    ] as const;
    await GetModel(SendModel, DEFAULT_TENANT_ID)
      .table.insert(
        sends.map((send, index) =>
          sendRow({ ...send, _id: `${STAMP}-${index}`, createdAt: new Date() }),
        ),
      )
      .run();
    const list = await api.get(`${TABLES}/sends/list?limit=50&search=${STAMP}`);
    const shown = parsedBody(list, sendsSchema).results.map(
      (row) => [row._id, row.isRecipientSuppressed] as const,
    );
    expect(Object.fromEntries(shown)).to.deep.equal({
      [`${STAMP}-0`]: true,
      [`${STAMP}-1`]: false,
      [`${STAMP}-2`]: true,
      [`${STAMP}-3`]: false,
      [`${STAMP}-4`]: true,
      [`${STAMP}-5`]: true,
    });
    const detail = await api.get(`/api/mailing/sends/${STAMP}-5`);
    expect(detail.data.suppression).to.include({ reason: "manual" });
  });

  it("names each template's own author and tells which archived ones were sent", async () => {
    const api = authorizedClient((await ensureOwnerSession()).accessToken);
    const owner = checkedRow(
      await GetModel(UserModel).getByEmail(OWNER_CREDENTIALS.email),
    );
    const templates = GetModel(TemplateModel, DEFAULT_TENANT_ID);
    const insert = (name: string, status: TemplateStatus, updatedBy: string) =>
      templates.insertFields({
        ...blankFields(blankContent("en")),
        slug: `${STAMP}-${name}`,
        name: { en: `${STAMP} ${name}` },
        status,
        updatedBy,
      });
    await insert("by-member", "draft", owner._id);
    await insert("by-code", "archived", "Billing module");
    await insert("sent", "archived", owner._id);
    await insert("unsigned", "draft", "");
    await GetModel(SendModel, DEFAULT_TENANT_ID)
      .table.insert(
        sendRow({ _id: `${STAMP}-sent`, templateSlug: `${STAMP}-sent` }),
      )
      .run();
    const list = await api.get(
      `${TABLES}/templates/list?limit=50&search=${STAMP}`,
    );
    const shown = parsedBody(list, templatesSchema).results.map(
      ({ slug, updatedBy, hasSends }) =>
        [slug.slice(STAMP.length + 1), { updatedBy, hasSends }] as const,
    );
    const ownerName = owner.name || owner.email;
    expect(Object.fromEntries(shown)).to.deep.equal({
      "by-member": { updatedBy: ownerName, hasSends: false },
      "by-code": { updatedBy: "Billing module", hasSends: false },
      sent: { updatedBy: ownerName, hasSends: true },
      unsigned: { updatedBy: "", hasSends: false },
    });
  });
});
