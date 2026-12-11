/** Which column cuts leave a page to the grid (`./pdf-grid-page.ts#cutsLeaveGrid`): synthetic items with the x ranges of
 *  the measured pages (CV p2, leeds p46). */
import { describe, expect, it } from "vitest";

import type { PositionedItem } from "../extractor/pdf-model";
import { cutsLeaveGrid } from "./pdf-grid-page";

const item = (x: number, x1: number, text: string): PositionedItem => ({
  text,
  x,
  y: 700,
  width: x1 - x,
  fontSize: 10,
});
/** The text of a CV page: labels from 70.9, their text from 192.3 to 538.1. */
const page = [item(70.9, 140.3, "Responsabilités"), item(192.3, 538.1, "Vision produit, la roadmap")];

describe("cutsLeaveGrid", () => {
  it("leaves to the grid a page with no cut", () => {
    expect(cutsLeaveGrid([], page)).toBe(true);
  });

  it("leaves to the grid a page whose cuts all fall in the left quarter of its text (CV p2, 0.20; CV p5, 0.20 and 0.22)", () => {
    expect(cutsLeaveGrid([166.3], page)).toBe(true);
    expect(cutsLeaveGrid([167.2, 173.9], page)).toBe(true);
  });

  it("keeps from the grid a page with one cut further right (leeds p46: 0.04 and 0.30; a brochure: 0.50)", () => {
    expect(cutsLeaveGrid([89.6, 211.2], page)).toBe(false);
    expect(cutsLeaveGrid([304.5], page)).toBe(false);
  });

  it("does not take a blank or turned item for the text's edge", () => {
    const withMargin = [...page, item(10, 30, "   "), { ...item(560, 590, "Draft"), isRotated: true }];
    expect(cutsLeaveGrid([166.3], withMargin)).toBe(true);
  });
});
