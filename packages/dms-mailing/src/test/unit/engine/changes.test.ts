import type {
  Block,
  LocaleContent,
  TemplateContent,
  VariableDefinition,
} from "@antelopejs/interface-dms-mailing";
import { expect } from "chai";
import { diffContents, diffVariables } from "../../../engine";

const paragraph = (id: string, text: string): Block => ({
  id,
  type: "paragraph",
  text,
  align: "left",
  visibleIf: null,
});

const locale = (subject: string, blocks: Block[]): LocaleContent => ({
  subject,
  preheader: "",
  blocks,
});

const content = (locales: Record<string, LocaleContent>): TemplateContent => ({
  locales,
});

describe("[unit] engine/changes diffContents", () => {
  it("finds nothing between two equal contents", () => {
    const same = content({ en: locale("Hi", [paragraph("a", "Hello")]) });
    expect(diffContents(same, structuredClone(same))).to.deep.equal([]);
  });

  it("ignores the order a block's fields were written in", () => {
    const published = content({ en: locale("Hi", [paragraph("a", "Hello")]) });
    const reordered: Block = {
      visibleIf: null,
      id: "a",
      align: "left",
      text: "Hello",
      type: "paragraph",
    };
    expect(
      diffContents(published, content({ en: locale("Hi", [reordered]) })),
    ).to.deep.equal([]);
  });

  it("names the subject, the changed block and the added one", () => {
    const published = content({ en: locale("Hi", [paragraph("a", "Hello")]) });
    const draft = content({
      en: locale("Hey", [paragraph("a", "Hello you"), paragraph("b", "New")]),
    });
    expect(diffContents(published, draft)).to.deep.equal([
      { locale: "en", kind: "subject" },
      {
        locale: "en",
        kind: "block_changed",
        blockId: "a",
        blockType: "paragraph",
      },
      {
        locale: "en",
        kind: "block_added",
        blockId: "b",
        blockType: "paragraph",
      },
    ]);
  });

  it("reports removed blocks, new and dropped locales", () => {
    const published = content({
      en: locale("Hi", [paragraph("a", "A"), paragraph("b", "B")]),
      de: locale("Hallo", []),
    });
    const draft = content({
      en: locale("Hi", [paragraph("a", "A")]),
      fr: locale("Salut", []),
    });
    expect(diffContents(published, draft)).to.deep.equal([
      { locale: "de", kind: "locale_removed" },
      {
        locale: "en",
        kind: "block_removed",
        blockId: "b",
        blockType: "paragraph",
      },
      { locale: "fr", kind: "locale_added" },
    ]);
  });

  it("notices a reorder without any field change", () => {
    const published = content({
      en: locale("Hi", [paragraph("a", "A"), paragraph("b", "B")]),
    });
    const draft = content({
      en: locale("Hi", [paragraph("b", "B"), paragraph("a", "A")]),
    });
    expect(diffContents(published, draft)).to.deep.equal([
      { locale: "en", kind: "blocks_reordered" },
    ]);
  });

  it("looks inside condition branches", () => {
    const branch = (text: string): Block => ({
      id: "if",
      type: "if",
      condition: { path: "order.isFirst", operator: "truthy", value: "" },
      children: [paragraph("inner", text)],
      elseChildren: null,
      visibleIf: null,
    });
    const changes = diffContents(
      content({ en: locale("Hi", [branch("One")]) }),
      content({ en: locale("Hi", [branch("Two")]) }),
    );
    expect(changes).to.deep.equal([
      {
        locale: "en",
        kind: "block_changed",
        blockId: "inner",
        blockType: "paragraph",
      },
    ]);
  });
});

describe("[unit] engine/changes diffContents of moved and repeated blocks", () => {
  const condition = (children: Block[], elseChildren: Block[]): Block => ({
    id: "if",
    type: "if",
    condition: { path: "customer.isVip", operator: "truthy", value: "" },
    children,
    elseChildren,
    visibleIf: null,
  });
  const secret = paragraph("secret", "For VIPs");
  const intro = paragraph("intro", "Hello");
  const kindsBetween = (published: Block[], draft: Block[]) =>
    diffContents(
      content({ en: locale("Hi", published) }),
      content({ en: locale("Hi", draft) }),
    ).map(({ kind }) => kind);

  it("notices a block that crosses the edge of a condition", () => {
    const inside = [condition([intro, secret], [])];
    const below = [condition([intro], []), secret];
    const otherwise = [condition([intro], [secret])];
    expect(kindsBetween(inside, below)).to.deep.equal(["blocks_reordered"]);
    expect(kindsBetween(below, inside)).to.deep.equal(["blocks_reordered"]);
    expect(kindsBetween(inside, otherwise)).to.deep.equal(["blocks_reordered"]);
  });

  it("notices an edit of either block that shares an id", () => {
    const button = (text: string) => paragraph("cta", text);
    const published = [condition([button("Buy")], [button("Join")])];
    expect(
      kindsBetween(published, [condition([button("Order")], [button("Join")])]),
    ).to.deep.equal(["block_changed"]);
    expect(
      kindsBetween(published, [condition([button("Buy")], [button("Enter")])]),
    ).to.deep.equal(["block_changed"]);
  });
});

describe("[unit] engine/changes diffVariables", () => {
  const declare = (
    path: string,
    required = false,
    type: VariableDefinition["type"] = "string",
  ): VariableDefinition => ({ path, type, required });

  it("finds nothing between the same declarations in another order", () => {
    expect(
      diffVariables(
        [declare("a"), declare("b", true)],
        [{ required: true, type: "string", path: "b" }, declare("a")],
      ),
    ).to.deep.equal([]);
  });

  it("names each declaration added, removed or changed, by path", () => {
    expect(
      diffVariables(
        [declare("kept"), declare("gone"), declare("typed")],
        [declare("kept"), declare("typed", true, "url"), declare("new")],
      ),
    ).to.deep.equal([
      { locale: "", kind: "variable_removed", variable: "gone" },
      { locale: "", kind: "variable_added", variable: "new" },
      { locale: "", kind: "variable_changed", variable: "typed" },
    ]);
  });
});
