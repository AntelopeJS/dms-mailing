import type {
  ComponentAnatomy,
  ComponentMetadata,
} from "@antelopejs/interface-dms";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";

/**
 * The level and the parts of every custom component of the module, the lane and
 * the arrows the DMS mockup's Components tab draws for it. `madeOf` names design
 * atoms by their name, custom components by their component name.
 */
export const MAILING_ANATOMY: ReadonlyMap<string, ComponentAnatomy> = new Map([
  ["MailingProviderPill", { level: "molecule", madeOf: ["status"] }],
  ["MailingFunnelCard", { level: "organism", madeOf: ["card", "segmented"] }],
  ["MailingOverviewGate", { level: "organism", madeOf: ["card", "button"] }],
  [
    "MailingTemplateEditor",
    { level: "organism", madeOf: ["MailingEditorWorkspace"] },
  ],
  [
    "MailingTemplateDrawer",
    {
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
  ],
  [
    "MailingTestSendModal",
    {
      level: "organism",
      madeOf: ["button", "input", "MailingRecipientsField"],
    },
  ],
  [
    "MailingRealSendModal",
    {
      level: "organism",
      madeOf: ["button", "input", "MailingRecipientsField"],
    },
  ],
  [
    "MailingNewTemplateModal",
    { level: "organism", madeOf: ["button", "input", "badge"] },
  ],
  ["MailingSendDrawer", { level: "organism", madeOf: ["button", "status"] }],
  [
    "MailingRenderingModal",
    { level: "organism", madeOf: ["button", "segmented"] },
  ],
]);

const built = new Map<string, ReturnType<typeof CustomComponent>>();

/** Every custom component built by {@link mailingComponent}, by component name. */
export const MAILING_COMPONENTS: ReadonlyMap<
  string,
  ReturnType<typeof CustomComponent>
> = built;

/**
 * A custom component of the module with its `.meta()` and its anatomy: the one
 * way the module declares a component, so none ships without a level and a
 * made-of list.
 */
export function mailingComponent(
  name: string,
  meta: Partial<ComponentMetadata>,
) {
  const anatomy = MAILING_ANATOMY.get(name);
  if (!anatomy) {
    throw new Error(`${name} declares no anatomy in MAILING_ANATOMY`);
  }
  const component = CustomComponent(name).meta({ ...meta, ...anatomy });
  built.set(name, component);
  return component;
}

/** The `.meta()` of a custom component named in the permissions editor. */
export const permissionMeta = (id: string, icon: string) => ({
  name: `$dms_mailing.permissions.${id}.name`,
  description: `$dms_mailing.permissions.${id}.description`,
  icon,
});
