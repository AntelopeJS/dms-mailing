import type {
  LogoFormat,
  LogoVariant,
  LogoWidth,
  TextAlign,
} from "@antelopejs/interface-dms-mailing";

export interface ResolvedListRow {
  label: string;
  value: string;
}

interface ResolvedLogo {
  id: string;
  type: "logo";
  format: LogoFormat;
  variant: LogoVariant;
  align: TextAlign;
  width: LogoWidth;
}

interface ResolvedHero {
  id: string;
  type: "hero";
  imageUrl: string;
  alt: string;
}

interface ResolvedHeading {
  id: string;
  type: "heading";
  text: string;
  align: TextAlign;
  size: number;
}

interface ResolvedParagraph {
  id: string;
  type: "paragraph";
  text: string;
  align: TextAlign;
}

interface ResolvedCode {
  id: string;
  type: "code";
  text: string;
}

interface ResolvedList {
  id: string;
  type: "list";
  rows: ResolvedListRow[];
}

interface ResolvedTotal {
  id: string;
  type: "total";
  label: string;
  value: string;
}

interface ResolvedButton {
  id: string;
  type: "button";
  text: string;
  href: string;
  align: TextAlign;
}

interface ResolvedDivider {
  id: string;
  type: "divider";
}

interface ResolvedFooter {
  id: string;
  type: "footer";
  text: string;
  unsubscribeLabel: string;
  preferencesLabel: string;
  unsubscribeUrl: string;
  preferencesUrl: string;
}

export type ResolvedBlock =
  | ResolvedLogo
  | ResolvedHero
  | ResolvedHeading
  | ResolvedParagraph
  | ResolvedCode
  | ResolvedList
  | ResolvedTotal
  | ResolvedButton
  | ResolvedDivider
  | ResolvedFooter;

export interface ResolvedEmail {
  subject: string;
  preheader: string;
  blocks: ResolvedBlock[];
  missing: string[];
  hiddenBlockIds: string[];
}
