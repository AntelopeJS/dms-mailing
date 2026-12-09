import type { ComponentAnatomy } from "@antelopejs/interface-dms";

/**
 * The level and the parts of every custom component of the module, the lane and
 * the arrows the DMS mockup's Components tab draws for it. `madeOf` names design
 * atoms by their name, custom components by their component name.
 */
const MAILING_ANATOMY = {
  MailingProviderPill: { level: "molecule", madeOf: ["status"] },
  MailingFunnelCard: { level: "organism", madeOf: ["card", "segmented"] },
  MailingOverviewGate: { level: "organism", madeOf: ["card", "button"] },
  MailingTemplateEditor: {
    level: "organism",
    madeOf: ["MailingEditorWorkspace"],
  },
  MailingTemplateDrawer: {
    level: "organism",
    madeOf: [
      "button",
      "input",
      "status",
      "tabs",
      "segmented",
      "MailingCategoryInput",
      "MailingTemplatePreviewFrame",
      "MailingVersionHistory",
    ],
  },
  MailingTestSendModal: {
    level: "organism",
    madeOf: ["button", "input", "MailingRecipientsField"],
  },
  MailingRealSendModal: {
    level: "organism",
    madeOf: ["button", "input", "MailingRecipientsField"],
  },
  MailingNewTemplateModal: {
    level: "organism",
    madeOf: ["button", "input", "badge"],
  },
  MailingSendDrawer: { level: "organism", madeOf: ["button", "status"] },
  MailingRenderingModal: {
    level: "organism",
    madeOf: ["button", "segmented"],
  },
} as const satisfies Record<string, ComponentAnatomy>;

/** A custom component of the module that declares its anatomy. */
export type MailingComponentName = keyof typeof MAILING_ANATOMY;

/** The anatomy of one custom component, to spread into its `.meta()`. */
export const anatomyOf = (name: MailingComponentName): ComponentAnatomy =>
  MAILING_ANATOMY[name];

/** The `.meta()` of a custom component named in the permissions editor, with its anatomy. */
export const permissionMeta = (
  component: MailingComponentName,
  id: string,
  icon: string,
) => ({
  name: `$dms_mailing.permissions.${id}.name`,
  description: `$dms_mailing.permissions.${id}.description`,
  icon,
  ...anatomyOf(component),
});
