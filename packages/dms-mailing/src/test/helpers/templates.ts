import { expect } from "chai";
import { checkedNumber, checkedText } from "./checked";
import type { Client } from "./http";

const HTTP_OK = 200;
const TABLE = "/api/mailing/tables/templates";
const TEMPLATES = "/api/mailing/templates";

export async function createTemplate(
  client: Client,
  slug: string,
): Promise<string> {
  const created = await client.post(`${TABLE}/new`, {
    slug,
    name: slug,
    category: "orders",
  });
  expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  return checkedText.parse(created.data._id);
}

export function withSubject(subject: string, revision?: number) {
  return {
    content: {
      locales: { en: { subject, preheader: "", blocks: [] } },
    },
    revision,
  };
}

export async function revisionOf(client: Client, id: string): Promise<number> {
  const content = await client.get(`${TEMPLATES}/${id}/content`);
  return checkedNumber.parse(content.data.revision);
}

export async function liveTemplate(
  client: Client,
  slug: string,
  subject = "Published",
): Promise<string> {
  const id = await createTemplate(client, slug);
  const saved = await client.post(
    `${TEMPLATES}/${id}/content`,
    withSubject(subject),
  );
  expect(saved.status, JSON.stringify(saved.data)).to.equal(HTTP_OK);
  const published = await client.post(`${TEMPLATES}/${id}/publish`, {});
  expect(published.status, JSON.stringify(published.data)).to.equal(HTTP_OK);
  return id;
}
