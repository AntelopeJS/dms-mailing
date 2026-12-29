import { check, EMAIL_LOGO, mailing } from "../../mailing.mjs";
import { paragraph, partsOf } from "./api-kit.mjs";
import { openDraft } from "./editor-flows.mjs";

/** @typedef {import("../../mailing.mjs").Ctx} Ctx */

const CANVAS_IMAGES = 'main img[alt=""]';

/** A logo block with the options the editor's palette gives a new one. */
const LOGO_BLOCK = { id: "logo", type: "logo", format: "full", variant: "auto", align: "center", width: "auto", visibleIf: null };

/**
 * Saves a draft, opens the template in the editor, and sends a test e-mail of it.
 *
 * @param {Ctx} ctx The journey
 * @param {string} slug The template's slug
 * @param {Record<string, unknown>[]} blocks The English blocks
 * @returns {Promise<{ sources: string[], html: string, status: number, body: unknown }>} The canvas images' sources and the test e-mail
 */
async function openAndSend(ctx, slug, blocks) {
  const { id, tab } = await openDraft(ctx, slug, { subject: "Logo", blocks });
  const images = tab.page.locator(CANVAS_IMAGES);
  await tab.page.locator("main").getByText("Hello").first().waitFor({ state: "attached", timeout: 15_000 }).catch(() => undefined);
  await images.first().waitFor({ state: "attached", timeout: blocks.some((entry) => entry.type === "logo") ? 15_000 : 2_000 }).catch(() => undefined);
  const sources = await images.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("src") ?? ""));
  const recipient = ctx.email(slug);
  const sent = await mailing(ctx, "send a test", "POST", `/templates/${id}/test-send`, { body: { to: [recipient] } });
  const arrived = await ctx.mail((message) => message.to.some((address) => address.includes(recipient)));
  const html = arrived.match ? (partsOf(arrived.match).parts.find((part) => part.type === "text/html")?.text ?? "") : "";
  return { sources, html, status: sent.status, body: sent.body };
}

export const journeys = [
  {
    id: "a-blank-template-draws-no-logo-in-the-canvas-or-the-sent-e-mail",
    title: "with branding.logo.email.light a public PNG next to the default SVG logo, a template whose blocks hold no logo block draws no logo in the editor canvas and none in its test send: the design system's logo is no longer injected",
    entryPoint: "/modules/mailing/templates/<id>, POST /api/mailing/templates/:id/test-send",
    async run(/** @type {Ctx} */ ctx) {
      const opened = await openAndSend(ctx, "branding-blank", [paragraph("p", "Hello")]);
      await ctx.verify("the canvas and the e-mail carry no logo", [
        check("the canvas draws no image", opened.sources.length === 0, opened.sources),
        check("the test send is accepted", opened.status === 200, opened.body),
        check("the e-mail arrived with the paragraph", opened.html.includes("Hello"), opened.html || "no HTML part"),
        check("its HTML draws no image and not the e-mail PNG", !opened.html.includes("<img") && !opened.html.includes(EMAIL_LOGO), opened.html.match(/<img[^>]*>/)?.[0] ?? "no img"),
      ]);
    },
  },
  {
    id: "a-logo-block-draws-the-e-mail-logo-in-the-canvas-and-the-sent-e-mail",
    title: "with branding.logo.email.light a public PNG next to the default SVG logo, a logo block (full, auto, centred) draws that PNG in the editor canvas where it sits, and a test send of the template carries the same URL",
    entryPoint: "/modules/mailing/templates/<id>, POST /api/mailing/templates/:id/test-send",
    async run(/** @type {Ctx} */ ctx) {
      const opened = await openAndSend(ctx, "branding-logo", [LOGO_BLOCK, paragraph("p", "Hello")]);
      await ctx.verify("the canvas and the e-mail carry the e-mail logo", [
        check("the canvas draws one image, the e-mail PNG", opened.sources.length === 1 && opened.sources[0] === EMAIL_LOGO, opened.sources),
        check("the test send is accepted", opened.status === 200, opened.body),
        check("its HTML draws the e-mail PNG", opened.html.includes(`src="${EMAIL_LOGO}"`), opened.html.match(/<img[^>]*>/)?.[0] ?? "no img"),
      ]);
    },
  },
];
