import { expect } from "chai";
import { z } from "zod";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { afterDelete } from "../../data/templates-table";
import { TemplateModel } from "../../db";
import { declareIn } from "../helpers/automation";
import { checkedRow, parsedBody } from "../helpers/checked";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";

const HTTP_OK = 200;

/**
 * Live templates in the order they are created, last edited before those of
 * any other test. Their edit order is neither that order nor its reverse.
 */
const EDITS = [
  { slug: "order-edited-last", updatedAt: new Date("2000-03-01") },
  { slug: "order-edited-first", updatedAt: new Date("2000-01-01") },
  { slug: "order-edited-second", updatedAt: new Date("2000-02-01") },
];
const OLDEST_EDITS = ["order-edited-first", "order-edited-second"];

const selectSchema = z.object({
  results: z.array(z.object({ slug: z.string() })),
});

const feedSchema = z.object({
  items: z.array(z.object({ id: z.string(), params: z.unknown().optional() })),
});

const moreNamesSchema = z.object({
  names: z.object({ params: z.object({ names: z.string() }) }),
});

async function ownerClient() {
  const session = await ensureOwnerSession();
  return authorizedClient(session.accessToken);
}

describe("[integration] template read order", () => {
  const ids: string[] = [];

  before(async () => {
    const templates = GetModel(TemplateModel, DEFAULT_TENANT_ID);
    for (const { slug, updatedAt } of EDITS) {
      await declareIn(slug, DEFAULT_TENANT_ID, { en: slug });
      const { _id } = checkedRow(await templates.getBySlug(slug));
      await templates.table.get(_id).update({ updatedAt }).run();
      ids.push(_id);
    }
  });

  after(async () => {
    const templates = GetModel(TemplateModel, DEFAULT_TENANT_ID);
    for (const id of ids) await templates.delete(id);
    await afterDelete(DEFAULT_TENANT_ID, ids)();
  });

  it("names the templates edited longest ago first in an attention item", async () => {
    const client = await ownerClient();
    const answer = await client.get("/api/mailing/metrics/attention");
    expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
    const unused = parsedBody(answer, feedSchema).items.find(
      (item) => item.id === "unused-live",
    );
    const { names } = moreNamesSchema.parse(checkedRow(unused).params);
    expect(names.params.names).to.equal(OLDEST_EDITS.join(", "));
  });

  it("fills a cut template picker with the templates edited longest ago", async () => {
    const client = await ownerClient();
    const answer = await client.get(
      "/api/mailing/tables/templates/select?limit=2",
    );
    expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
    const slugs = parsedBody(answer, selectSchema).results.map(
      (row) => row.slug,
    );
    expect(slugs).to.deep.equal(OLDEST_EDITS);
  });
});
