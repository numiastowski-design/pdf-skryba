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

export const SIDE_BY_SIDE_BLOCKS_SPECIMENS: readonly RowFamilySpecimen[] = [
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
];

/** 2. FRAMED: a zone of one cut whose text stands, on each side, inside one closed rectangle the PDF draws, the two
 *  rectangles apart on either side of the cut. 47-GrandSoissons p29, p33, p37 (once its turned pages read as shown):
 *  « Emprunteur : … / N° du Contrat de Prêt … / Opération … / Produit … » framed left, « Capital prêté … / Taux
 *  actuariel … / Taux effectif global … » framed right, their lines at other heights; read as a table, the lines of the
 *  two frames came out paired across. The owner, 17/12/2026: one row, two cells, one line per line. No threshold. */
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

/** Whether a zone of one cut is two framed blocks side by side: every text inside a frame wholly left of the cut or
 *  one wholly right of it, both sides holding some. */
export function isFramedSideBySide(
  zoneCuts: readonly number[],
  frames: readonly Frame[],
  pieces: readonly PlacedPiece[],
): boolean {
  if (zoneCuts.length !== 1 || pieces.length === 0) return false;
  const [cut] = zoneCuts as [number];
  const left = frames.filter((frame) => frame.xRight <= cut);
  const right = frames.filter((frame) => frame.xLeft >= cut);
  if (left.length === 0 || right.length === 0) return false;
  // Stops at the first piece outside every frame: a page of many runs reads few of them.
  let [isLeftHeld, isRightHeld] = [false, false];
  for (const piece of pieces) {
    if (left.some((frame) => holds(frame, piece))) isLeftHeld = true;
    else if (right.some((frame) => holds(frame, piece))) isRightHeld = true;
    else return false;
  }
  return isLeftHeld && isRightHeld;
}

const crosses = (piece: Piece, x: number): boolean => piece.xMin < x && piece.xMax > x;

/** Whether a zone of one cut is blocks side by side: the coordinate table's one separator is crossed by a text of the
 *  zone, the zone's own cut by none. */
export function isSideBySideBlocks(
  zoneCuts: readonly number[],
  tableCuts: readonly number[],
  pieces: readonly Piece[],
): boolean {
  if (zoneCuts.length !== 1 || tableCuts.length !== 1) return false;
  const [own] = zoneCuts as [number];
  const [read] = tableCuts as [number];
  return pieces.some((piece) => crosses(piece, read)) && !pieces.some((piece) => crosses(piece, own));
}
