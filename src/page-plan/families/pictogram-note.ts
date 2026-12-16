/** FAMILY « PICTOGRAM NOTE »: a small, roughly square pictogram with a short note of one or two lines beside it, both
 *  in one row of a column zone, the pictogram alone in its cell. The general rule published the row as one table of two
 *  cells: a bordered box around a simple note (06-sshrcs p23, the yellow pictogram and « See the Joint Initiatives
 *  section… »). The owner, 16/12/2026: two columns instead, picture then note, in page order.
 *  Decides: the condition of this family, on measured facts only. NOT here: measuring them and the block the row becomes
 *  (`../pdf-pictogram-note.ts`).
 *  Called by: `../pdf-pictogram-note.ts`.
 *
 *  Measured on 16/12/2026 over the 193 fixture PDFs, every row of two bands where one band is a picture alone (no
 *  « picture | text » row of `../pdf-aside-figures.ts` was met):
 *   - pictogram notes, 06-sshrcs (5 rows, p23, p42, p46, p49, p55, « See the Joint Initiatives section… »): picture
 *     48.95 x 49.55 pt, 2 lines, overshoot at most 1.11 pt. On the four others than p23 the heading under the row
 *     (« New in 2023-24 ») was read as the picture's caption until a caption family said no
 *     (`./heading-apart-under-image.ts`, 16/12/2026); p55 paints its pictogram twice at one place, one picture
 *     (`../pdf-pictogram-note.ts#isRepaint`).
 *   - survey callouts, 06-sshrcs (8 rows, p24 and alike): picture 48-67 pt wide, ratio 1.23, 4 to 6 lines in two
 *     paragraphs, overshoot 7.5 to 34 pt. Another kind (a statistics callout), left as a table. Also one row of two
 *     pictures beside six lines (p129, « Application rates by language… »).
 *   - 40-School p1: a 107 x 43 pt banner logo beside a two-line title; ratio 2.5.
 *   - a built page (`pdf-source.degraded`): a 100 x 100 pt picture under its one line, 140 pt above it.
 *  Each threshold below is a starting value to calibrate, between those populations. */

/** What is measured on one row of a picture alone and the lines beside it, nothing more. */
export interface PictogramNoteFacts {
  /** The picture's box, in pt. */
  readonly pictureWidth: number;
  readonly pictureHeight: number;
  /** The second reading of the picture's width: the one its image block declares (`ref.widthPt`); absent when the
   *  block declares none. */
  readonly declaredWidth: number | undefined;
  /** The note's visual lines. */
  readonly noteLines: number;
  /** The second reading of the note's lines: its distinct baselines. */
  readonly noteBaselines: number;
  /** How far the note's ink reaches past the picture's height band, above or below, in pt; 0 when it stays inside. */
  readonly overshoot: number;
}

/** A page where the family was seen: the note that must stand alone in its column, beside the picture. */
export interface PictogramNoteSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The note's text, whole. */
  readonly note: string;
  /** The heading right after the row, when the page has one: it must stay a heading there, out of the picture's cell. */
  readonly headingAfter?: string;
  readonly date: string;
  readonly why: string;
}

/** Starting values to calibrate. Larger on a side: no pictogram (pictograms 48.95 pt; the logo 107, the built picture
 *  100). */
const MAX_SIDE_PT = 72;
/** Longer side over shorter side, at most (pictograms 1.01, survey icons 1.23; the banner logo 2.5). */
const MAX_RATIO = 1.5;
/** Lines of the note, at most (pictogram notes 2; survey callouts 4 to 6). */
const MAX_NOTE_LINES = 2;
/** How far the note may reach past the picture's height (pictogram notes 1.11 at most; survey callouts 7.5 and more). */
const MAX_OVERSHOOT_PT = 3;
/** The two readings of the picture's width agree within this. */
const WIDTH_AGREEMENT_PT = 1;

export const PICTOGRAM_NOTE = {
  name: "pictogram note",
  applies: (facts: PictogramNoteFacts): boolean => {
    const { pictureWidth: width, pictureHeight: height, declaredWidth, noteLines } = facts;
    const readingsAgree =
      declaredWidth !== undefined &&
      Math.abs(declaredWidth - width) <= WIDTH_AGREEMENT_PT &&
      noteLines === facts.noteBaselines;
    return (
      readingsAgree &&
      Math.min(width, height) > 0 &&
      Math.max(width, height) <= MAX_SIDE_PT &&
      Math.max(width, height) / Math.min(width, height) <= MAX_RATIO &&
      noteLines >= 1 &&
      noteLines <= MAX_NOTE_LINES &&
      facts.overshoot <= MAX_OVERSHOOT_PT
    );
  },
  specimens: [
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 23,
      note: "See the Joint Initiatives section for additional postdoctoral awards and supplements granted through partnered initiatives.",
      date: "2026-12-16",
      why: "the owner: a bordered one-row table around a simple note; two columns, picture then note",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 42,
      note: "See the Joint Initiatives section for IDGs awarded under the Belmont Forum and Department of National Defence Research Initiative.",
      headingAfter: "New in 2023-24",
      date: "2026-12-16",
      why: "same pictogram and note as p23; its heading was read as the picture's caption until 16/12/2026",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 46,
      note: "See the Joint Initiatives section for Partnership Grants awarded under the Canada Foundation for Innovation (CFI) John R. Evans Leaders Fund.",
      headingAfter: "New in 2023-24",
      date: "2026-12-16",
      why: "same pictogram and note as p23; its heading was read as the picture's caption until 16/12/2026",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 49,
      note: "See the Joint Initiatives section for Partnership Development Grants awarded under the Belmont Forum and Mitacs Accelerate.",
      headingAfter: "New in 2023-24",
      date: "2026-12-16",
      why: "same pictogram and note as p23; its heading was read as the picture's caption until 16/12/2026",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 55,
      note: "See the Joint Initiatives section for Connections Grants awarded under the Initiative for Digital Citizen Research.",
      headingAfter: "New in 2023-24",
      date: "2026-12-16",
      why: "same as p42, and the pictogram painted twice at one place: one picture",
    },
  ] satisfies readonly PictogramNoteSpecimen[],
} as const;
