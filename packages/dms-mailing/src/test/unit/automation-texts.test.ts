import { expect } from "chai";
import type { JsonSchema } from "@antelopejs/interface-dms-automation";
import { ACTIONS, DATA_NODES, TRIGGERS } from "../../automation";
import { MAX_SEND_EVENTS } from "../../automation/get-send-action";
import { AUTOMATION_TEXTS, nodeTexts } from "../../automation/texts";
import { MAX_WINDOW_DAYS } from "../../constants";
import {
  FAILING_MIN_COUNT,
  FAILING_MIN_RATE,
} from "../../services/provider-banner";
import { readCatalog } from "../helpers/locale-catalog";

const LANGUAGES = ["en-GB", "fr-FR"];
const MESSAGE_PREFIX = AUTOMATION_TEXTS.replace(/^\$/, "");

const textsOfSchema = (schema: JsonSchema): (string | undefined)[] =>
  Object.values(schema.properties ?? {}).flatMap((property) => [
    property.title,
    property.description,
  ]);

const descriptionsOf = (
  schema: JsonSchema,
): Record<string, string | undefined> =>
  Object.fromEntries(
    Object.entries(schema.properties ?? {}).map(([name, property]) => [
      name,
      property.description,
    ]),
  );

const UNDESCRIBED_OUTPUTS = new Map<string, ReadonlySet<string>>([
  ["mailing.get-template", new Set(["templateId", "name"])],
  [
    "mailing.get-send",
    new Set([
      "templateSlug",
      "recipientEmail",
      "recipientName",
      "status",
      "isTest",
      "provider",
      "error",
      "opens",
      "clicks",
      "isSoftBounce",
      "createdAt",
      "lastEventAt",
      "suppressionReason",
    ]),
  ],
  ["mailing.send-stats", new Set(["bounced", "failed", "spam", "queued"])],
  ["mailing.template-performance", new Set(["templateId"])],
  [
    "mailing.provider-health",
    new Set(["openTracking", "clickTracking", "batch"]),
  ],
  [
    "mailing.send-template",
    new Set(["sendId", "status", "messageId", "error"]),
  ],
]);

const KEYS = [
  ...[...TRIGGERS, ...ACTIONS, ...DATA_NODES].flatMap((node) => [
    node.name,
    node.description,
    ...textsOfSchema(node.outputSchema),
  ]),
  ...TRIGGERS.flatMap((node) => textsOfSchema(node.configSchema)),
  ...[...ACTIONS, ...DATA_NODES].flatMap((node) =>
    textsOfSchema(node.inputSchema),
  ),
].filter((key) => key !== undefined);

describe("automation node texts", () => {
  it("writes every text of every node as a key of the module's locales, never as English in code", () => {
    const literal = KEYS.filter((key) => !key.startsWith(AUTOMATION_TEXTS));
    expect(literal).to.deep.equal([]);
  });

  for (const language of LANGUAGES) {
    describe(`catalog ${language}`, () => {
      const catalog = readCatalog(language);

      it("has a message for every key the nodes name", () => {
        const missing = KEYS.filter(
          (key) => !catalog.has(key.replace(/^\$/, "")),
        );
        expect(missing).to.deep.equal([]);
      });

      it("keeps no field or node message that no node names", () => {
        const named = new Set(KEYS.map((key) => key.replace(/^\$/, "")));
        const orphans = [...catalog.keys()].filter(
          (key) =>
            key.startsWith(MESSAGE_PREFIX) &&
            !key.startsWith(`${MESSAGE_PREFIX}hints.`) &&
            !named.has(key),
        );
        expect(orphans).to.deep.equal([]);
      });
    });
  }

  it("states the limits of the send events, of the statistics window and of the failing provider as the code applies them", () => {
    const wholeNumber = (value: number) =>
      new RegExp(`(?<!\\d)${value}(?!\\d)`);
    for (const language of LANGUAGES) {
      const failing = readCatalog(language).get(
        `${MESSAGE_PREFIX}actions.providerHealth.outputs.failing`,
      );
      expect(failing).to.match(wholeNumber(FAILING_MIN_COUNT));
      expect(failing).to.match(wholeNumber(FAILING_MIN_RATE));
    }
    const catalog = readCatalog("en-GB");
    const text = (key: string) => catalog.get(`${MESSAGE_PREFIX}${key}`);
    expect(text("actions.getSend.outputs.events")).to.match(
      wholeNumber(MAX_SEND_EVENTS),
    );
    expect(text("actions.getSend.outputs.eventsTruncated")).to.match(
      wholeNumber(MAX_SEND_EVENTS),
    );
    expect(text("actions.sendStats.fields.from")).to.match(
      wholeNumber(MAX_WINDOW_DAYS),
    );
  });

  it("tells, in every language, when to use the mailing send rather than the DMS send-email node", () => {
    for (const language of LANGUAGES) {
      expect(
        readCatalog(language).get(
          `${MESSAGE_PREFIX}actions.sendTemplate.description`,
        ),
      ).to.contain("dms.send-email");
    }
  });

  it("assigns every trigger field its derived hint or output description unless shared", () => {
    const sharedConfig = new Set([
      "tenantId",
      "includeAutomationWrites",
      "slugs",
    ]);
    const sharedOutputs = new Set(["originProcedureId", "originRunId"]);
    for (const trigger of TRIGGERS) {
      const texts = nodeTexts("triggers", trigger.id);
      for (const [name, description] of Object.entries(
        descriptionsOf(trigger.configSchema),
      )) {
        if (sharedConfig.has(name)) {
          expect(description).to.equal(
            `${AUTOMATION_TEXTS}hints.${name === "tenantId" ? "triggerTenantId" : name}`,
          );
        } else {
          expect(description).to.equal(texts.hint(name));
        }
      }
      for (const [name, description] of Object.entries(
        descriptionsOf(trigger.outputSchema),
      )) {
        if (sharedOutputs.has(name)) {
          expect(description).to.equal(`${AUTOMATION_TEXTS}hints.${name}`);
        } else {
          expect(description).to.equal(texts.output(name));
        }
      }
    }
  });

  it("assigns every action and data node field its derived description unless shared or omitted", () => {
    const nodes = [
      ...ACTIONS.map((node) => ({ kind: "actions" as const, node })),
      ...DATA_NODES.map((node) => ({ kind: "data" as const, node })),
    ];
    for (const { kind, node } of nodes) {
      const texts = nodeTexts(kind, node.id);
      const omitted = UNDESCRIBED_OUTPUTS.get(node.id) ?? new Set<string>();
      for (const [name, description] of Object.entries(
        descriptionsOf(node.inputSchema),
      )) {
        const expected =
          name === "tenantId" && node.id !== "mailing.send-template"
            ? `${AUTOMATION_TEXTS}hints.tenantId`
            : texts.hint(name);
        expect(description, `${node.id} input.${name}`).to.equal(expected);
      }
      for (const [name, description] of Object.entries(
        descriptionsOf(node.outputSchema),
      )) {
        const expected = omitted.has(name) ? undefined : texts.output(name);
        expect(description, `${node.id} output.${name}`).to.equal(expected);
      }
    }
  });
});
