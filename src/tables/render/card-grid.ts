/** A GRID OF STAT CARDS PUBLISHED (family « stat cards », `../families/stat-cards.ts`, 17/12/2026): one table marked
 *  `cards` (doc-ir), a cell per panel in reading order, each panel read as a region of one column of its own
 *  (`./pdf-table-render.ts#renderTableRegion`): its wrapped lines joined, its bold kept, no heading level (a card's large
 *  number is no heading of the page).
 *  ABSTAINS (`undefined`, the region's text then read as the page's prose): a panel that does not read cleanly, an empty
 *  panel, a picture in the grid.
 *  Decides: the table the cards make. NOT here: the panels (`../detect/card-panels.ts`), one region's reading.
 *  Called by: `extractor/pdf-page-tables.ts`. */
import type { IRBlock } from "doc-ir";
import type { Fragment } from "doc-ir/internal";
import type { PanelBox } from "../detect/card-panels";
import type { GlyphFragment } from "../../extractor/glyph-positions";
import { renderTableRegion } from "./pdf-table-render";

/** The glyph's centre stands in the panel: the panels of a row share its height, each reads its own glyphs only. */
const holds = (panel: PanelBox, glyph: Fragment): boolean => {
  const [x, y] = [glyph.x + glyph.width / 2, glyph.y + glyph.height / 2];
  return x >= panel.left && x <= panel.right && y >= panel.bottom && y <= panel.top;
};

/**
 * THE RIGHT EDGE A PANEL'S TEXT COULD REACH: the panel's right edge less the white its text keeps on the left (the panel's
 * padding, taken as even on both sides), never short of the text's own extent. A wrapped line is told from a real break
 * by « did the next word fit » (`./pdf-cell-paragraphs.ts#joinCellLines`); against the panel's drawn edge, 11 pt past the
 * text on dgf p1, three of the six sentences kept a break where the line had only wrapped.
 */
const textRightOf = (panel: PanelBox, held: readonly Fragment[]): number => {
  const inked = held.filter((glyph) => glyph.text.trim() !== "");
  if (inked.length === 0) return panel.right;
  const padding = Math.min(...inked.map((glyph) => glyph.x)) - panel.left;
  return Math.max(panel.right - padding, ...inked.map((glyph) => glyph.x + glyph.width));
};

export function renderCardGrid(
  panels: readonly (readonly PanelBox[])[],
  glyphs: readonly GlyphFragment[],
  images: number,
  isBold: (glyph: Fragment) => boolean,
  isDocumentWord?: (token: string) => boolean,
): IRBlock[] | undefined {
  if (images > 0) return undefined;
  const prose = { isBold, headingLevelOf: () => undefined };
  const rows: { cells: { blocks: IRBlock[] }[] }[] = [];
  for (const row of panels) {
    const cells: { blocks: IRBlock[] }[] = [];
    for (const panel of row) {
      const held = glyphs.filter((glyph) => holds(panel, glyph));
      const grid = { colBoundaries: [panel.left, textRightOf(panel, held)], rowBoundaries: [panel.top, panel.bottom] };
      const blocks = renderTableRegion(
        grid,
        held,
        undefined,
        [],
        {},
        isDocumentWord,
        undefined,
        undefined,
        undefined,
        prose,
      );
      if (blocks === undefined || blocks.length === 0 || blocks.some((block) => block.kind === "table"))
        return undefined;
      cells.push({ blocks });
    }
    rows.push({ cells });
  }
  return [{ kind: "table", cards: true, rows }];
}
