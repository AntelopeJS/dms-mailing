import { expect } from "chai";
import { type EmailPalette, renderFallbackHtml } from "../../../engine";
import { emailPaletteOf } from "../../../services/email-palette";
import type { ResolvedEmail } from "../../../types";

const PALETTE = emailPaletteOf();

const EMAIL: ResolvedEmail = {
  subject: "Hello",
  preheader: "Pre",
  missing: [],
  hiddenBlockIds: [],
  blocks: [
    { id: "h", type: "heading", text: "Hi <Sofie>", align: "left", size: 23 },
    {
      id: "b",
      type: "button",
      text: "Go",
      href: "https://x.test/?a=1&b=2",
      align: "center",
    },
    { id: "l", type: "list", rows: [{ label: "Chair", value: "64" }] },
    {
      id: "f",
      type: "footer",
      text: "Antelope",
      unsubscribeLabel: "Unsub",
      preferencesLabel: "Prefs",
      unsubscribeUrl: "https://u",
      preferencesUrl: "",
    },
  ],
};

describe("[unit] engine/fallback-html", () => {
  const html = renderFallbackHtml(EMAIL, "en", PALETTE);
  it("produces a full document with the subject as title and escaped content", () => {
    expect(html).to.match(/^<!DOCTYPE html>/);
    expect(html).to.include("<title>Hello</title>");
    expect(html).to.include("Hi &lt;Sofie&gt;");
    expect(html).to.include('href="https://x.test/?a=1&amp;b=2"');
  });
  it("renders list rows and only the footer links that have a url", () => {
    expect(html).to.include("Chair");
    expect(html).to.include('href="https://u"');
    expect(html).to.not.include("Prefs");
  });
});

const withHref = (href: string): ResolvedEmail => ({
  subject: "S",
  preheader: "P",
  missing: [],
  hiddenBlockIds: [],
  blocks: [{ id: "b", type: "button", text: "Go", href, align: "left" }],
});

describe("[unit] engine/fallback-html link schemes", () => {
  it("keeps the schemes an e-mail legitimately uses", () => {
    for (const href of [
      "https://x.test/a?b=1",
      "http://x.test",
      "mailto:a@b.test",
      "\thttps://x.test/tab\n",
      "/relative/path",
      "/a:b",
      "{{order.trackUrl}}",
    ]) {
      expect(renderFallbackHtml(withHref(href), "en", PALETTE)).to.contain(
        "href=",
      );
      expect(renderFallbackHtml(withHref(href), "en", PALETTE)).to.not.contain(
        'href="#"',
      );
    }
  });

  it("leaves out a button whose link is empty, as the plain-text part does", () => {
    const html = renderFallbackHtml(withHref(""), "en", PALETTE);
    expect(html).to.not.contain("<a ");
    expect(html).to.not.contain(">Go<");
  });

  it("neutralises a scheme that carries code", () => {
    for (const href of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      " javascript:alert(1)",
      "java\tscript:alert(1)",
      "java\r\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      "\u0000\u001f \tdata:text/html,x",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox",
    ]) {
      expect(renderFallbackHtml(withHref(href), "en", PALETTE)).to.contain(
        'href="#"',
      );
      expect(renderFallbackHtml(withHref(href), "en", PALETTE)).to.not.contain(
        "alert",
      );
    }
  });
});

describe("[unit] engine/fallback-html layout", () => {
  const email: ResolvedEmail = {
    subject: "S",
    preheader: "",
    missing: [],
    hiddenBlockIds: [],
    blocks: [
      {
        id: "f",
        type: "footer",
        text: "Antelope\nBrussels",
        unsubscribeLabel: "Unsub",
        preferencesLabel: "Prefs",
        unsubscribeUrl: "",
        preferencesUrl: "",
      },
      {
        id: "p",
        type: "paragraph",
        text: "Line one\nLine <two>",
        align: "left",
      },
    ],
  };
  const html = renderFallbackHtml(email, "en", PALETTE);

  it("keeps the line breaks typed in a text block", () => {
    expect(html).to.include("Line one<br>Line &lt;two&gt;");
    expect(html).to.include("Antelope<br>Brussels");
  });

  it("wraps long words instead of widening the e-mail", () => {
    expect(html).to.match(/<p style="[^"]*overflow-wrap:anywhere/);
  });

  it("draws the footer last, without a dangling link line", () => {
    expect(html.indexOf("Line one")).to.be.lessThan(html.indexOf("Antelope"));
    expect(html).to.not.include("Brussels<br>");
    expect(html).to.not.include("Unsub");
  });
});

describe("[unit] engine/fallback-html robustness", () => {
  const bareFooter: ResolvedEmail = {
    subject: "S",
    preheader: "",
    missing: [],
    hiddenBlockIds: [],
    blocks: [
      { id: "p", type: "paragraph", text: "Body", align: "left" },
      {
        id: "f",
        type: "footer",
        text: "",
        unsubscribeLabel: "Unsub",
        preferencesLabel: "",
        unsubscribeUrl: "",
        preferencesUrl: "",
      },
    ],
  };
  const html = renderFallbackHtml(bareFooter, "en", PALETTE);

  it("declares a mobile viewport", () => {
    expect(html).to.include(
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
    );
  });

  it("draws no divider for a footer with neither text nor link", () => {
    expect(html).to.not.include("<hr");
  });
});

describe("[unit] engine/fallback-html colors", () => {
  const palette: EmailPalette = {
    page: "#000001",
    card: "#000002",
    heading: "#000003",
    text: "#000004",
    surface: "#000005",
    border: "#000006",
    action: "#000007",
    actionInk: "#000008",
    footer: "#000009",
  };
  const html = renderFallbackHtml(
    {
      ...EMAIL,
      blocks: [
        ...EMAIL.blocks,
        { id: "c", type: "code", text: "482913" },
        { id: "d", type: "divider" },
        { id: "p", type: "paragraph", text: "Body", align: "left" },
      ],
    },
    "en",
    palette,
  );

  it("draws every color from the palette: a color written in the renderer fails it", () => {
    const colors = new Set(html.match(/#[\da-f]{6}\b/giu));
    expect([...colors].sort((a, b) => a.localeCompare(b))).to.deep.equal(
      Object.values(palette).sort((a, b) => a.localeCompare(b)),
    );
  });

  it("fills the button with the action and its ink: a near-black button fails it", () => {
    expect(html).to.include("background:#000007;color:#000008");
  });

  it("gives the footer text and links the footer color: a grey of its own fails it", () => {
    expect(html).to.match(/<p style="[^"]*color:#000009;text-align:center/);
    expect(html).to.include('style="color:#000009;text-decoration:underline"');
  });
});

describe("[unit] engine/fallback-html logo", () => {
  const withLogo: ResolvedEmail = {
    ...EMAIL,
    blocks: [
      {
        id: "logo",
        type: "logo",
        format: "full",
        variant: "auto",
        align: "center",
        width: "auto",
      },
      ...EMAIL.blocks,
    ],
  };

  it("draws no image for a logo block: it cannot know the design system's logo, so a broken image fails it", () => {
    const html = renderFallbackHtml(withLogo, "en", PALETTE);
    expect(html).to.not.include("<img");
    expect(html).to.equal(renderFallbackHtml(EMAIL, "en", PALETTE));
  });
});
