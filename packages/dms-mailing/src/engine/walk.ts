import type { Block } from "@antelopejs/interface-dms-mailing";

export type BlockVisitor = (block: Block) => void;

export function walkBlocks(blocks: Block[], visit: BlockVisitor): void {
  for (const block of blocks) {
    visit(block);
    if (block.type !== "if") continue;
    walkBlocks(block.children, visit);
    walkBlocks(block.elseChildren ?? [], visit);
  }
}
