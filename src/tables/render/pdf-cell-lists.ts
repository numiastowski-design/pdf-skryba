/**
 * THE LISTS OF A TABLE CELL, and the blocks of a cell's text. A Word cell holding a list drew its bullets as text
 * (« • »): the cell came out as one paragraph, the bullets in it, and Confluence and Rovo saw no list (07-moj p20,
 * 09/12/2026). The page flow's simple run (`lists/bullet-runs.ts`) is applied to the logical lines of the cell, with the
 * same conditions; what opens an item is read by `./cell-list-leads.ts`.
 *  - The items of one level share one marker x, one text x and one kind of marker (one bullet glyph, or numbers that
 *    follow exactly: an ordered list from its first number, 10-lpc p31, 17/12/2026).
 *  - NESTING (17/12/2026, 07-moj p12-p23): an item whose marker stands at or past the item text of the level above, or
 *    right of its marker with its text right of its text and another glyph, opens a list inside that item (« o » under
 *    « • »); an item back at an open level's marker x closes the deeper ones. A numbered level does not nest, as in the
 *    page flow.
 *  - A line at an open level's text x goes on with that level's last item; a line farther right is a sub-clause of the
 *    deepest item (10-lpc p31: unmarked clauses under « 5. »). A line left of the list, or back at its marker x after a
 *    blank line or on a capital under a hanging list (10-lpc p31: « Declarations »), closes it. A new marker left of the
 *    list opens another list after a blank line (07-moj p14), or when the list it leaves would nest in it (07-moj p13).
 *    Any other position is unreadable and the whole cell abstains (bias: a missed list loses no text, a false one lies).
 *  - A one-item list stands only when its bullet is a tab from its text (as the page flow's lone item, 10-lpc p33); a
 *    lone number stays text.
 *  - Wrapped lines back under the bullet: family `../families/flush-cell-bullets.ts` (10-lpc p26).
 *
 * WRITTEN LIMIT (17/12/2026): a list split over several ROWS of the grid is read row by row, and a wrapped line in a row
 * of its own is no item's. Only the grid can tell; no word is lost. Its first specimen, 38-SOP-Video-Appraisals p3 (a
 * framed box whose grid cut one row per text line), is read as ONE cell since the family `../families/outlined-block.ts`
 * (17/12/2026), and publishes one list of two items.
 *
 * NOT here: the logical lines (`./cell-text.ts`), the paragraphs and line breaks between them
 * (`./pdf-cell-paragraphs.ts#cellParagraphs`), the inlines and images (`./pdf-table-render.ts`). Pure.
 * Called by: `./pdf-table-render.ts`.
 */
import type { Inline, IRBlock } from "doc-ir";

import type { CellLine } from "./cell-text";
import { isLetterMarker, type DrawnBulletLine } from "../../lists";
import { type CellLead, PAINTED_MARKER, readLead } from "./cell-list-leads";
import { FLUSH_CELL_BULLETS } from "../families/flush-cell-bullets";
import { SAME_LINE_PT } from "../rules";
import { type CellParagraph, cellParagraphs } from "./pdf-cell-paragraphs";

/** Where a cell's text block sits on the page: what an image in the cell is ordered against. */
export interface CellBlockBox {
  middle: number;
  top: number;
  bottom: number;
}

type ItemPart = { kind: "lines"; lines: CellLine[] } | { kind: "list"; list: ListNode };
interface ListNode {
  leads: CellLead[];
  /** Each item's parts, and the line it was read from (given back when the list does not stand). */
  items: { parts: ItemPart[]; source: CellLine }[];
}
interface Level {
  list: ListNode;
  glyph: string;
  markerLeft: number;
  textLeft: number;
}
type Piece = { kind: "text"; lines: CellLine[] } | { kind: "list"; list: ListNode };

const near = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_LINE_PT;
const isOrdered = (glyph: string): boolean => glyph.startsWith("#");
const OPENS_ON_CAPITAL = /^\p{Lu}/u;

/** The parts of the last item of a level. */
const lastParts = (level: Level): ItemPart[] => level.list.items[level.list.items.length - 1]!.parts;

/** Appends a plain line to an item, after its nested list if it has one. */
function appendLine(parts: ItemPart[], line: CellLine): void {
  const last = parts[parts.length - 1];
  if (last?.kind === "lines") last.lines.push(line);
  else parts.push({ kind: "lines", lines: [line] });
}

const levelOf = (list: ListNode, lead: CellLead): Level => ({
  list,
  glyph: lead.glyph,
  markerLeft: lead.markerLeft,
  textLeft: lead.textLeft,
});

/** Reads the cell's lines, one by one, into prose and lists. */
class CellListReader {
  readonly pieces: Piece[] = [];
  private levels: Level[] = [];
  private blankSeen = false;

  constructor(private readonly drawn: ((line: DrawnBulletLine) => boolean) | undefined) {}

  /** `false` when the line sits where no reading holds. */
  read(line: CellLine): boolean {
    const lead = readLead(line, this.drawn);
    if (lead === "unreadable") return false;
    if (line.text.trim() === "") {
      if (this.levels.length > 0) this.blankSeen = true;
      else this.text(line);
      return true;
    }
    const readable = lead === undefined ? this.plain(line) : this.lead(lead, line);
    this.blankSeen = false;
    return readable;
  }

  private openList(lead: CellLead, source: CellLine): void {
    const list: ListNode = { leads: [], items: [] };
    this.pieces.push({ kind: "list", list });
    this.levels = [levelOf(list, lead)];
    this.addItem(this.levels[0]!, lead, source);
  }

  private addItem(level: Level, lead: CellLead, source: CellLine): void {
    level.list.leads.push(lead);
    level.list.items.push({ parts: [{ kind: "lines", lines: [lead.item] }], source });
  }

  private text(line: CellLine): void {
    this.levels = [];
    const last = this.pieces[this.pieces.length - 1];
    if (last?.kind === "text") last.lines.push(line);
    else this.pieces.push({ kind: "text", lines: [line] });
  }

  private lead(lead: CellLead, source: CellLine): boolean {
    const deepest = this.levels[this.levels.length - 1];
    if (deepest === undefined) {
      this.openList(lead, source);
      return true;
    }
    const open = this.levels.findIndex((level) => near(level.markerLeft, lead.markerLeft));
    if (open >= 0) {
      const level = this.levels[open]!;
      if (level.glyph !== lead.glyph || !near(level.textLeft, lead.textLeft)) return false;
      this.levels.length = open + 1;
      this.addItem(level, lead, source);
      return true;
    }
    // Deeper: the marker at or past the item text above (the page flow's rule), or right of the marker above with its
    // text right of the text above and ANOTHER glyph (07-moj p23: « o » at 206.1 under « • » at 188.1, text 210.8).
    const indented =
      lead.markerLeft > deepest.markerLeft + SAME_LINE_PT && lead.textLeft > deepest.textLeft + SAME_LINE_PT;
    if (lead.markerLeft >= deepest.textLeft - SAME_LINE_PT || (indented && lead.glyph !== deepest.glyph)) {
      if (isOrdered(deepest.glyph) || isOrdered(lead.glyph)) return false;
      const list: ListNode = { leads: [], items: [] };
      lastParts(deepest).push({ kind: "list", list });
      this.levels.push(levelOf(list, lead));
      this.addItem(this.levels[this.levels.length - 1]!, lead, source);
      return true;
    }
    // Left of the list: another list after a blank line, or the outer level of a list the page cut, whose inner items
    // opened the cell (07-moj p13: « o » items, then « • C should consider: », its text left of the « o »).
    const root = this.levels[0]!;
    const outer = root.markerLeft >= lead.textLeft - SAME_LINE_PT;
    if (lead.markerLeft < root.markerLeft - SAME_LINE_PT && (this.blankSeen || outer)) {
      this.openList(lead, source);
      return true;
    }
    return false;
  }

  private plain(line: CellLine): boolean {
    const deepest = this.levels[this.levels.length - 1];
    if (deepest === undefined) {
      this.text(line);
      return true;
    }
    const open = this.levels.findIndex((level) => near(level.textLeft, line.left));
    if (open >= 0) {
      this.levels.length = open + 1;
      appendLine(lastParts(this.levels[open]!), line);
      return true;
    }
    if (line.left > deepest.textLeft + SAME_LINE_PT) {
      lastParts(deepest).push({ kind: "lines", lines: [line] });
      return true;
    }
    const root = this.levels[0]!;
    const hanging = !root.list.leads.some((lead) => lead.flush);
    // Back at the bullet: prose after a blank line, or a capital under a hanging list; a lowercase line there may be the
    // item's own wrap, unreadable.
    const backAtMarker =
      near(line.left, root.markerLeft) && (this.blankSeen || (hanging && OPENS_ON_CAPITAL.test(line.text.trim())));
    if (line.left < root.markerLeft - SAME_LINE_PT || backAtMarker) {
      this.text(line);
      return true;
    }
    return false;
  }
}

/** Do the list's numbers follow exactly, at every level? */
const numbersFollow = (list: ListNode): boolean =>
  list.leads.every((lead, k) => lead.value === undefined || lead.value === list.leads[0]!.value! + k) &&
  list.items.every(({ parts }) => parts.every((part) => part.kind === "lines" || numbersFollow(part.list)));

/** Every lead of the list, nested ones included. */
const leadsOf = (list: ListNode): CellLead[] =>
  list.items.flatMap(({ parts }, k) => [
    list.leads[k]!,
    ...parts.flatMap((part) => (part.kind === "list" ? leadsOf(part.list) : [])),
  ]);

/** A one-item list stands when its bullet is a tab from its text; a lone number or a lone dash never
 *  (`lists/dashed-items.ts`: two dashes at one x at least). */
const stands = (list: ListNode): boolean =>
  list.items.length > 1 ||
  (list.leads[0]!.value === undefined && list.leads[0]!.tabbed && list.leads[0]!.dash !== true);

/** A list that does not stand, given back as the lines it was read from. */
const flatLines = (list: ListNode): CellLine[] =>
  list.items.flatMap(({ parts, source }) =>
    parts.flatMap((part, k) => {
      if (part.kind === "list") return flatLines(part.list);
      return k === 0 ? [source, ...part.lines.slice(1)] : part.lines;
    }),
  );

/** The cell's lines cut into prose and lists, or `undefined` when the cell holds no list it can read. */
function piecesOf(
  lines: readonly CellLine[],
  drawn: ((line: DrawnBulletLine) => boolean) | undefined,
): Piece[] | undefined {
  const reader = new CellListReader(drawn);
  if (!lines.every((line) => reader.read(line))) return undefined;
  const pieces: Piece[] = [];
  for (const piece of reader.pieces) {
    const last = pieces[pieces.length - 1];
    let texts: CellLine[] | undefined;
    if (piece.kind === "text") texts = piece.lines;
    else if (!stands(piece.list)) texts = flatLines(piece.list);
    if (texts === undefined) pieces.push(piece);
    else if (last?.kind === "text") last.lines.push(...texts);
    else pieces.push({ kind: "text", lines: [...texts] });
  }
  const lists = pieces.flatMap((piece) => (piece.kind === "list" ? [piece.list] : []));
  if (lists.length === 0 || !lists.every(numbersFollow)) return undefined;
  const proseLefts = pieces.flatMap((piece) =>
    piece.kind === "text" ? piece.lines.filter((line) => line.text.trim() !== "").map((line) => line.left) : [],
  );
  const refused = (lead: CellLead): boolean =>
    lead.flush && !FLUSH_CELL_BULLETS.applies({ markerLeft: lead.markerLeft, proseLefts });
  return lists.some((list) => leadsOf(list).some(refused)) ? undefined : pieces;
}

/** The blocks of a cell's text, one box per block: its paragraphs, and its lists when it holds readable ones; and the
 *  markers those lists removed that a letter check counts (`lists/bullet-runs.ts#isLetterMarker`). */
export function cellTextBlocks(
  lines: readonly CellLine[],
  inlinesOf: (paragraph: CellParagraph) => Inline[],
  /** A bullet the page paints before a line (`lists/pdf-drawn-bullets.ts`); absent, none. */
  drawn?: (line: DrawnBulletLine) => boolean,
): { blocks: IRBlock[]; boxes: CellBlockBox[]; removedMarkers: string[] } {
  const paragraph = (text: CellParagraph): IRBlock => ({ kind: "paragraph", inlines: inlinesOf(text) });
  const blocks: IRBlock[] = [];
  const boxes: CellBlockBox[] = [];
  const removedMarkers: string[] = [];
  const listBlock = (list: ListNode, seen: CellParagraph[]): IRBlock => {
    const first = list.leads[0]!.value;
    // « painted » is no text of the page (`./cell-list-leads.ts`): nothing was removed.
    for (const { glyph } of list.leads)
      if (glyph !== PAINTED_MARKER && isLetterMarker(glyph)) removedMarkers.push(glyph);
    const items = list.items.map(({ parts }) =>
      parts.flatMap((part): IRBlock[] => {
        if (part.kind === "list") return [listBlock(part.list, seen)];
        const texts = cellParagraphs(part.lines);
        seen.push(...texts);
        return texts.map(paragraph);
      }),
    );
    return {
      kind: "list",
      ordered: first !== undefined,
      items,
      ...(first !== undefined && first !== 1 ? { start: first } : {}),
    };
  };
  for (const piece of piecesOf(lines, drawn) ?? [{ kind: "text", lines: [...lines] }]) {
    if (piece.kind === "text") {
      const texts = cellParagraphs(piece.lines);
      blocks.push(...texts.map(paragraph));
      boxes.push(...texts);
      continue;
    }
    const seen: CellParagraph[] = [];
    blocks.push(listBlock(piece.list, seen));
    const [first, last] = [seen[0]!, seen[seen.length - 1]!];
    boxes.push({ middle: first.middle, top: first.top, bottom: last.bottom });
  }
  return { blocks, boxes, removedMarkers };
}
