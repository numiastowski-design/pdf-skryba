/** THE LEADER DOTS OF A CONTENTS LINE BECOME ONE ELLIPSIS (owner, 14/12/2026: « excellent proposal to have only … »).
 *  A PDF draws as many dots as its own line is wide; the published page is narrower, so the dots wrapped onto a line of
 *  their own and the page number with them. The line keeps its title and its page number: « I. Bases utilisées … 2 ».
 *  Decides: which line is a contents line here (the same test as the paragraph cut, `./pdf-line-breaks.ts#endsWithPageLeader`)
 *  and what its dots become. NOT here: where a contents line ends its paragraph (`./pdf-line-breaks.ts`).
 *  Called by: `../extractor/pdf.ts`. */
import type { Inline, IRBlock } from "doc-ir";

import { endsWithPageLeader } from "./pdf-line-breaks";

const NUMBER_CHAR = /[0-9ivxlcIVXLC]/u;
const LEADER_CHAR = /[.…\s]/u;

/** Where the leader starts in `text` and where the page number does: the number is the last word, the leader the dots and
 *  blanks before it. */
function leaderSpan(text: string): { start: number; number: number } {
  let end = text.length;
  while (end > 0 && /\s/u.test(text[end - 1]!)) end -= 1;
  let number = end;
  while (number > 0 && NUMBER_CHAR.test(text[number - 1]!)) number -= 1;
  let start = number;
  while (start > 0 && LEADER_CHAR.test(text[start - 1]!)) start -= 1;
  return { start, number };
}

/** The inlines of a contents line with its leader shortened, or the inlines as they are. */
function shortened(inlines: readonly Inline[]): readonly Inline[] {
  const text = inlines.map((inline) => inline.text).join("");
  if (!endsWithPageLeader(text)) return inlines;
  const { start, number } = leaderSpan(text);
  const page = text.slice(number).trim();
  const out: Inline[] = [];
  let offset = 0;
  for (const inline of inlines) {
    const kept = inline.text.slice(0, Math.max(0, start - offset));
    if (kept !== "") out.push({ ...inline, text: kept });
    offset += inline.text.length;
  }
  const last = inlines[inlines.length - 1]!;
  out.push({ ...last, text: ` … ${page}` });
  return out;
}

/** The blocks with every contents line's leader shortened, at every depth: list items, table cells, columns. */
export function withShortLeaders(blocks: readonly IRBlock[]): IRBlock[] {
  return blocks.map((block): IRBlock => {
    if ("inlines" in block) return { ...block, inlines: [...shortened(block.inlines)] };
    if (block.kind === "list") return { ...block, items: block.items.map((item) => withShortLeaders(item)) };
    if (block.kind === "table")
      return {
        ...block,
        rows: block.rows.map((row) => ({
          ...row,
          cells: row.cells.map((cell) => ({ ...cell, blocks: withShortLeaders(cell.blocks) })),
        })),
      };
    if (block.kind === "columns") return { ...block, cells: block.cells.map((cell) => withShortLeaders(cell)) };
    return block;
  });
}
