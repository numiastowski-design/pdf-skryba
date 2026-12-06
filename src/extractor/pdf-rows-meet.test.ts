/** `rowsMeet` (`./pdf-page-columns.ts`) on hand-made pages: a form's labels and values share their rows; two columns of
 *  prose set on one baseline grid (the newspaper `sd-2479793` p1, 06/12/2026) share their baselines but are not rows. */
import { describe, expect, it } from "vitest";

import type { PdfSourcePage } from "./pdf-source";
import { rowsMeet } from "./pdf-page-columns";

const run = (text: string, x: number, y: number, width: number) => ({
  text,
  x,
  y,
  width,
  fontSize: 9,
  isRotated: false,
});
const pageOf = (runs: ReturnType<typeof run>[]): PdfSourcePage => ({ runs }) as unknown as PdfSourcePage;

describe("rowsMeet: rows, not a baseline grid", () => {
  it("a form: short labels on the left, a value beside each one", () => {
    const form = [0, 1, 2, 3].flatMap((row) => [
      run("Label", 72, 700 - row * 16, 60 + row * 10),
      run("Value", 300, 700 - row * 16, 80),
    ]);
    expect(rowsMeet(pageOf(form))(258, 720, 600)).toBe(true);
  });

  it("two columns of prose on one baseline grid: the left lines fill their column, so these are no rows", () => {
    const prose = [0, 1, 2, 3, 4, 5].flatMap((row) => [
      run("a full line of the sidebar", 52, 700 - row * 9.5, 136),
      run("a full line of the article", 208, 700 - row * 9.5, 104),
    ]);
    // Failure value: true (every baseline meets one), and the sidebar read in slices between the article's zones.
    expect(rowsMeet(pageOf(prose))(200, 720, 600)).toBe(false);
  });
});
