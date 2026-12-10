/**
 * THE BULLETED LISTS OF A TABLE CELL, and the blocks of a cell's text. A Word cell holding a list drew its bullets as text
 * (« • »): the cell came out as one paragraph, the bullets in it, and Confluence and Rovo saw no list (07-moj p20,
 * 09/12/2026). The page flow's simple bulleted run (`layout/list.ts#findBulletRuns`) is applied to the logical lines of
 * the cell, with the same conditions:
 *  - an item opens on a real bullet character (`BULLET_LEAD_CHARS`) set apart from its text (`MARKER_GAP_EM`);
 *  - every bullet of the cell at one x, every item text at one x (`SAME_LINE_PT`), at least `MIN_ITEMS` bullets;
 *  - every wrapped line of an item at the item-text x, never back under the bullet; no second bullet in an item.
 * A line right after an item at the item-text x continues that item; one back left of the bullets closes the list; any
 * other position is unreadable and the whole cell abstains (bias: a missed list loses no text, a false one lies).
 *
 * NOT here: the logical lines (`./cell-text.ts`), the paragraphs and line breaks between them
 * (`./pdf-cell-paragraphs.ts#cellParagraphs`), the inlines and images (`./pdf-table-render.ts`). Pure.
 * Called by: `./pdf-table-render.ts`.
 */
import type { Inline, IRBlock } from "doc-ir";

import type { CellLine } from "./cell-text";
import type { Fragment } from "doc-ir/internal";
import { BULLET_LEAD_CHARS, MIN_ITEMS } from "../rules";
import { SAME_LINE_PT } from "../rules";
import { type CellParagraph, cellParagraphs } from "./pdf-cell-paragraphs";

/** A bullet is set apart from its text by more than this share of the text's height: the gap a reader writes as a space
 *  (`./cell-text.ts`, 0.1 em). Below it the bullet is glued to its word, and the page flow refuses it too. */
const MARKER_GAP_EM = 0.1;

/** Where a cell's text block sits on the page: what an image in the cell is ordered against. */
export interface CellBlockBox {
  middle: number;
  top: number;
  bottom: number;
}

interface Bulleted {
  /** The line without its bullet. */
  item: CellLine;
  markerLeft: number;
  textLeft: number;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_LINE_PT;
const isInk = (fragment: Fragment): boolean => fragment.text.trim() !== "";

/** The left edge of each visual line after the first, read from the line's fragments. */
function wrappedLefts(ink: readonly Fragment[]): number[] {
  const lefts: number[] = [];
  let y = ink[0]?.y;
  for (const fragment of ink) {
    if (y !== undefined && near(fragment.y, y)) continue;
    y = fragment.y;
    lefts.push(fragment.x);
  }
  return lefts;
}

/** A line opening on a bullet: the line without it, or `"unreadable"` when the bullet is glued, holds a second bullet or
 *  a wrapped line leaves the item-text x; `undefined` when the line opens on no bullet. */
function readBullet(line: CellLine): Bulleted | "unreadable" | undefined {
  const fragments = line.fragments ?? [];
  const ink = fragments.filter(isInk);
  const marker = ink[0];
  if (marker === undefined || !BULLET_LEAD_CHARS.has(marker.text.trim())) return undefined;
  const first = ink[1];
  const rest = ink.slice(1);
  if (first === undefined || !near(first.y, marker.y)) return "unreadable";
  if (first.x - (marker.x + marker.width) <= MARKER_GAP_EM * marker.height) return "unreadable";
  if (rest.some((fragment) => BULLET_LEAD_CHARS.has(fragment.text.trim()))) return "unreadable";
  if (wrappedLefts(ink).some((left) => !near(left, first.x))) return "unreadable";
  const kept = fragments.slice(fragments.indexOf(first));
  const text = line.text.trimStart().slice(marker.text.trim().length).trimStart();
  return { item: { ...line, text, left: first.x, fragments: kept }, markerLeft: marker.x, textLeft: first.x };
}

type Piece = { kind: "text"; lines: CellLine[] } | { kind: "list"; items: CellLine[][] };

/** The cell's lines cut into prose and lists, or `undefined` when the cell holds no list it can read. */
function piecesOf(lines: readonly CellLine[]): Piece[] | undefined {
  const read = lines.map(readBullet);
  const bulleted = read.filter((entry): entry is Bulleted => entry !== undefined && entry !== "unreadable");
  if (read.includes("unreadable") || bulleted.length < MIN_ITEMS) return undefined;
  const { markerLeft, textLeft } = bulleted[0]!;
  if (bulleted.some((entry) => !near(entry.markerLeft, markerLeft) || !near(entry.textLeft, textLeft)))
    return undefined;
  const pieces: Piece[] = [];
  for (const [index, line] of lines.entries()) {
    const entry = read[index];
    const last = pieces[pieces.length - 1];
    if (entry !== undefined && entry !== "unreadable") {
      if (last?.kind === "list") last.items.push([entry.item]);
      else pieces.push({ kind: "list", items: [[entry.item]] });
    } else if (last?.kind === "list" && near(line.left, textLeft)) last.items[last.items.length - 1]!.push(line);
    else if (last?.kind === "list" && line.left >= markerLeft - SAME_LINE_PT) return undefined;
    else if (last?.kind === "text") last.lines.push(line);
    else pieces.push({ kind: "text", lines: [line] });
  }
  return pieces;
}

/** The blocks of a cell's text, one box per block: its paragraphs, and its bulleted lists when it holds readable ones. */
export function cellTextBlocks(
  lines: readonly CellLine[],
  inlinesOf: (paragraph: CellParagraph) => Inline[],
): { blocks: IRBlock[]; boxes: CellBlockBox[] } {
  const paragraph = (text: CellParagraph): IRBlock => ({ kind: "paragraph", inlines: inlinesOf(text) });
  const blocks: IRBlock[] = [];
  const boxes: CellBlockBox[] = [];
  for (const piece of piecesOf(lines) ?? [{ kind: "text", lines: [...lines] }]) {
    if (piece.kind === "text") {
      const texts = cellParagraphs(piece.lines);
      blocks.push(...texts.map(paragraph));
      boxes.push(...texts);
      continue;
    }
    const items = piece.items.map(cellParagraphs);
    const first = items[0]![0]!;
    const last = items[items.length - 1]!.at(-1)!;
    blocks.push({ kind: "list", ordered: false, items: items.map((texts) => texts.map(paragraph)) });
    boxes.push({ middle: first.middle, top: first.top, bottom: last.bottom });
  }
  return { blocks, boxes };
}
