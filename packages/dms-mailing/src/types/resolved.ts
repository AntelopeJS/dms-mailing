import type {
  Block,
  FooterBlock,
  IfBlock,
  ListBlock,
} from "@antelopejs/interface-dms-mailing";

export interface ResolvedListRow {
  label: string;
  value: string;
}

type ResolvedOf<T> = T extends Block ? Omit<T, "visibleIf"> : never;

interface ResolvedList {
  id: string;
  type: "list";
  rows: ResolvedListRow[];
}

interface ResolvedFooter extends Omit<FooterBlock, "visibleIf"> {
  unsubscribeUrl: string;
  preferencesUrl: string;
}

export type ResolvedBlock =
  | ResolvedOf<Exclude<Block, IfBlock | ListBlock | FooterBlock>>
  | ResolvedList
  | ResolvedFooter;

export interface ResolvedEmail {
  subject: string;
  preheader: string;
  blocks: ResolvedBlock[];
  missing: string[];
  hiddenBlockIds: string[];
}
