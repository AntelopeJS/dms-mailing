import type { LocaleContent } from "@antelopejs/interface-dms-mailing";
import { expect } from "chai";
import { DeclarationError } from "../../services/declaration-error";
import { assertDeclaredContent } from "../../services/declared-content";
import type { ParsedTemplateDeclaration } from "../../validation/declarations.schema";

const SLUG = "order-ready";

function locale(
  text: string,
  overrides: Partial<LocaleContent> = {},
): LocaleContent {
  return {
    subject: "Your order is ready",
    preheader: "",
    blocks: [
      {
        id: "intro",
        type: "paragraph",
        text,
        align: "left",
        visibleIf: null,
      },
    ],
    ...overrides,
  };
}

function declared(
  overrides: Partial<ParsedTemplateDeclaration> = {},
): ParsedTemplateDeclaration {
  return {
    tenantId: "tenant",
    slug: SLUG,
    name: { en: "Order ready" },
    category: "",
    content: { locales: { en: locale("Hello {{customer.firstName}}") } },
    variables: [{ path: "customer.firstName", type: "string", required: true }],
    testData: {},
    ...overrides,
  };
}

function refusalOf(
  declaration: ParsedTemplateDeclaration,
  locales: readonly string[] | null = [],
): DeclarationError {
  try {
    assertDeclaredContent(declaration, locales);
  } catch (error) {
    if (error instanceof DeclarationError) return error;
    throw error;
  }
  throw new Error("the declaration was accepted");
}

describe("[unit] services/declared-content", () => {
  it("accepts a template with every configured locale, no emoji and only declared variables", () => {
    const content = {
      locales: {
        en: locale("Hello {{customer.firstName}}"),
        fr: locale("Bonjour {{customer.firstName}}"),
      },
    };
    expect(() =>
      assertDeclaredContent(declared({ content }), ["en", "fr"]),
    ).not.to.throw();
  });

  it("names the slug and the locales a configured list misses", () => {
    const error = refusalOf(declared(), ["en", "fr", "de"]);
    expect(error.code).to.equal("missing_locale");
    expect(error.message).to.include(`"${SLUG}"`);
    expect(error.message).to.include("fr, de");
    expect(error.message).not.to.match(/\ben,/);
  });

  it("requires no locale when none is configured", () => {
    expect(() => assertDeclaredContent(declared(), [])).not.to.throw();
  });
});

describe("[unit] services/declared-content emoji", () => {
  it("names the emoji and the locale it sits in", () => {
    const content = {
      locales: {
        en: locale("Hello {{customer.firstName}}"),
        fr: locale("Bonjour {{customer.firstName}} 🎉"),
      },
    };
    const error = refusalOf(declared({ content }));
    expect(error.code).to.equal("emoji");
    expect(error.message).to.include(`"${SLUG}"`);
    expect(error.message).to.include("fr");
    expect(error.message).to.include("🎉");
  });

  it("finds an emoji in the subject and in a name", () => {
    const inSubject = declared({
      content: {
        locales: {
          en: locale("Hello {{customer.firstName}}", { subject: "Ready ✅" }),
        },
      },
    });
    expect(refusalOf(inSubject).message).to.include("✅");
    const inName = refusalOf(declared({ name: { en: "Order ready 🚀" } }));
    expect(inName.code).to.equal("emoji");
    expect(inName.message).to.include("name");
    expect(inName.message).to.include("🚀");
  });

  it("finds an emoji written with a variation selector or as a keycap", () => {
    for (const emoji of ["❤️", "1️⃣"]) {
      const error = refusalOf(declared({ name: { en: `Order ${emoji}` } }));
      expect(error.code, emoji).to.equal("emoji");
    }
  });

  it("finds a pictograph that renders as text by default, without a variation selector", () => {
    for (const emoji of ["✔", "❤", "☀", "⚠"]) {
      const error = refusalOf(declared({ name: { en: `Order ${emoji}` } }));
      expect(error.code, emoji).to.equal("emoji");
    }
  });

  it("names a flag or a keycap whole, not its first code point", () => {
    for (const emoji of ["🇫🇷", "#️⃣"]) {
      const error = refusalOf(declared({ name: { en: `Sale ${emoji}` } }));
      expect(error.message, emoji).to.match(new RegExp(`: ${emoji}$`, "u"));
    }
  });

  it("finds ©, ® and ™ written in their emoji form", () => {
    for (const emoji of ["©\uFE0F", "®\uFE0F", "™\uFE0F"]) {
      const error = refusalOf(declared({ name: { en: `Acme ${emoji}` } }));
      expect(error.code, emoji).to.equal("emoji");
      expect(error.message, emoji).to.match(new RegExp(`: ${emoji}$`, "u"));
    }
  });

  it("refuses a module config without a locales list", () => {
    const error = refusalOf(declared(), null);
    expect(error.code).to.equal("missing_locale");
  });

  it("lets ©, ® and ™ through as text", () => {
    const content = {
      locales: {
        en: locale("Hello {{customer.firstName}}", {
          blocks: [
            {
              id: "footer",
              type: "footer",
              text: "© 2026 Acme® — Acme™ is a trademark",
              unsubscribeLabel: "",
              preferencesLabel: "",
              visibleIf: null,
            },
          ],
        }),
      },
    };
    expect(() =>
      assertDeclaredContent(declared({ content }), []),
    ).not.to.throw();
  });
});

describe("[unit] services/declared-content variables", () => {
  it("names the variables a template uses without declaring them", () => {
    const content = {
      locales: {
        en: locale("Hello {{customer.firstName}}, order {{order.number}}"),
      },
    };
    const error = refusalOf(declared({ content }));
    expect(error.code).to.equal("undeclared_variable");
    expect(error.message).to.include(`"${SLUG}"`);
    expect(error.message).to.include("order.number");
    expect(error.message).not.to.include("customer.firstName");
  });

  it("counts a path as declared when a declared path is its ancestor", () => {
    const content = {
      locales: {
        en: locale("Order {{order.number}} for {{order.customer.name}}"),
      },
    };
    const variables = [
      { path: "order", type: "string" as const, required: true },
    ];
    expect(() =>
      assertDeclaredContent(declared({ content, variables }), []),
    ).not.to.throw();
  });

  it("does not count a longer name as covered by a declared prefix of it", () => {
    const content = { locales: { en: locale("Order {{orders.number}}") } };
    const variables = [
      { path: "order", type: "string" as const, required: true },
    ];
    expect(refusalOf(declared({ content, variables })).message).to.include(
      "orders.number",
    );
  });

  it("counts a declared list path, written with its [] suffix, as declared", () => {
    const content = {
      locales: {
        en: locale("Hello", {
          blocks: [
            {
              id: "lines",
              type: "list",
              source: "items[]",
              labelPath: "name",
              valuePath: "value",
              visibleIf: null,
            },
          ],
        }),
      },
    };
    const variables = [
      { path: "items[]", type: "array" as const, required: true },
    ];
    expect(() =>
      assertDeclaredContent(declared({ content, variables }), []),
    ).not.to.throw();
  });

  it("reads a list token of a subject or a preheader as it reads a paragraph's", () => {
    const variables = [
      { path: "order.lines[]", type: "array" as const, required: true },
    ];
    const subject = locale("Your {{order.lines[]}}");
    const preheader = locale("Hello", { preheader: "Your {{order.lines[]}}" });
    for (const en of [subject, preheader]) {
      const content = { locales: { en } };
      expect(() =>
        assertDeclaredContent(declared({ content, variables }), []),
      ).not.to.throw();
      expect(
        refusalOf(declared({ content, variables: [] })).message,
      ).to.include("order.lines");
    }
  });

  it("lets the system paths through without a declaration", () => {
    const content = {
      locales: {
        en: locale("Hello", {
          blocks: [
            {
              id: "button",
              type: "button",
              text: "Leave",
              href: "{{unsubscribeUrl}}",
              align: "left",
              visibleIf: null,
            },
          ],
        }),
      },
    };
    expect(() =>
      assertDeclaredContent(declared({ content, variables: [] }), []),
    ).not.to.throw();
  });

  it("keeps the empty-content and blank-subject refusals, with the slug", () => {
    const none = refusalOf(declared({ content: { locales: {} } }));
    expect(none.code).to.equal("nothing_to_publish");
    expect(none.message).to.equal(`Template "${SLUG}" declares no locale`);
    const blank = refusalOf(
      declared({
        content: {
          locales: {
            en: locale("Hello {{customer.firstName}}", { subject: " " }),
          },
        },
      }),
    );
    expect(blank.code).to.equal("empty_subject");
    expect(blank.message).to.equal(`Template "${SLUG}" has no subject in: en`);
  });
});

describe("[unit] services/declared-content variable places", () => {
  it("reads every locale and every place a path sits, not only the first locale's text", () => {
    const cases: [string, LocaleContent][] = [
      ["fr.only", locale("Bonjour {{fr.only}}")],
      ["pre.header", locale("Hello", { preheader: "{{pre.header}}" })],
      [
        "user.vip",
        locale("Hello", {
          blocks: [
            {
              id: "vip",
              type: "if",
              condition: { path: "user.vip", operator: "truthy", value: "" },
              children: locale("Thanks").blocks,
              elseChildren: null,
              visibleIf: null,
            },
          ],
        }),
      ],
      [
        "flag",
        locale("Hello", {
          blocks: [
            {
              id: "shown",
              type: "paragraph",
              text: "Hello",
              align: "left",
              visibleIf: { path: "flag", operator: "truthy", value: "" },
            },
          ],
        }),
      ],
    ];
    for (const [path, second] of cases) {
      const content = {
        locales: { en: locale("Hello {{customer.firstName}}"), fr: second },
      };
      const error = refusalOf(declared({ content }));
      expect(error.code, path).to.equal("undeclared_variable");
      expect(error.message, path).to.include(path);
    }
  });
});
