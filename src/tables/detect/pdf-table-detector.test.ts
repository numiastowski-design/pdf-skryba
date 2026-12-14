import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readDetectorSource, PAGE_SIGNAL_RULES } from "../../extractor/pdf-open";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { builtPdf } from "../../extractor/built-pdf.test.support";

import type { PdfTableDetection } from "doc-ir";

import { detectPdfPageSignals } from "./pdf-table-detector";
import { walkPage } from "./page-walk";
import { detectPdfTableGrids } from "../../extractor/pdf-open";
import { extractPdf } from "../../extractor/pdf";
import { applyMatrix, composeMatrix, IDENTITY_MATRIX, subpathsToSegments } from "doc-ir/internal";
import { decodePathSubpaths } from "../../extractor/pdf-ops";

/** The table origin of each candidate page, the render-time `grid`/`lineRange` left out: a projection of the signals,
 *  kept here since 11/12/2026 (no production caller). */
const detectPdfTableOrigins = async (bytes: Uint8Array): Promise<PdfTableDetection[]> =>
  (await detectPdfPageSignals(PAGE_SIGNAL_RULES, await readDetectorSource(bytes))).grids.map(
    ({ pageIndex, origin }) => ({
      pageIndex,
      origin,
    }),
  );

const here = dirname(fileURLToPath(import.meta.url));

describe("composeMatrix/applyMatrix", () => {
  it("identity composed with identity is identity", () => {
    expect(composeMatrix(IDENTITY_MATRIX, IDENTITY_MATRIX)).toEqual(IDENTITY_MATRIX);
  });

  it("a translate composed with a later scale matches manual point transformation (calibrated 04/09/2026 against a real nested transform in pdf.js's own operator list — see module doc)", () => {
    const translate = { a: 1, b: 0, c: 0, d: 1, e: 100, f: 200 };
    const scale = { a: 2, b: 0, c: 0, d: 3, e: 0, f: 0 };
    const ctm = composeMatrix(scale, translate);
    expect(ctm).toEqual({ a: 2, b: 0, c: 0, d: 3, e: 100, f: 200 });
    expect(applyMatrix(ctm, 10, 10)).toEqual({ x: 120, y: 230 });
    expect(applyMatrix(ctm, 30, 15)).toEqual({ x: 160, y: 245 });
  });
});

/** The one case that links the path decoder to the detector: the closing side, without which a whole frame vanished
 *  unreported. */
describe("decodePathSubpaths → subpathsToSegments", () => {
  it("un rectangle fermé rend ses QUATRE côtés, pas trois (régression du 11/09/2026 : le côté de fermeture était perdu, et avec lui tout encadrement dessiné une seule fois)", () => {
    const packed = [0, 0, 0, 1, 0, 100, 1, 200, 100, 1, 200, 0, 4];
    const segments = subpathsToSegments(decodePathSubpaths(packed), IDENTITY_MATRIX);
    expect(segments).toHaveLength(4);
    const closing = segments[3]!;
    expect({ x1: closing.x1, y1: closing.y1, x2: closing.x2, y2: closing.y2 }).toEqual({
      x1: 200,
      y1: 0,
      x2: 0,
      y2: 0,
    });
    // Both verticals are there: a grid needs two.
    expect(segments.filter((s) => s.x1 === s.x2)).toHaveLength(2);
  });
});

const makePdfWithVectorGrid = (): Uint8Array => builtPdf("pdf-table-detector", "a vector grid");

const makePdfWithAlignedColumnsOnly = (): Uint8Array => builtPdf("pdf-table-detector", "aligned columns only");

const makePdfWithPlainProseOnly = (): Uint8Array => builtPdf("pdf-table-detector", "plain prose only");

// No borders, no clean recurring column (each row's second value starts at
// a different x — a table whose column alignment is genuinely irregular,
// e.g. a badly-kerned PDF export), but a real wide gap recurs across rows —
// exactly the "probably a table, unparseable" case §8's correction insists
// must stay visible as `no-grid`, not be silently skipped like plain prose.
const makePdfWithUnalignedTableRows = (): Uint8Array => builtPdf("pdf-table-detector", "unaligned table rows");

describe("detectPdfTableOrigins (real synthetic PDFs, pdf-lib — never derived from real customer content)", () => {
  it("classifies a page with a real drawn grid as vector-borders", async () => {
    const bytes = makePdfWithVectorGrid();
    expect(await detectPdfTableOrigins(bytes)).toEqual([{ pageIndex: 0, origin: "vector-borders" }]);
  });

  it("classifies a page with aligned-but-borderless columns as alignment-no-borders", async () => {
    const bytes = makePdfWithAlignedColumnsOnly();
    expect(await detectPdfTableOrigins(bytes)).toEqual([{ pageIndex: 0, origin: "alignment-no-borders" }]);
  });

  it("reports NOTHING for ordinary prose — neither borders, nor alignment, nor even a weak tabularity signal", async () => {
    const bytes = makePdfWithPlainProseOnly();
    expect(await detectPdfTableOrigins(bytes)).toEqual([]);
  });

  it("classifies an unparseable table (no borders, no clean recurring column, but a real gap pattern) as no-grid — never silently skipped like prose (§8, correction 04/09/2026)", async () => {
    const bytes = makePdfWithUnalignedTableRows();
    expect(await detectPdfTableOrigins(bytes)).toEqual([{ pageIndex: 0, origin: "no-grid" }]);
  });

  it("reports one origin per page, independently, for a multi-page PDF — and NO entry at all for a plain-prose page", async () => {
    // The page of « a vector grid », then the page of « plain prose only »; built with a PDF writer, then frozen.
    const bytes = builtPdf("pdf-table-detector", "a vector grid page, then a plain prose page");
    expect(await detectPdfTableOrigins(bytes)).toEqual([{ pageIndex: 0, origin: "vector-borders" }]);
  });
});

// A title line before the table and a footer line after — the real shape
// §8 jalon 2's régime 1 rendering needs to isolate from surrounding prose
// (mirrors the result measured on real school reports: alignment-no-borders,
// page content isn't 100% table).
/** It carries two line rhythms on purpose: the borderless path builds no grid without a repeated second rhythm
 *  (`hasRepeatedSecondRhythm`). Rows of one line, evenly spaced, would be indistinguishable from two text columns;
 *  hence two-line cells (leading 12) and a separation between rows (20). */
const makePdfWithProseAndAlignedTable = (): Uint8Array => builtPdf("pdf-table-detector", "prose and an aligned table");

describe("detectPdfTableGrids (§8 jalon 2 — the richer result régime 1 rendering needs, alongside jalon 1's own origin signal)", () => {
  it("builds a grid straight from the vector-drawn lines, no lineRange needed (its own bounds already delimit the table)", async () => {
    const bytes = makePdfWithVectorGrid();
    const [result] = await detectPdfTableGrids(bytes);
    expect(result?.origin).toBe("vector-borders");
    expect(result?.grid).toEqual({ rowBoundaries: [300, 250, 200], colBoundaries: [50, 150, 250] });
    expect(result?.lineRange).toBeUndefined();
  });

  /** A grid built on aligned rows sets one boundary per visual line, not per logical row: a two-line cell became two
   *  rows, and the renderer refused the grid on conservation. The detector applies the same rule upstream, so it no
   *  longer announces a grid nothing can render. */
  it("le cas aligné sans bordure n'annonce plus une grille que le rendu refuserait", async () => {
    const bytes = makePdfWithProseAndAlignedTable();
    const [result] = await detectPdfTableGrids(bytes);
    expect(result?.origin).toBe("alignment-no-borders"); // the alignment is real, and still reported
    expect(result?.grid).toBeUndefined(); // but its cells do not hold its content
    expect(result?.lineRange).toBeUndefined();
  });

  it("reports no-grid with neither grid nor lineRange for an unparseable table", async () => {
    const bytes = makePdfWithUnalignedTableRows();
    const [result] = await detectPdfTableGrids(bytes);
    expect(result?.origin).toBe("no-grid");
    expect(result?.grid).toBeUndefined();
    expect(result?.lineRange).toBeUndefined();
  });

  it("stays consistent with detectPdfTableOrigins's own projection of the same pages", async () => {
    const bytes = makePdfWithProseAndAlignedTable();
    const grids = await detectPdfTableGrids(bytes);
    const origins = await detectPdfTableOrigins(bytes);
    expect(origins).toEqual(grids.map(({ pageIndex, origin }) => ({ pageIndex, origin })));
  });
});

/** The page geometry of a real school report, without its content: a change of `mergeCollinear` once lost two columns
 *  of a real table while every test stayed green. It exercises page geometry only, nothing of text composition. */
const makePdfWithFramedHeaderBlock = (): Uint8Array => builtPdf("pdf-table-detector", "a framed header block");

describe("géométrie d'un bulletin réel (fixture de non-régression du 11/09/2026)", () => {
  it("page 1 : le tableau garde EXACTEMENT ses lignes et ses colonnes malgré le cadre de page à la même marge", async () => {
    const grids = await detectPdfTableGrids(makePdfWithFramedHeaderBlock());
    const page1 = grids.find((g) => g.pageIndex === 0);
    expect(page1?.origin).toBe("vector-borders");
    // 7 column boundaries, 5 row boundaries: an over-eager merge lowers these numbers and no other test sees it.
    expect(page1?.grid?.colBoundaries).toHaveLength(7);
    expect(page1?.grid?.rowBoundaries).toHaveLength(5);
  });

  it("page 2 : un séparateur peint en deux morceaux distants de 2,4 pt reste UNE colonne", async () => {
    const grids = await detectPdfTableGrids(makePdfWithFramedHeaderBlock());
    const page2 = grids.find((g) => g.pageIndex === 1);
    expect(page2?.origin).toBe("vector-borders");
    expect(page2?.grid?.colBoundaries).toHaveLength(3); // 2 colonnes, le morcelé compris
  });

  it("DÉFAUT CONNU, VERROUILLÉ : l'encadré d'en-tête n'est PAS retenu comme région", async () => {
    const grids = await detectPdfTableGrids(makePdfWithFramedHeaderBlock());
    const page1 = grids.find((g) => g.pageIndex === 0);
    // The frame's left edge shares its abscissa with the table's and the page frame's. `mergeCollinear` takes their
    // union, so the frame loses its own extent and is not rendered; its text stays. Accepted defect (replacing the
    // merge by intersections was tried and set aside): this test keeps it visible.
    const framed = (page1?.regions ?? []).filter((r) => {
      const rows = r.grid.rowBoundaries;
      return Math.max(...rows) > 730 && Math.min(...rows) > 700;
    });
    expect(framed).toHaveLength(0);
  });
});

describe("la bande haute se relit en deux blocs (11/09/2026)", () => {
  it("le détecteur rend une coupe BORNÉE au haut de la grille, tirée du bord peint de l'encadré", async () => {
    const signals = await detectPdfPageSignals(
      PAGE_SIGNAL_RULES,
      await readDetectorSource(makePdfWithFramedHeaderBlock()),
    );
    const cut = signals.columnCuts.find((c) => c.pageIndex === 0);
    expect(cut).toBeDefined();
    // The frame's right edge, not an inferred gutter.
    expect(cut?.cut).toBeCloseTo(240.8, 0);
    // Bounded: below the grid the table's lines have text on both sides of this abscissa, and the column zone would
    // swallow the table.
    expect(cut?.above).toBeCloseTo(706.5, 0);
  });

  it("les deux blocs sortent CÔTE À CÔTE, au lieu d'être tressés ligne à ligne", async () => {
    const { pages } = await extractPdf(makePdfWithFramedHeaderBlock());
    const columns = (pages[0] ?? []).find((b) => b.kind === "columns");
    expect(columns).toBeDefined();
    if (columns?.kind !== "columns") throw new Error("bloc colonnes attendu");

    const cellText = (i: number): string =>
      (columns.cells[i] ?? [])
        .map((b) => (b.kind === "paragraph" ? b.inlines.map((x) => x.text).join("") : ""))
        .join(" ");
    // Avant : un seul flux, « Gauche 0 Droite 0 Gauche 1 Droite 1 ... ».
    expect(cellText(0)).toContain("Gauche 0");
    expect(cellText(0)).toContain("Gauche 2");
    expect(cellText(0)).not.toContain("Droite");
    expect(cellText(1)).toContain("Droite 0");
    expect(cellText(1)).toContain("Droite 2");
    expect(cellText(1)).not.toContain("Gauche");
  });

  it("une ligne à cheval MAL ALIGNÉE avec sa colonne reste entière, elle n'est pas coupée en deux endroits", async () => {
    const { pages } = await extractPdf(makePdfWithFramedHeaderBlock());
    const page = pages[0] ?? [];
    const columns = page.find((b) => b.kind === "columns");
    if (columns?.kind !== "columns") throw new Error("bloc colonnes attendu");
    const cellText = (i: number): string =>
      (columns.cells[i] ?? [])
        .map((b) => (b.kind === "paragraph" || b.kind === "heading" ? b.inlines.map((x) => x.text).join("") : ""))
        .join(" ");

    expect(cellText(0)).toContain("Gauche decale");
    expect(cellText(1)).toContain("Droite decale");
    // And nowhere else: nothing leaked under the blocks.
    const after = page
      .filter((b) => b.kind === "paragraph" || b.kind === "heading")
      .map((b) => (b.kind === "paragraph" || b.kind === "heading" ? b.inlines.map((x) => x.text).join("") : ""))
      .join(" | ");
    expect(after).not.toContain("decale");
  });

  it("une ligne qui ne commence PAS au bord de sa colonne sort sous les deux blocs", async () => {
    const { pages } = await extractPdf(makePdfWithFramedHeaderBlock());
    const page = pages[0] ?? [];
    const columns = page.find((b) => b.kind === "columns");
    if (columns?.kind !== "columns") throw new Error("bloc colonnes attendu");
    const inCells = columns.cells
      .flat()
      .map((b) => (b.kind === "paragraph" || b.kind === "heading" ? b.inlines.map((x) => x.text).join("") : ""))
      .join(" ");
    expect(inCells).not.toContain("Mention sous les deux blocs");

    const idxColumns = page.indexOf(columns);
    const after = page
      .slice(idxColumns + 1)
      .map((b) => (b.kind === "paragraph" || b.kind === "heading" ? b.inlines.map((x) => x.text).join("") : ""))
      .join(" | ");
    expect(after).toContain("Mention sous les deux blocs");
  });
});

describe("la conservation décide AVANT la détection, pas au rendu (14/09/2026)", () => {
  /** A grid whose text cycles do not fit its cells is no grid. The renderer refused it already, but too late: the
   *  band existed, and heading detection abstained because the prose left outside it no longer stood for the
   *  document. The reading is independent of the one that built the grid (one groups left edges, the other counts
   *  cycles against cells): a second opinion, not a stricter threshold. Zero tolerance needs no calibration: the
   *  grids measured hold either no ambiguous cycle or about half of them. */
  it("15-Facture : aucune grille n'est produite — les cycles ne tiennent pas dedans", async () => {
    const bytes = new Uint8Array(readFileSync(join(here, "../../../fixtures/pdf/15-Facture-Libelle-Valeur.pdf")));
    const signals = await detectPdfPageSignals(PAGE_SIGNAL_RULES, await readDetectorSource(bytes));
    for (const g of signals.grids) expect(g.grid, `page ${g.pageIndex}`).toBeUndefined();
  });

  it("05a-Rapport : la grille bordée est conservée — ses cycles tiennent", async () => {
    const bytes = new Uint8Array(readFileSync(join(here, "../../../fixtures/pdf/05a-Rapport-Annuel-Digital.pdf")));
    const signals = await detectPdfPageSignals(PAGE_SIGNAL_RULES, await readDetectorSource(bytes));
    const avecGrille = signals.grids.filter((g) => g.grid !== undefined);
    expect(avecGrille).toHaveLength(1);
    expect(avecGrille[0]!.grid!.rowBoundaries.length - 1).toBe(4);
  });
});

/** The fill colour follows `save`/`restore`. On fixture 24, page 1, a frame is filled white, red text is set inside a
 *  `save`…`restore`, then the next frame is filled with no new colour, hence white: a colour never popped published
 *  it red. */
describe("walkPage — la couleur de remplissage fait partie de l'état graphique", () => {
  const rect = (x: number, y: number) => ({
    operator: "constructPath",
    operands: {
      paintOperator: 23,
      paint: "eoFill",
      subpaths: [
        [
          { x, y },
          { x: x + 80, y },
          { x: x + 80, y: y + 27 },
          { x, y: y + 27 },
        ],
      ],
    },
  });

  it("une couleur posée dans un save/restore ne survit pas au restore", () => {
    const { filled } = walkPage(
      PAGE_SIGNAL_RULES,
      [
        { operator: "setFillRGBColor", operands: ["#ffffff"] },
        rect(89, 268),
        { operator: "save", operands: null },
        { operator: "setFillRGBColor", operands: ["#ff0000"] },
        { operator: "restore", operands: null },
        rect(380, 221),
      ],
      595,
      842,
    );
    expect(filled.map((f) => f.color)).toEqual(["#ffffff", "#ffffff"]);
  });
});

/**
 * A FILL PAINTED AT ZERO FILL OPACITY LEAVES NO INK (lot « 33 », 22/09/2026).
 * Canva ends every page of fixture 26 with `/gs2 gs` (`ca 0`) and one invisible
 * rectangle per tagged figure, in the initial colour, black: published as black panels.
 */
describe("walkPage — a fill at ca 0 is no fill", () => {
  const rect = (x: number, y: number) => ({
    operator: "constructPath",
    operands: {
      paintOperator: 23,
      paint: "fill",
      subpaths: [
        [
          { x, y },
          { x: x + 80, y },
          { x: x + 80, y: y + 27 },
          { x, y: y + 27 },
        ],
      ],
    },
  });

  it("a rectangle filled under ca 0 records no fill; ca comes back with restore", () => {
    const { filled } = walkPage(
      PAGE_SIGNAL_RULES,
      [
        { operator: "save", operands: null },
        { operator: "setGState", operands: [[["ca", 0]]] },
        rect(51, 278),
        { operator: "restore", operands: null },
        rect(200, 400),
      ],
      595,
      842,
    );
    expect(filled.map((f) => f.xMin)).toEqual([200]);
  });

  it("a partial opacity still records the fill: only exactly 0 is decided", () => {
    const { filled } = walkPage(
      PAGE_SIGNAL_RULES,
      [{ operator: "setGState", operands: [[["ca", 0.5]]] }, rect(51, 278)],
      595,
      842,
    );
    expect(filled).toHaveLength(1);
  });
});

/**
 * A two-column page of prose that also carries a DIAGRAM of two separate boxes (rule R1 rejects the box region). The
 * rejection used to end the page's examination (`no-grid`, then `continue`), so the gutter stage never ran: the columns
 * were read side by side and their sentences interleaved (01/10/2026 review). Same for the « OFFICIAL » banner pages whose
 * frame region comes out as a one-cell table: see the written limit at the detector.
 */
const makePdfWithTwoColumnProseAndTwoBoxes = (): Uint8Array =>
  builtPdf("pdf-table-detector", "two-column prose and two boxes");

describe("a page whose vector regions are all rejected still gets its column cut", () => {
  it("cuts a dense two-column page that holds a diagram of two separate boxes", async () => {
    const signals = await detectPdfPageSignals(
      PAGE_SIGNAL_RULES,
      await readDetectorSource(makePdfWithTwoColumnProseAndTwoBoxes()),
    );
    expect(signals.grids.find((g) => g.pageIndex === 0)?.origin).toBe("no-grid");
    const cut = signals.columnCuts.find((c) => c.pageIndex === 0);
    expect(cut).toBeDefined();
    expect(cut!.cut).toBeGreaterThan(150);
    expect(cut!.cut).toBeLessThan(250);
  });
});
