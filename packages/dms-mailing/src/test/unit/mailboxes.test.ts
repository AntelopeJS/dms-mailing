import { expect } from "chai";
import { headerName, isSingleAddress, mailboxesOf } from "../../mailboxes";

describe("[unit] mailboxes", () => {
  it("reads every address a text names, with its name", () => {
    const cases: [string, ReturnType<typeof mailboxesOf>][] = [
      ["a@x.test", [{ email: "a@x.test" }]],
      ["  a@x.test\r\n", [{ email: "a@x.test" }]],
      ["Marie <a@x.test>", [{ email: "a@x.test", name: "Marie" }]],
      [
        '"Curie, Marie" <a@x.test>; b@x.test,',
        [{ email: "a@x.test", name: "Curie, Marie" }, { email: "b@x.test" }],
      ],
      ["<a@x.test>", [{ email: "a@x.test" }]],
    ];
    for (const [text, expected] of cases)
      expect(mailboxesOf(text), text).to.deep.equal(expected);
  });

  it("answers a text without an address as it is", () => {
    for (const text of ["", " , "])
      expect(mailboxesOf(text)).to.deep.equal([{ email: text }]);
  });

  it("takes one address of any alphabet, and nothing around it", () => {
    for (const text of [
      "a.b+c@x.test",
      "o'neil=x@x.test",
      "josé@münchen.test",
      "a@[10.0.0.1]",
    ])
      expect(isSingleAddress(text), text).to.equal(true);
    for (const text of [
      "a@x.test\r\nBcc: b@x.test",
      "a@x.test b@x.test",
      "team: a@x.test",
      '"b@x.test a"@y.test',
      "a@x.test (b)",
      "a@b@x.test",
      "a",
      "",
    ])
      expect(isSingleAddress(text), text).to.equal(false);
  });

  it("keeps a display name inside its quotes and its line", () => {
    expect(headerName('A" <b@x.test>, "B')).to.equal("A'  b@x.test , 'B");
    expect(headerName("A\r\nBcc: b@x.test\\")).to.equal("A Bcc: b@x.test");
    expect(headerName("Zoé O'Neil (R&D)")).to.equal("Zoé O'Neil (R&D)");
  });
});
