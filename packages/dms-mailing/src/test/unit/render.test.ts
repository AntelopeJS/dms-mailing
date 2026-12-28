import { mock } from "node:test";
import { Logging } from "@antelopejs/interface-core/logging";
import { expect } from "chai";
import { setConfig } from "../../config";
import { renderEmailHtml } from "../../services/render";
import type { ResolvedEmail } from "../../types";

const EMAIL: ResolvedEmail = {
  subject: "S",
  preheader: "",
  blocks: [
    { id: "h", type: "heading", text: "Hello", align: "left", size: 23 },
  ],
  missing: [],
  hiddenBlockIds: [],
};

describe("[unit] services/render", () => {
  it("uses the fallback renderer when the DMS html-render chain is disabled", async () => {
    setConfig({ useHtmlRender: false });
    const html = await renderEmailHtml(EMAIL, "en");
    expect(html).to.include("<title>S</title>");
    expect(html).to.include("Hello");
  });

  it("logs an outage of the DMS renderer once, then its end, and nothing for the renders that fail after it", async () => {
    const answers: (() => Promise<Response>)[] = [];
    const down = () => Promise.reject(new Error("renderer down"));
    const up = async () => Response.json({ html: "<p>drawn</p>" });
    const late = Promise.withResolvers<Response>();
    const request = mock.method(globalThis, "fetch", () =>
      (answers.shift() ?? up)(),
    );
    const warn = mock.method(Logging, "Warn", () => undefined);
    setConfig({ useHtmlRender: true });
    try {
      const hang = () => late.promise;
      answers.push(hang, down, down, hang);
      const stragglers = [renderEmailHtml(EMAIL, "en")];
      await renderEmailHtml(EMAIL, "en");
      await renderEmailHtml(EMAIL, "en");
      stragglers.push(renderEmailHtml(EMAIL, "en"));
      expect(await renderEmailHtml(EMAIL, "en")).to.equal("<p>drawn</p>");
      late.reject(new Error("timed out"));
      for (const html of await Promise.all(stragglers)) {
        expect(html).to.include("Hello");
      }
      await renderEmailHtml(EMAIL, "en");
      const lines = warn.mock.calls.map((call) => String(call.arguments[0]));
      expect(lines).to.have.length(2);
      expect(lines[0]).to.include("renderer down");
      expect(lines[1]).to.include("answers again").and.include("fallback: 2");
    } finally {
      setConfig({ useHtmlRender: false });
      warn.mock.restore();
      request.mock.restore();
    }
  });
});
