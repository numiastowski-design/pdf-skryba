/** CASE FAMILIES OF THE COLUMNS: named layouts, each born from a real page, decided AFTER the general column search
 *  (`../page-columns.ts#findPageColumns`) and over it (the trajectory decided on 13/12/2026: every new case becomes a
 *  family; later, their specimens train a small embedded model).
 *  Decides: which family, if any, a framed box's measured facts fall in, and the column line it draws, marked with the
 *  box's side.
 *  Also gathers those facts from the page's boxes (`frameFactsOf`).
 *  NOT here: the general column rules (`../page-columns.ts`), finding the framed boxes (the table regions the detector
 *  hands in, `../pdf-page-columns.ts#tableBoxes`).
 *  Called by: `../pdf-page-columns.ts#pageColumnsOf`. */
import type { ColumnBox, ColumnLine, ColumnText } from "../page-columns";
import { SAME_ROW_PT } from "../rules";
import { FRAMED_SIDE_BOX } from "./framed-side-box";

/** What is measured around one framed box, nothing more: a family is written in these facts only. */
export interface FrameFacts {
  /** The box's width as a share of the page's. */
  readonly widthShare: number;
  /** Lines of text (distinct baselines) inside the box. */
  readonly linesInside: number;
  /** Lines of text beside the box, on the page's other side, within the box's height. */
  readonly linesBeside: number;
  /** Whether a text within the box's height reaches over the box's near edge. */
  readonly crossed: boolean;
  /** The white between the text beside and the box, in pt. */
  readonly gap: number;
}

/** A page where the family was seen: the box's text must stay whole, the text beside it apart. */
export interface ColumnFamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The start of the block that must carry the box's first lines together. */
  readonly boxWhole: string;
  /** A block beside the box that must stand alone. */
  readonly besideAlone: string;
  readonly date: string;
  readonly why: string;
}

export interface ColumnFamily {
  readonly name: string;
  readonly applies: (facts: FrameFacts) => boolean;
  readonly specimens: readonly ColumnFamilySpecimen[];
}

export const COLUMN_FAMILIES: readonly ColumnFamily[] = [FRAMED_SIDE_BOX];

/** Which side of the page a box stands on, and the text beside it on the other side within its height. */
interface Beside {
  readonly right: boolean;
  /** The edge of the beside text nearest the box. */
  readonly edge: number;
  readonly facts: FrameFacts;
}

const baselines = (texts: readonly ColumnText[]): number =>
  new Set(texts.map((text) => Math.round(text.baseline / SAME_ROW_PT))).size;

const centreInside = (text: ColumnBox, box: ColumnBox): boolean => {
  const x = (text.xMin + text.xMax) / 2;
  const y = (text.yMin + text.yMax) / 2;
  return x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax;
};

/** The facts around one framed box, and where the text beside it ends. */
export function frameFactsOf(box: ColumnBox, texts: readonly ColumnText[], page: ColumnBox): Beside {
  const right = (box.xMin + box.xMax) / 2 > (page.xMin + page.xMax) / 2;
  const near = right ? box.xMin : box.xMax;
  const inside = texts.filter((text) => centreInside(text, box));
  const level = texts.filter(
    (text) => !centreInside(text, box) && text.baseline >= box.yMin && text.baseline <= box.yMax,
  );
  const beside = level.filter((text) => (right ? text.xMax <= near : text.xMin >= near));
  const crossed = level.some((text) => text.xMin < near && text.xMax > near);
  let edge = right ? -Infinity : Infinity;
  for (const text of beside) edge = right ? Math.max(edge, text.xMax) : Math.min(edge, text.xMin);
  const width = page.xMax - page.xMin;
  return {
    right,
    edge,
    facts: {
      widthShare: width > 0 ? (box.xMax - box.xMin) / width : 1,
      linesInside: baselines(inside),
      linesBeside: baselines(beside),
      crossed,
      gap: beside.length === 0 ? 0 : right ? near - edge : edge - near,
    },
  };
}

/** The page's column lines with every framed box a family holds drawn as its own column: one line in the white between
 *  the box and the text beside it, from the box's top to its bottom, marked with the box's side (`ColumnLine.framedBox`:
 *  its zone is published as columns, the box alone framed, `page-plan/pdf-side-box.ts`). The general search's lines in
 *  that white, over that height, are replaced: the new line also covers their reach. */
export function withFamilyColumns(
  columns: readonly ColumnLine[],
  boxes: readonly ColumnBox[],
  texts: readonly ColumnText[],
  page: ColumnBox,
): ColumnLine[] {
  let out = [...columns];
  for (const box of boxes) {
    const { right, edge, facts } = frameFactsOf(box, texts, page);
    if (!COLUMN_FAMILIES.some((family) => family.applies(facts))) continue;
    const near = right ? box.xMin : box.xMax;
    const [from, to] = right ? [edge, near] : [near, edge];
    const replaced = out.filter(
      (line) => line.x >= from && line.x <= to && line.bottom <= box.yMax && line.top >= box.yMin,
    );
    out = out.filter((line) => !replaced.includes(line));
    out.push({
      x: (edge + near) / 2,
      top: Math.max(box.yMax, ...replaced.map((line) => line.top)),
      bottom: box.yMin,
      framedBox: right ? "right" : "left",
    });
  }
  return out.sort((a, b) => a.x - b.x || b.top - a.top);
}
