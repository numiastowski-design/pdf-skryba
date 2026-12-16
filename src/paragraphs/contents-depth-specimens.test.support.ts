/** The pages where the family « contents by depth » (`./contents-depth.ts`) was seen, with the owner's verdict.
 *  Decides: nothing; replayed by `./contents-depth.fixtures.test.ts`. */
/** A page where the family was seen: each entry the selector picks sits at the depth the owner gave it (0: paragraph,
 *  1: bullet, 2: bullet inside a bullet). */
export interface ContentsDepthSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  readonly depths: readonly (readonly [RegExp, number])[];
  readonly date: string;
  readonly why: string;
}

const USE_OF_FORCE = "docx-heading-reel/01-use_of_force_technical_report_2020-2022_en-Word.pdf";
const OWNER = "the owner, on the published page: sub-entries indented as in the PDF, as bullets (16/12/2026)";

export const CONTENTS_BY_DEPTH_SPECIMENS: readonly ContentsDepthSpecimen[] = [
  {
    file: USE_OF_FORCE,
    page: 3,
    depths: [
      [/^Section 1: Overview/u, 0],
      [/^1\.1 Legislative/u, 1],
      [/^1\.1\.1 Ontario/u, 2],
      [/^2\.1\. Use of Administrative/u, 1],
      [/^3\.1\.4 Use of Force Reports/u, 2],
    ],
    date: "2026-12-16",
    why: OWNER,
  },
  {
    file: USE_OF_FORCE,
    page: 4,
    depths: [
      [/^3\.1\.5 Use of Force Oversight/u, 1],
      [/^Section 4: Univariate/u, 0],
      [/^4\.3 Reporting Officer/u, 1],
      [/^4\.3\.1 Length of Service/u, 2],
      [/^4\.11\.2 Overview/u, 2],
      [/^5\.2 Racial Comparison of Perceived/u, 1],
    ],
    date: "2026-12-16",
    why: OWNER,
  },
  {
    file: USE_OF_FORCE,
    page: 5,
    depths: [
      [/^5\.3\.4 Physical Force/u, 1],
      [/^Section 7: Appendices/u, 0],
      [/^7\.4 Appendix D/u, 1],
    ],
    date: "2026-12-16",
    why: OWNER,
  },
];
