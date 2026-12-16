/** The facts of key-figure blocks on synthetic pages, after 06-sshrcs p10 (16/12/2026), and the family on them. Each case
 *  has a failure value distinct from the expected one.
 *  FAILS WITH (16/12/2026, before the facts and the family): « Error: Cannot find module './key-figure-facts' ». */
import { describe, expect, it } from "vitest";

import { keyFigureRowsOf, type KeyFigureFacts, type KeyFigureRun } from "./key-figure-facts";
import { KEY_FIGURES } from "./key-figures";
import type { PictureMark } from "./picture-facts";

const run = (text: string, x: number, y: number, width: number, fontSize = 11): KeyFigureRun => ({
  text,
  x,
  y,
  width,
  fontSize,
});
const image = (xMin: number, yMin: number, xMax: number, yMax: number): PictureMark => ({
  kind: "image",
  xMin,
  yMin,
  xMax,
  yMax,
});

/** 06-sshrcs p10 as the reader gives it: two pictograms, their big numbers and labels, a paragraph under them. */
const pictograms = [image(70.3, 575.6, 128.3, 633.3), image(311.1, 572, 371.1, 633.3)];
const block = [
  run("352", 141, 610.4, 36.4, 24),
  run("completed committee", 179.7, 610.4, 99.5),
  run("member surveys", 141, 589.2, 74.4),
  run("14", 141, 555.3, 24.2, 24),
  run("competitions surveyed", 167.5, 555.3, 101.9),
  run("39.5%", 141, 515.6, 60.4, 24),
  run("response rate", 206.8, 515.6, 61.5),
  run("8", 381.9, 589.1, 12.2, 24),
  run("observer reports (from nine", 396.6, 589.1, 124.3),
  run("observers)", 381.9, 567.7, 47.2),
];
const body = [
  run(
    "Committee member surveys: To support continuous improvement, SSHRC distributes an online survey to",
    64.9,
    476.2,
    471,
  ),
  run(
    "most committees for feedback following the merit review process. The survey seeks to capture the",
    64.9,
    460.9,
    441,
  ),
  run(
    "experiences of committee members with the merit review process and obtain feedback on the usefulness",
    64.9,
    445.4,
    472,
  ),
];
const page = { width: 612, height: 792 };

const factsOf = (runs: readonly KeyFigureRun[], images = pictograms, others: PictureMark[] = []): KeyFigureFacts[] =>
  keyFigureRowsOf(runs, images, others, page).map((row) => row.facts);

describe("keyFigureRowsOf (06-sshrcs p10, 16/12/2026)", () => {
  it("reads one row of two pictograms, each with its big number beside it", () => {
    // Failure value: no row, or « withFigures: 1 » when the column under the left pictogram is not followed.
    expect(factsOf([...block, ...body])).toEqual([
      { pictograms: 2, withFigures: 2, looseFigures: 0, strangers: 0, proseLines: 0, otherMarks: 0 },
    ]);
  });

  it("each column holds its own lines, in order", () => {
    const [row] = keyFigureRowsOf([...block, ...body], pictograms, [], page);
    expect(row?.columns.map((column) => column.map((line) => line.text))).toEqual([
      ["352", "completed committee", "member surveys", "14", "competitions surveyed", "39.5%", "response rate"],
      ["8", "observer reports (from nine", "observers)"],
    ]);
  });

  it("the second reading disagrees: a big number in the row stands beside no pictogram", () => {
    // Failure value: « looseFigures: 0 », the number left out of the block and the block drawn anyway.
    expect(factsOf([...block, run("27", 540, 600, 24, 24), ...body])[0]?.looseFigures).toBe(1);
  });

  it("the first reading disagrees: a pictogram whose column holds no big number", () => {
    const small = block.map((line) => ({ ...line, fontSize: line.x > 300 ? 11 : line.fontSize }));
    // Failure value: « withFigures: 2 ».
    expect(factsOf([...small, ...body])[0]?.withFigures).toBe(1);
  });

  it("a word inside the block that no column holds is a stranger", () => {
    // Failure value: « strangers: 0 ».
    expect(factsOf([...block, run("Source", 290, 540, 30), ...body])[0]?.strangers).toBe(1);
  });

  it("a mark inside the block other than its pictograms is counted", () => {
    // Failure value: « otherMarks: 0 ».
    expect(factsOf(block, pictograms, [image(150, 530, 170, 545)])[0]?.otherMarks).toBe(1);
  });

  it("a photograph is no pictogram: too wide, or too large for the page", () => {
    // Failure values: a row of two pictograms.
    const count = (images: PictureMark[]): number[] => factsOf(block, images).map((facts) => facts.pictograms);
    expect(count([image(70.3, 575.6, 128.3, 633.3), image(311.1, 600, 371.1, 633.3)])).toEqual([1]);
    expect(count([image(10, 300, 300, 633.3), image(311.1, 572, 371.1, 633.3)])).toEqual([1]);
  });

  it("a column running into prose reads its prose lines", () => {
    const prose = run("and this column goes on as a long paragraph of more than twelve words in all", 141, 495, 400);
    // Failure value: « proseLines: 0 ».
    expect(factsOf([...block, prose])[0]?.proseLines).toBe(1);
  });
});

describe("the key-figures family (16/12/2026)", () => {
  const facts = (over: Partial<KeyFigureFacts>): KeyFigureFacts => ({
    pictograms: 2,
    withFigures: 2,
    looseFigures: 0,
    strangers: 0,
    proseLines: 0,
    otherMarks: 0,
    ...over,
  });

  it("holds 06 p10's row", () => {
    expect(KEY_FIGURES.applies(facts({}))).toBe(true);
  });

  it("abstains when one reading disagrees, or the block holds anything else", () => {
    // Failure value for each: true.
    expect(KEY_FIGURES.applies(facts({ pictograms: 1, withFigures: 1 }))).toBe(false);
    expect(KEY_FIGURES.applies(facts({ withFigures: 1 }))).toBe(false);
    expect(KEY_FIGURES.applies(facts({ looseFigures: 1 }))).toBe(false);
    expect(KEY_FIGURES.applies(facts({ strangers: 1 }))).toBe(false);
    expect(KEY_FIGURES.applies(facts({ proseLines: 1 }))).toBe(false);
    expect(KEY_FIGURES.applies(facts({ otherMarks: 1 }))).toBe(false);
  });
});
