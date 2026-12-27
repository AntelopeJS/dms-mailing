import { expect } from "chai";
import type { AxiosInstance } from "axios";
import { z } from "zod";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";

const HTTP_OK = 200;
const HTTP_CONFLICT = 409;
const SETTINGS = "/api/mailing/settings";
const ROUNDS = 10;
const OTHER_SECRET = "s".repeat(48);

const WHOLESALE = {
  id: "stale-wholesale",
  label: { en: "Wholesale" },
  icon: "i-ph-truck",
};
const PRESS = {
  id: "stale-press",
  label: { en: "Press" },
  icon: "i-ph-newspaper",
};

const pageSchema = z.object({
  senderName: z.string(),
  webhookSecret: z.string(),
  categories: z.array(z.object({ id: z.string() }).passthrough()),
});

type SettingsPage = z.infer<typeof pageSchema>;

/** The settings as a page that loads them now holds them. */
async function openPage(client: AxiosInstance): Promise<SettingsPage> {
  return pageSchema.parse((await client.get(SETTINGS)).data);
}

const idsOf = ({ categories }: SettingsPage): string[] =>
  categories.map(({ id }) => id);

describe("[integration] a settings save made from an old category list", () => {
  let client: AxiosInstance;
  let ids: string[] = [];

  before(async () => {
    client = authorizedClient((await ensureOwnerSession()).accessToken);
    ids = idsOf(await openPage(client));
  });

  afterEach(async () => {
    const { categories } = await openPage(client);
    const restored = await client.put(SETTINGS, {
      categories: categories.filter(({ id }) => ids.includes(id)),
      senderName: null,
    });
    expect(restored.status, JSON.stringify(restored.data)).to.equal(HTTP_OK);
  });

  it("is refused whole, naming the field, and goes through from the list as it is now", async () => {
    const oldPage = await openPage(client);
    const added = await client.put(SETTINGS, {
      categories: [...oldPage.categories, WHOLESALE],
    });
    expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
    const stored = await openPage(client);

    const refused = await client.put(SETTINGS, {
      senderName: "From the old page",
      webhookSecret: OTHER_SECRET,
      categories: [...oldPage.categories, PRESS],
    });

    expect(refused.status, JSON.stringify(refused.data)).to.equal(
      HTTP_CONFLICT,
    );
    expect(refused.data).to.deep.equal({
      field: "categories",
      message: "$dms_mailing.errors.categories_conflict",
    });
    expect(await openPage(client)).to.deep.equal(stored);

    const again = await client.put(SETTINGS, {
      categories: [...stored.categories, PRESS],
    });
    expect(again.status, JSON.stringify(again.data)).to.equal(HTTP_OK);
    expect(idsOf(await openPage(client))).to.deep.equal([
      ...ids,
      WHOLESALE.id,
      PRESS.id,
    ]);
  });

  it("goes through when it does not touch the categories, and answers the list as it is now", async () => {
    const oldPage = await openPage(client);
    await client.put(SETTINGS, {
      categories: [...oldPage.categories, WHOLESALE],
    });

    const saved = await client.put(SETTINGS, { senderName: "Acme" });

    expect(saved.status, JSON.stringify(saved.data)).to.equal(HTTP_OK);
    const next = await client.put(SETTINGS, {
      categories: [...pageSchema.parse(saved.data).categories, PRESS],
    });
    expect(next.status, JSON.stringify(next.data)).to.equal(HTTP_OK);
    const page = await openPage(client);
    expect(page.senderName).to.equal("Acme");
    expect(idsOf(page)).to.deep.equal([...ids, WHOLESALE.id, PRESS.id]);
  });

  it("lets one of two saves that meet through, never both", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { categories } = await openPage(client);
      const kept = categories.filter(({ id }) => ids.includes(id));
      const answers = await Promise.all(
        [WHOLESALE, PRESS].map((category) =>
          client.put(SETTINGS, {
            categories: [
              ...kept,
              { ...category, id: `${category.id}-${round}` },
            ],
          }),
        ),
      );
      expect(answers.map(({ status }) => status)).to.have.members([
        HTTP_OK,
        HTTP_CONFLICT,
      ]);
    }
  });
});
