// Writes one page of a PDF as a Confluence page (storage format) from the squares of a 5 mm grid alone: each glyph goes
// to the square it starts in, and only what the Confluence editor offers comes out — paragraphs, bullet lists, layout
// sections. No spaces to align, no forced width, no empty paragraph to make room: a person editing the page finds
// ordinary elements. A development tool of 09/12/2026, never published; its output holds the document's text, so it is
// written outside the repository.
// Usage: npx tsx scripts/grid-to-storage.ts <file.pdf> <page, from 1> <out.xhtml>
//
// The rules, all read on the grid:
// 1. The glyphs of one row of squares that follow each other are one PIECE; one empty square or more between two glyphs
//    starts another piece.
// 2. A row of ONE piece is a paragraph, or an item of a bullet list when it starts with a bullet; bullet items that
//    follow each other are one list.
// 3. A row of two to five pieces is a layout section of as many columns. Two columns: of the widths Confluence offers
//    (33/66, 50/50, 66/33), the one whose split falls nearest the square the right piece starts in.
// 4. A row of ONE piece that starts on the square where a column right of the first starts, in the layout section just
//    above, goes on in that column (« Formation Graphisme Web » under « 2001 | Formation développement web »).
// 5. Each row stays a paragraph of its own: nothing is joined, at the price of a paragraph cut into its lines.
// Two baselines in one row of squares (lines closer than a square) stay two rows, top first: their text is never mixed.
import { writeFileSync } from "node:fs";

import type { GlyphFragment } from "../src/extractor/glyph-positions";
import { RHODIA_SQUARE_PT, readGridPage } from "./grid-page";

const [file, pageArg, out] = process.argv.slice(2);
if (file === undefined || pageArg === undefined || out === undefined) throw new Error("file, page and out are needed");

/** Two baselines this close are one line; a white this wide between two glyphs is a word space. */
const SAME_LINE_PT = 2;
const WORD_SPACE_EM = 0.15;
const BULLETS = new Set(["•", "◦", "▪", "‣"]);
const MAX_LAYOUT_COLUMNS = 5;
/** The two-column sections of Confluence, by where their split falls on the page's width. */
const TWO_COLUMNS: readonly { type: string; split: number }[] = [
  { type: "two_left_sidebar", split: 1 / 3 },
  { type: "two_equal", split: 1 / 2 },
  { type: "two_right_sidebar", split: 2 / 3 },
];
const EQUAL = ["", "single", "two_equal", "three_equal", "four_equal", "five_equal"];

interface Piece {
  column: number;
  text: string;
}

const page = await readGridPage(file, Number(pageArg));
const square = RHODIA_SQUARE_PT;
const columns = Math.ceil(page.width / square);
const top = page.bottom + page.height;
const columnOf = (x: number): number => Math.floor(x / square);
const rowOf = (y: number): number => Math.floor((top - y) / square);

/** The rows of the page, top first: per row of squares, per baseline in it, its pieces left to right. */
function rowsOf(glyphs: readonly GlyphFragment[]): Piece[][] {
  const lines: GlyphFragment[][] = [];
  const sorted = [...glyphs].sort((a, b) => rowOf(a.y) - rowOf(b.y) || b.y - a.y || a.x - b.x);
  for (const glyph of sorted) {
    const line = lines[lines.length - 1];
    const first = line?.[0];
    if (first !== undefined && rowOf(first.y) === rowOf(glyph.y) && Math.abs(first.y - glyph.y) <= SAME_LINE_PT)
      line!.push(glyph);
    else lines.push([glyph]);
  }
  return lines.map((line) => piecesOf([...line].sort((a, b) => a.x - b.x)));
}

/** The pieces of one line: an empty square or more between two glyphs that are no spaces starts another. */
function piecesOf(line: readonly GlyphFragment[]): Piece[] {
  const pieces: { column: number; end: number; text: string; right: number }[] = [];
  for (const glyph of line) {
    const isBlank = glyph.isSpace || glyph.text.trim() === "";
    const last = pieces[pieces.length - 1];
    if (isBlank) {
      if (last !== undefined && !last.text.endsWith(" ")) last.text += " ";
      continue;
    }
    if (last === undefined || columnOf(glyph.x) - last.end > 1) {
      pieces.push({
        column: columnOf(glyph.x),
        end: columnOf(glyph.x + glyph.width),
        text: glyph.text,
        right: glyph.x + glyph.width,
      });
      continue;
    }
    const isApart = glyph.x - last.right > WORD_SPACE_EM * glyph.height && !last.text.endsWith(" ");
    last.text += (isApart ? " " : "") + glyph.text;
    last.end = Math.max(last.end, columnOf(glyph.x + glyph.width));
    last.right = Math.max(last.right, glyph.x + glyph.width);
  }
  return pieces.map((piece) => ({ column: piece.column, text: piece.text.trim() }));
}

const escaped = (text: string): string => text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
const bulletText = (text: string): string | undefined =>
  BULLETS.has(text.charAt(0)) ? text.slice(1).trim() : undefined;

/** Paragraphs and bullet lists of some pieces, one after the other; bullet items that follow each other, one list. */
function blocksOf(pieces: readonly Piece[]): string {
  let html = "";
  let items: string[] = [];
  const closeList = (): void => {
    if (items.length > 0) html += `<ul>${items.map((item) => `<li><p>${escaped(item)}</p></li>`).join("")}</ul>`;
    items = [];
  };
  for (const piece of pieces) {
    const item = bulletText(piece.text);
    if (item === undefined) {
      closeList();
      html += `<p>${escaped(piece.text)}</p>`;
    } else items.push(item);
  }
  closeList();
  return html;
}

/** The type of a section of these pieces. */
function sectionType(pieces: readonly Piece[]): string {
  if (pieces.length !== 2) return EQUAL[pieces.length]!;
  const at = pieces[1]!.column / columns;
  return [...TWO_COLUMNS].sort((a, b) => Math.abs(a.split - at) - Math.abs(b.split - at))[0]!.type;
}

const rows = rowsOf(page.glyphs).filter((pieces) => pieces.length > 0);
/** A section being built: its type and, per cell, its pieces; a layout section keeps where its cells start. */
interface Section {
  type: string;
  cells: Piece[][];
}
const sections: Section[] = [];
let laidOut = 0;
let joined = 0;
for (const pieces of rows) {
  const last = sections[sections.length - 1];
  if (pieces.length === 1 || pieces.length > MAX_LAYOUT_COLUMNS) {
    // A piece alone that starts on the square of a column right of the first, in the layout section just above, goes on
    // in that column: an entry's second line, the year written once for both.
    const cell =
      pieces.length === 1 && last !== undefined && last.type !== "single"
        ? last.cells.findIndex((cellPieces, index) => index > 0 && cellPieces[0]!.column === pieces[0]!.column)
        : -1;
    if (cell > 0) {
      last!.cells[cell]!.push(pieces[0]!);
      joined += 1;
    } else if (last?.type === "single") last.cells[0]!.push(...pieces);
    else sections.push({ type: "single", cells: [[...pieces]] });
    continue;
  }
  laidOut += 1;
  sections.push({ type: sectionType(pieces), cells: pieces.map((piece) => [piece]) });
}
const html = sections
  .map(
    (section) =>
      `<ac:layout-section ac:type="${section.type}">` +
      section.cells.map((cell) => `<ac:layout-cell>${blocksOf(cell)}</ac:layout-cell>`).join("") +
      "</ac:layout-section>",
  )
  .join("");
writeFileSync(out, `<ac:layout>${html}</ac:layout>`);
console.log(
  `${out}: ${rows.length} rows, ${laidOut} layout sections, ${joined} pieces joined to the column above, ` +
    `grid of ${columns} columns of ${square.toFixed(2)} pt`,
);
