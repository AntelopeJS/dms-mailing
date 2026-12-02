/** The design system variable each color of an e-mail reads, as the `emailStyles` of the DMS e-mail layout read them. */
export const EMAIL_PALETTE_VARIABLES = {
  page: "--ui-bg-muted",
  card: "--ui-bg",
  heading: "--ui-text-highlighted",
  text: "--ui-text-toned",
  surface: "--ui-bg-elevated",
  border: "--ui-border",
  action: "--dms-accent-fill",
  actionInk: "--dms-accent-on-fill",
  footer: "--ui-text-dimmed",
} as const;

/** The colors of an e-mail, in the light values of the project's design system. */
export type EmailPalette = Readonly<
  Record<keyof typeof EMAIL_PALETTE_VARIABLES, string>
>;
