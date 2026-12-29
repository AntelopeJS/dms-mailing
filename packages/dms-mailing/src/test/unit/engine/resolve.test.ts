import type {
  LocaleContent,
  LogoBlock,
  TemplateVariables,
} from "@antelopejs/interface-dms-mailing";
import { expect } from "chai";
import { resolveEmail } from "../../../engine";
import { checkedRow } from "../../helpers/checked";

const CONTENT: LocaleContent = {
  subject: "Order {{order.ref}}",
  preheader: "Thanks {{customer.firstName}}",
  blocks: [
    {
      id: "h",
      type: "heading",
      text: "Thanks {{customer.firstName}}",
      align: "left",
      size: 23,
      visibleIf: null,
    },
    {
      id: "l",
      type: "list",
      source: "order.lines",
      labelPath: "label",
      valuePath: "total",
      visibleIf: null,
    },
    {
      id: "t",
      type: "total",
      label: "Total",
      value: "{{order.total}}",
      visibleIf: null,
    },
    {
      id: "i",
      type: "if",
      condition: { path: "order.hasGift", operator: "truthy", value: "" },
      visibleIf: null,
      children: [
        {
          id: "gift",
          type: "paragraph",
          text: "Gift inside",
          align: "left",
          visibleIf: null,
        },
      ],
      elseChildren: [
        {
          id: "nogift",
          type: "paragraph",
          text: "No gift",
          align: "left",
          visibleIf: null,
        },
      ],
    },
    {
      id: "b",
      type: "button",
      text: "Track",
      href: "{{order.trackUrl}}",
      align: "center",
      visibleIf: { path: "order.shipped", operator: "truthy", value: "" },
    },
    {
      id: "f",
      type: "footer",
      text: "Antelope",
      unsubscribeLabel: "Unsubscribe",
      preferencesLabel: "Preferences",
      visibleIf: null,
    },
  ],
};

const DATA = {
  customer: { firstName: "Sofie" },
  order: {
    ref: "CMD-1",
    total: "70,50 €",
    hasGift: true,
    lines: [
      { label: "Chair", total: "64" },
      { label: "Shipping", total: "6,50" },
    ],
  },
  unsubscribeUrl: "https://u",
};

describe("[unit] engine/resolve", () => {
  const email = resolveEmail(CONTENT, DATA);
  it("interpolates subject and preheader", () => {
    expect(email.subject).to.equal("Order CMD-1");
    expect(email.preheader).to.equal("Thanks Sofie");
  });
  it("expands lists, picks the if branch and flattens it", () => {
    expect(email.blocks.map((block) => block.id)).to.deep.equal([
      "h",
      "l",
      "t",
      "gift",
      "f",
    ]);
    const list = checkedRow(email.blocks[1]);
    expect(list.type === "list" && list.rows).to.deep.equal([
      { label: "Chair", value: "64" },
      { label: "Shipping", value: "6,50" },
    ]);
  });
  it("hides blocks whose visibleIf is false and reports them", () => {
    expect(email.hiddenBlockIds).to.deep.equal(["nogift", "b"]);
  });
  it("resolves the footer's system urls without reporting them missing", () => {
    expect(email.missing).to.deep.equal([]);
    const footer = checkedRow(email.blocks[4]);
    expect(footer.type === "footer" && footer.unsubscribeUrl).to.equal(
      "https://u",
    );
    expect(footer.type === "footer" && footer.preferencesUrl).to.equal("");
  });
});

describe("[unit] engine/resolve hidden blocks", () => {
  const hiddenParagraph = {
    subject: "S",
    preheader: "",
    blocks: [
      {
        id: "p1",
        type: "paragraph" as const,
        align: "left" as const,
        text: "A gift: {{order.giftMessage}}",
        visibleIf: {
          path: "order.hasGift",
          operator: "truthy" as const,
          value: "",
        },
      },
    ],
  };

  it("does not report a variable only a hidden block references", () => {
    const email = resolveEmail(hiddenParagraph, { order: { hasGift: false } });
    expect(email.blocks).to.have.lengthOf(0);
    expect(email.hiddenBlockIds).to.deep.equal(["p1"]);
    expect(email.missing).to.deep.equal([]);
  });

  it("still reports it when the block is shown", () => {
    const email = resolveEmail(hiddenParagraph, { order: { hasGift: true } });
    expect(email.blocks).to.have.lengthOf(1);
    expect(email.missing).to.deep.equal(["order.giftMessage"]);
  });
});

describe("[unit] engine/resolve system variables", () => {
  it("keeps system paths out of the missing list, unlike user paths", () => {
    const email = resolveEmail(
      {
        subject: "{{unsubscribeUrl}} {{preferencesUrl}} {{order.ref}}",
        preheader: "",
        blocks: [],
      },
      {},
    );
    expect(email.missing).to.deep.equal(["order.ref"]);
  });
});

describe("[unit] engine/resolve urls and send mode", () => {
  const content = {
    subject: "Hi {{user.firstName}}",
    preheader: "",
    blocks: [
      {
        id: "hero",
        type: "hero" as const,
        imageUrl: "{{image}}",
        alt: "{{alt}}",
        visibleIf: null,
      },
      {
        id: "b",
        type: "button" as const,
        text: "Go",
        href: "{{link}}",
        align: "left" as const,
        visibleIf: null,
      },
      {
        id: "f",
        type: "footer" as const,
        text: "",
        unsubscribeLabel: "Unsubscribe",
        preferencesLabel: "Preferences",
        visibleIf: null,
      },
    ],
  };

  it("neutralises a link or image whose scheme carries code", () => {
    const email = resolveEmail(content, {
      image: "javascript:alert(1)",
      alt: "A",
      link: "javascript:alert(1)",
      unsubscribeUrl: "data:text/html,x",
    });
    const [hero, button, footer] = email.blocks;
    expect(hero?.type === "hero" && hero.imageUrl).to.equal("");
    expect(button?.type === "button" && button.href).to.equal("#");
    expect(footer?.type === "footer" && footer.unsubscribeUrl).to.equal("#");
  });

  it("keeps the safe ones", () => {
    const email = resolveEmail(content, {
      image: "https://x.test/a.png",
      link: "mailto:a@b.test",
    });
    const [hero, button] = email.blocks;
    expect(hero?.type === "hero" && hero.imageUrl).to.equal(
      "https://x.test/a.png",
    );
    expect(button?.type === "button" && button.href).to.equal(
      "mailto:a@b.test",
    );
  });

  it("blanks missing values in send mode and keeps them in preview", () => {
    expect(resolveEmail(content, {}).subject).to.equal("Hi {{user.firstName}}");
    const sent = resolveEmail(content, {}, "send");
    expect(sent.subject).to.equal("Hi ");
    expect(sent.missing).to.include("user.firstName");
    const button = sent.blocks[1];
    expect(button?.type === "button" && button.href).to.equal("");
  });
});

describe("[unit] engine/resolve footer labels", () => {
  const UNSUBSCRIBE_URL = "https://app.test/unsubscribe";
  const footerOf = (data: TemplateVariables, unsubscribeLabel: string) => {
    const email = resolveEmail(
      {
        subject: "S",
        preheader: "",
        blocks: [
          {
            id: "f",
            type: "footer",
            text: "",
            unsubscribeLabel,
            preferencesLabel: "Settings of {{customer.firstName}}",
            visibleIf: null,
          },
        ],
      },
      data,
      "send",
    );
    return { missing: email.missing, footer: email.blocks[0] };
  };

  it("writes the tokens of both labels", () => {
    const { footer } = footerOf(
      {
        customer: { firstName: "Sofie" },
        list: "the newsletter",
        unsubscribeUrl: UNSUBSCRIBE_URL,
        preferencesUrl: "https://app.test/preferences",
      },
      "Leave {{list}}",
    );
    expect(footer).to.deep.include({
      unsubscribeLabel: "Leave the newsletter",
      preferencesLabel: "Settings of Sofie",
    });
  });

  it("keeps the link of a label whose tokens are all blank, under its URL", () => {
    const { footer, missing } = footerOf(
      { unsubscribeUrl: UNSUBSCRIBE_URL },
      "{{list}}",
    );
    expect(footer).to.deep.include({
      unsubscribeLabel: UNSUBSCRIBE_URL,
      unsubscribeUrl: UNSUBSCRIBE_URL,
    });
    expect(missing, "the preferences link does not show").to.deep.equal([
      "list",
    ]);
  });
});

describe("[unit] engine/resolve logo", () => {
  const logo = (visibleIf: LogoBlock["visibleIf"] = null): LogoBlock => ({
    id: "logo",
    type: "logo",
    format: "collapsed",
    variant: "dark",
    align: "right",
    width: 120,
    visibleIf,
  });
  const content = (block: LogoBlock): LocaleContent => ({
    subject: "S",
    preheader: "",
    blocks: [block],
  });

  it("passes the block's options through: a resolver that falls back to the defaults fails it", () => {
    expect(resolveEmail(content(logo()), {}).blocks).to.deep.equal([
      {
        id: "logo",
        type: "logo",
        format: "collapsed",
        variant: "dark",
        align: "right",
        width: 120,
      },
    ]);
  });

  it("drops a logo whose condition is false and reports it hidden", () => {
    const condition = { path: "vip", operator: "truthy", value: "" } as const;
    const email = resolveEmail(content(logo(condition)), { vip: false });
    expect(email.blocks).to.deep.equal([]);
    expect(email.hiddenBlockIds).to.deep.equal(["logo"]);
  });
});
