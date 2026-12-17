/** FAMILY « FILL-IN FORM »: a ruled grid of labels and, beside them, the blank fields to be written in by hand. The general one-text-column rule published it flat (26/10/2026, aimed at framed code boxes);
 *  the owner, 13/12/2026: « plus logique en table ».
 *  WIDENED 16/12/2026 (06-homes p5, p8): a form may hold SEVERAL label columns (« Organisation Name | ⎵ | Organisation
 *  Code | ⎵ ») and BANNERS, rows of text across the whole form (« Please ensure that… »). A banner's text lies in the
 *  field's column too, so « the column carries nothing » missed both; the field is now read on the cells: a column whose
 *  every cell is blank, banners left out. Its blanks were dropped (the render's empty columns, then doc-ir's), and the
 *  first label row published as a header.
 *  WIDENED 17/12/2026 (sample_2653, sample_2666, sample_5233 p1; 10-lpc p32): a form whose blanks no stroke divides from
 *  its labels: lines to write on that start past the labels, inside a frame, and a ruled answer column at the foot of
 *  a frame of prose. Their column is read upstream (`../refine/ruled-fields.ts`, `../detect/frame-contents.ts`); the
 *  condition here is unchanged.
 *  Decides: the condition and the decision of this family, what a blank field is (`fieldColumnsOf`), and which rows of a
 *  form are its header (`formHeaderRows`). NOT here: where families apply (`./index.ts`).
 *  Called by: `./index.ts`, `../render/pdf-table-render.ts`. */
import type { CaseFamily } from "./index";

/** A cell as the render built it: where it lies in the grid (merges applied) and whether it holds anything. */
export interface BuiltCell {
  readonly col: number;
  readonly colspan: number;
  readonly filled: boolean;
}

/** Starting value to calibrate: the blank fields together, as a share of the grid's width. Measured on every ruled grid
 *  of the fixtures (761, 16/12/2026): the forms 0.496 to 0.765 (06-homes p5, p6, p8; 10-lpc ×3); every other grid 0.181
 *  at most (16-exactitude, a one-row header whose first box is empty). */
const MIN_BLANK_SHARE = 0.25;
/** Starting value to calibrate: a blank column narrower than this share of the grid is a sliver left by rules that do not
 *  align, not a field. Measured (16/12/2026): slivers 0.010 to 0.035, fields 0.120 to 0.758; between them, one empty
 *  last column of a version table, 0.066 (38-SOP), that the share above keeps out. */
const MIN_FIELD_SHARE = 0.05;
/** One field is a framed label, not a form (the rule said « two rows » until 16/12/2026; a form row may hold two). */
const MIN_FIELDS = 2;

/** A cell that spans every column carrying content: a banner across the form, never a label nor a field. */
const isBanner = (cell: BuiltCell, contentColumns: ReadonlySet<number>): boolean =>
  cell.colspan > 1 && [...contentColumns].every((col) => col >= cell.col && col < cell.col + cell.colspan);

/** The columns of the blank FIELDS: some cell other than a banner covers the column, and every such cell is blank; and
 *  the column is not a sliver (`MIN_FIELD_SHARE`). */
export function fieldColumnsOf(
  columnWidths: readonly number[],
  contentColumns: ReadonlySet<number>,
  rows: readonly (readonly BuiltCell[])[],
): Set<number> {
  const width = columnWidths.reduce((sum, columnWidth) => sum + columnWidth, 0);
  const cellsOver = (col: number): BuiltCell[] =>
    rows.flatMap((row) =>
      row.filter((cell) => !isBanner(cell, contentColumns) && col >= cell.col && col < cell.col + cell.colspan),
    );
  const fields = new Set<number>();
  columnWidths.forEach((columnWidth, col) => {
    const over = cellsOver(col);
    if (width > 0 && columnWidth / width >= MIN_FIELD_SHARE && over.length > 0 && over.every((cell) => !cell.filled))
      fields.add(col);
  });
  return fields;
}

/** A blank cell over a field's column (`fieldColumnsOf`): a blank to fill, not a sliver. */
const isBlankToFill = (cell: BuiltCell, fieldColumns: ReadonlySet<number>): boolean =>
  !cell.filled && [...fieldColumns].some((col) => col >= cell.col && col < cell.col + cell.colspan);

/** The blanks to fill that follow a filled cell in their row, banners left out: the fields a form asks to fill. */
export function fieldsOf(
  fieldColumns: ReadonlySet<number>,
  contentColumns: ReadonlySet<number>,
  rows: readonly (readonly BuiltCell[])[],
): number {
  return rows.reduce(
    (count, row) =>
      count +
      row.filter((cell, index) => {
        const before = row[index - 1];
        return (
          before !== undefined &&
          before.filled &&
          !isBanner(before, contentColumns) &&
          isBlankToFill(cell, fieldColumns)
        );
      }).length,
    0,
  );
}

/** A FORM'S HEADER is its leading rows that hold no blank to fill (a banner, a row of column titles): a row with a blank
 *  is a label and its field, and its label is no column title (06-homes p6: « Security Administrator Name » was
 *  published as the header of a form of four labels). */
export function formHeaderRows(fieldColumns: ReadonlySet<number>, rows: readonly (readonly BuiltCell[])[]): number {
  const first = rows.findIndex((row) => row.some((cell) => isBlankToFill(cell, fieldColumns)));
  return first < 0 ? rows.length : first;
}

export const FILL_IN_FORM: CaseFamily = {
  name: "fill-in form",
  applies: (facts) =>
    facts.drawnColumns >= 2 &&
    facts.fields >= MIN_FIELDS &&
    facts.images === 0 &&
    facts.blankFieldShare >= MIN_BLANK_SHARE,
  decision: "table",
  specimens: [
    {
      file: "docx-reel/06-homes-england-ims-registration-Word.pdf",
      page: 6,
      firstColumn: [
        "Security Administrator Name",
        "Security Administrator Email Address",
        "Job Title",
        "Contact Telephone Number",
      ],
      columns: 2,
      date: "2026-12-13",
      why: "the owner: « plus logique en table »",
    },
    {
      file: "docx-reel/06-homes-england-ims-registration-Word.pdf",
      page: 5,
      firstColumn: ["Organisation Name"],
      columns: 4,
      date: "2026-12-16",
      why: "two labels each followed by its blank, in one row: published with 2 columns, the blanks dropped",
    },
    {
      file: "docx-reel/06-homes-england-ims-registration-Word.pdf",
      page: 5,
      firstColumn: [
        "Email address of authorised signatory",
        "Please ensure that the attached email is from the authorised signatory for your organisation e.g. Chief Executive; Finance Director; Chair of Governing Body.",
        "Print Name",
        "Date",
      ],
      columns: 2,
      date: "2026-12-16",
      why: "a banner row across the form: published with one column, the blanks dropped",
    },
    {
      file: "docx-reel/06-homes-england-ims-registration-Word.pdf",
      page: 8,
      firstColumn: [
        "Confirmation of details of the authorised signatory for IMS I confirm that I am the authorised signatory for my organisation and that my details can be held on record for use by Homes England in the administration of IMS.",
        "Organisation:",
        "Postal Address:",
        "",
        "",
        "",
        "Telephone:",
        "Forename:",
        "Surname:",
        "Job Position:",
        "Email:",
        "Date:",
        "Signature:",
        "Please ensure the authorised signatory is not a nominated security administrator. Please submit both the completed authorised signatory form and the security administrator form. Send to servicedesk@homesengland.gov.uk with the following in the subject line: IMS Security Administrator Application for <your Provider Code> or the name of your organisation.",
      ],
      columns: 3,
      date: "2026-12-16",
      why: "two banners above and below the fields: published with one column, the blanks dropped",
    },
    // FAILS WITH (17/12/2026), each of the four below (`./families.fixtures.test.ts`): tables of the page, first columns:
    // []: expected undefined to be defined.
    {
      file: "pdf-crackedpdfs/sample_2653.injected.pdf",
      page: 1,
      firstColumn: ["Location", "Date", "Department", "Program", "ID Number", "Phone"],
      columns: 2,
      date: "2026-12-17",
      why: "lines to write on past the labels, inside the form's frame: published as six paragraphs, the lines lost",
    },
    {
      file: "pdf-crackedpdfs/sample_2666.injected.pdf",
      page: 1,
      firstColumn: ["Supervisor", "Department", "ID Number", "Name", "Location", "Program"],
      columns: 2,
      date: "2026-12-17",
      why: "the same lines to write on, in another frame: published as six bold paragraphs",
    },
    {
      file: "pdf-crackedpdfs/sample_5233.injected.pdf",
      page: 1,
      firstColumn: ["Location", "Email", "Name", "Phone", "Supervisor"],
      columns: 2,
      date: "2026-12-17",
      why: "the same lines to write on, five labels: published as five paragraphs",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 32,
      firstColumn: [
        "Signed",
        "Print Name",
        "Dated",
        "In the Capacity of",
        "Authorised to sign Tender for and on behalf of",
      ],
      columns: 2,
      date: "2026-12-17",
      why: "a ruled answer column at the foot of the Form of Tender's frame: published as five paragraphs, the column lost",
    },
  ],
};
