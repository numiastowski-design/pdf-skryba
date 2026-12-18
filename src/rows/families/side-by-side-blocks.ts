/** FAMILY « BLOCKS SIDE BY SIDE », two forms.
 *  1. A zone of two columns whose white no text crosses, where the table read by the
 *  coordinates of its text (`tables/coordinates/coordinate-table.ts`) puts its separator ELSEWHERE, across a line of
 *  the zone (it lets a few lines cross, rule 1). The two readings of the columns disagree: the zone is no table, it
 *  stays as the page columns found it, and is published as one row of two cells (`page-plan/pdf-image-anchors.ts`).
 *  38-SOP p7, « Contacts »: the Responsible Officer's block (ten lines) beside the Clinical Lead Appraiser's (three),
 *  the gutter at 289 pt; the coordinate table cut at 252 pt, through « East Midlands Forensic Pathology Unit »
 *  (56.7 to 262.9 pt), and paired the blocks line by line. The owner, 17/12/2026: one row, two cells, each block whole.
 *  Decides: the condition of this family. NOT here: the zones (`../pdf-row-zones.ts#tableZones`, the caller), the
 *  coordinate table.
 *  No threshold: a text crosses a separator or does not. */

import type { DeclaredZone } from "../../model";

/** A piece of text of the zone: its x extent. */
interface Piece {
  readonly xMin: number;
  readonly xMax: number;
}

/** A page where the family was seen. */
export interface RowFamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1. */
  readonly page: number;
  readonly date: string;
  readonly why: string;
}

/** What is measured on a zone of one cut, nothing more, in either form: the family is written in these facts only.
 *  CROSSED (form 1): the zone's cuts and the coordinate table's, and which of the two lines a text of the zone crosses
 *  (each read when there is one line only). FRAMED (form 2): the zone's cuts, its texts, the frames on each side of its
 *  cut, and whether every text stands in a frame on its own side (read up to the first that does not), each side
 *  holding some. */
export type SideBySideFacts =
  | {
      readonly form: "crossed";
      readonly zoneCuts: number;
      readonly tableCuts: number;
      readonly tableCutCrossed: boolean;
      readonly zoneCutCrossed: boolean;
    }
  | {
      readonly form: "framed";
      readonly zoneCuts: number;
      readonly pieces: number;
      readonly framesLeft: number;
      readonly framesRight: number;
      readonly everyPieceHeld: boolean;
      readonly leftHeld: boolean;
      readonly rightHeld: boolean;
    };

export const SIDE_BY_SIDE_BLOCKS = {
  name: "blocks side by side",
  /** What the family decides when it applies: the zone is no table, but one row of cells, each block whole. */
  decision: "one row of cells",
  applies: (facts: SideBySideFacts): boolean =>
    facts.form === "crossed"
      ? facts.zoneCuts === 1 && facts.tableCuts === 1 && facts.tableCutCrossed && !facts.zoneCutCrossed
      : facts.zoneCuts === 1 &&
        facts.pieces > 0 &&
        facts.framesLeft > 0 &&
        facts.framesRight > 0 &&
        facts.everyPieceHeld &&
        facts.leftHeld &&
        facts.rightHeld,
  specimens: [
    {
      file: "pdf/38-SOP-Video-Appraisals-Word365.pdf",
      page: 7,
      date: "2026-12-17",
      why: "the owner: the two contact blocks as one row of two cells, each whole",
    },
    {
      file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
      page: 29,
      date: "2026-12-17",
      why: "the owner: the two framed boxes as one row of two cells, one line per line (also p33, p37)",
    },
  ] as readonly RowFamilySpecimen[],
};

/** 2. FRAMED: a zone of one cut whose text stands, on each side, inside one closed rectangle the PDF draws, the two
 *  rectangles apart on either side of the cut. 47-GrandSoissons p29, p33, p37 (once its turned pages read as shown):
 *  « Emprunteur : … / N° du Contrat de Prêt … / Opération … / Produit … » framed left, « Capital prêté … / Taux
 *  actuariel … / Taux effectif global … » framed right, their lines at other heights; read as a table, the lines of the
 *  two frames came out paired across. The owner, 17/12/2026: one row, two cells, one line per line. A frame's side is
 *  that of its middle: the cut may run on a frame's stroke (p29 merged with the turned pages' reading: the cut at
 *  496.4 pt, the right frame opening at 496.1). No threshold. */
/*  ⚠️ WRITTEN LIMIT (17/12/2026), 47-GrandSoissons p29-p40 read as shown: the owner's order is the letterhead block,
 *  the title « Tableau d'Amortissement » with « En Euros », « Edité … 22/08/2022 », the two frames, the table, the
 *  « (*) » note, the footer, then « 1/4 ». Two parts of it are not reached. The HEADER stands in three columns (the
 *  letterhead from 56.7 pt, the title 348.2-493.7 pt, « Edité … » 703.1-785.2 pt) but the page columns find one cut
 *  only, at 288.6 pt: the title and « Edité … » share the right side, « Edité … » (baseline 443.5) one point above the
 *  title (442.5) and read first; without a picture in the zone (p33, p37, p40) its lines interleave with the
 *  letterhead's. The FOOTER (p33): « 1/4 » stands right of the address, its baseline 27.0 between the second address
 *  line (34.3) and the third (24.4), the turned margin text « PR0090… » at 25.3: read by height, « 1/4 » and
 *  « PR0090… » come before « hauts-de-france@… ». Both need a cut the page columns do not find on so few lines; not
 *  changed here. */
export interface Frame {
  readonly xLeft: number;
  readonly xRight: number;
  readonly yBottom: number;
  readonly yTop: number;
}

/** A piece of text with its baseline, for the framed form. */
interface PlacedPiece extends Piece {
  readonly baseline: number;
}

const holds = (frame: Frame, piece: PlacedPiece): boolean =>
  piece.xMin >= frame.xLeft &&
  piece.xMax <= frame.xRight &&
  piece.baseline >= frame.yBottom &&
  piece.baseline <= frame.yTop;

/** The facts of a zone of one cut read in the framed form. */
function framedFacts(
  zoneCuts: readonly number[],
  frames: readonly Frame[],
  pieces: readonly PlacedPiece[],
): SideBySideFacts {
  const facts = {
    form: "framed" as const,
    zoneCuts: zoneCuts.length,
    pieces: pieces.length,
    framesLeft: 0,
    framesRight: 0,
    everyPieceHeld: false,
    leftHeld: false,
    rightHeld: false,
  };
  if (zoneCuts.length !== 1 || pieces.length === 0) return facts;
  const [cut] = zoneCuts as [number];
  const left = frames.filter((frame) => frame.xLeft + frame.xRight < 2 * cut);
  const right = frames.filter((frame) => frame.xLeft + frame.xRight > 2 * cut);
  const sides = { ...facts, framesLeft: left.length, framesRight: right.length };
  if (left.length === 0 || right.length === 0) return sides;
  // Stops at the first piece outside every frame: a page of many runs reads few of them.
  let [isLeftHeld, isRightHeld] = [false, false];
  for (const piece of pieces) {
    if (piece.xMax <= cut && left.some((frame) => holds(frame, piece))) isLeftHeld = true;
    else if (piece.xMin >= cut && right.some((frame) => holds(frame, piece))) isRightHeld = true;
    else return { ...sides, leftHeld: isLeftHeld, rightHeld: isRightHeld };
  }
  return { ...sides, everyPieceHeld: true, leftHeld: isLeftHeld, rightHeld: isRightHeld };
}

/** Whether a zone of one cut is two framed blocks side by side: every text inside a frame and on that frame's side of
 *  the cut, both sides holding some. */
export const isFramedSideBySide = (
  zoneCuts: readonly number[],
  frames: readonly Frame[],
  pieces: readonly PlacedPiece[],
): boolean => SIDE_BY_SIDE_BLOCKS.applies(framedFacts(zoneCuts, frames, pieces));

const crosses = (piece: Piece, x: number): boolean => piece.xMin < x && piece.xMax > x;

/** Whether a zone of one cut is blocks side by side: the coordinate table's one separator is crossed by a text of the
 *  zone, the zone's own cut by none. */
export function isSideBySideBlocks(
  zoneCuts: readonly number[],
  tableCuts: readonly number[],
  pieces: readonly Piece[],
): boolean {
  const crossedAt = (cuts: readonly number[]): boolean =>
    cuts.length === 1 && pieces.some((piece) => crosses(piece, cuts[0]!));
  return SIDE_BY_SIDE_BLOCKS.applies({
    form: "crossed",
    zoneCuts: zoneCuts.length,
    tableCuts: tableCuts.length,
    tableCutCrossed: crossedAt(tableCuts),
    zoneCutCrossed: crossedAt(zoneCuts),
  });
}

/** A run of the page, as the zones read it. */
interface PageRun {
  readonly x: number;
  readonly width: number;
  readonly y: number;
}

/** The zone of two framed blocks side by side (form 2), stretched to its frames' height and marked `blocks`; undefined
 *  when the form does not hold. The page columns may find the cut over the shorter frame only: 47 p29's zone stopped at
 *  312.9 pt, the right frame's foot, and left « Produit : … » (y 304) of the left frame below it. Every text of the
 *  stretched band must still stand in a frame on its side of the cut. */
export function framedZone(
  zone: DeclaredZone,
  frames: readonly Frame[],
  runs: readonly PageRun[],
): DeclaredZone | undefined {
  if (frames.length < 2 || zone.cuts.length !== 1) return undefined;
  const placed = (from: number, to: number): PlacedPiece[] =>
    runs
      .filter((run) => run.y >= from && run.y <= to)
      .map((run) => ({ xMin: run.x, xMax: run.x + run.width, baseline: run.y }));
  if (!isFramedSideBySide(zone.cuts, frames, placed(zone.bottom, zone.top))) return undefined;
  const met = frames.filter((frame) => frame.yBottom <= zone.top && frame.yTop >= zone.bottom);
  const bottom = met.reduce((lowest, frame) => Math.min(lowest, frame.yBottom), zone.bottom);
  const top = met.reduce((highest, frame) => Math.max(highest, frame.yTop), zone.top);
  return isFramedSideBySide(zone.cuts, frames, placed(bottom, top))
    ? { ...zone, bottom, top, blocks: true }
    : undefined;
}
