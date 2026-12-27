import { expect } from "chai";
import {
  clearedToEmpty,
  mergeSettingsPatch,
  missingVariablesPolicy,
} from "../../services/settings";
import { DEFAULT_CATEGORIES, type MailingSettingsValues } from "../../types";
import type { JsonObject } from "@antelopejs/interface-dms-mailing";
import { parseJsonObject } from "../../validation/json";
import { settingsPatchSchema } from "../../validation/settings.schema";

const CURRENT: MailingSettingsValues = {
  fallbackLocale: "en",
  logRetentionDays: 90,
  blockOnMissingVariables: false,
  senderName: "Acme",
  senderEmail: "hello@acme.test",
  replyTo: "",
  webhookSecret: "s".repeat(48),
  webhookSecretSource: "generated",
  categories: DEFAULT_CATEGORIES,
};

describe("[unit] services/settings mergeSettingsPatch", () => {
  it("keeps every field the form did not send", () => {
    const merged = mergeSettingsPatch(CURRENT, { senderName: "Acme Supplies" });
    expect(merged).to.deep.equal({ ...CURRENT, senderName: "Acme Supplies" });
  });

  it("turns a cleared field into an empty string", () => {
    const merged = mergeSettingsPatch(
      CURRENT,
      settingsPatchSchema.parse(clearedToEmpty({ replyTo: null })),
    );
    expect(merged.replyTo).to.equal("");
  });

  it("never stores the missing-variables choice itself", () => {
    const merged = mergeSettingsPatch(CURRENT, { missingVariables: "send" });
    expect(merged).to.deep.equal(CURRENT);
  });

  it("folds the missing-variables choice into its boolean", () => {
    expect(
      mergeSettingsPatch(CURRENT, { missingVariables: "refuse" })
        .blockOnMissingVariables,
    ).to.equal(true);
    expect(
      mergeSettingsPatch(
        { ...CURRENT, blockOnMissingVariables: true },
        { missingVariables: "send" },
      ).blockOnMissingVariables,
    ).to.equal(false);
  });

  it("lets an explicit boolean win over the derived choice", () => {
    const merged = mergeSettingsPatch(CURRENT, {
      missingVariables: "send",
      blockOnMissingVariables: true,
    });
    expect(merged.blockOnMissingVariables).to.equal(true);
  });

  it("reads the boolean back as the two choices", () => {
    expect(missingVariablesPolicy(CURRENT)).to.equal("send");
    expect(
      missingVariablesPolicy({ ...CURRENT, blockOnMissingVariables: true }),
    ).to.equal("refuse");
  });
});

describe("[unit] validation settingsPatchSchema", () => {
  const accepts = (patch: JsonObject) =>
    settingsPatchSchema.safeParse(clearedToEmpty(patch)).success;

  it("accepts a partial patch, and no read-only field", () => {
    expect(accepts({ senderName: "Acme" })).to.equal(true);
    const { webhookSecretSource: _source, ...form } = CURRENT;
    expect(accepts(parseJsonObject(JSON.stringify(form)))).to.equal(true);
    expect(accepts({ replyTo: null })).to.equal(true);
    expect(accepts({ webhookUrl: "x" })).to.equal(false);
    expect(accepts({ provider: "y" })).to.equal(false);
    expect(accepts({ webhookSecretSource: "declared" })).to.equal(false);
  });

  it("refuses an unknown field or an unknown missing-variables choice", () => {
    expect(accepts({ bogus: 1 })).to.equal(false);
    expect(accepts({ missingVariables: "bogus" })).to.equal(false);
  });

  it("drops the white space around a webhook secret, which no header can carry", () => {
    const secret = "k".repeat(40);
    expect(
      settingsPatchSchema.parse({ webhookSecret: ` ${secret}\n` }),
    ).to.deep.equal({ webhookSecret: secret });
    expect(accepts({ webhookSecret: " ".repeat(40) })).to.equal(false);
  });

  it("refuses to clear a field that cannot be empty", () => {
    expect(accepts({ webhookSecret: null })).to.equal(false);
    expect(accepts({ fallbackLocale: null })).to.equal(false);
    expect(accepts({ logRetentionDays: null })).to.equal(false);
  });

  it("refuses control characters in the sender name", () => {
    expect(accepts({ senderName: "Acme\r\nBcc: evil@example.com" })).to.equal(
      false,
    );
  });

  it("trims the addresses and writes an IDN domain in ASCII", () => {
    const parsed = settingsPatchSchema.parse({
      senderEmail: " hello@acme.test ",
      replyTo: "hi@exämple.com",
    });
    expect(parsed.senderEmail).to.equal("hello@acme.test");
    expect(parsed.replyTo).to.equal("hi@xn--exmple-cua.com");
  });

  it("accepts any well-formed locale tag", () => {
    expect(accepts({ fallbackLocale: "pt-br" })).to.equal(true);
    expect(accepts({ fallbackLocale: "zh-Hant" })).to.equal(true);
    expect(accepts({ fallbackLocale: "not a locale" })).to.equal(false);
  });
});

describe("[unit] services/settings webhook secret source", () => {
  it("makes a secret the form changes the workspace owner's", () => {
    const merged = mergeSettingsPatch(CURRENT, {
      webhookSecret: "t".repeat(48),
    });
    expect(merged.webhookSecretSource).to.equal("operator");
  });

  it("keeps the source when the form leaves the secret as it was", () => {
    const resent = mergeSettingsPatch(CURRENT, {
      webhookSecret: CURRENT.webhookSecret,
      senderName: "Acme Supplies",
    });
    expect(resent.webhookSecretSource).to.equal("generated");
  });
});
