/** The word a page's diagonal watermark spells, and the paragraph it becomes: « WITHDRAWN », drawn across the nine pages of
 *  38-SOP as letter shapes, is said nowhere in the file (looked for on 18/12/2026 in every object, string, name and
 *  stream: no `/ActualText`, `/Alt`, `/Contents`, no `/Watermark` artifact — the shapes sit in a `/Pagination` `/Header`
 *  one —, no annotation, layer or form name). But its letters ARE the outlines of the Arial the file embeds for its own
 *  text, so the document itself names them (`./outlined-word.ts`). The owner, 18/12/2026: written in bold, as a
 *  paragraph at the top of each page that carries it.
 *  Decides: which fonts are compared; that a page's word is its first paragraph; that the text a conservation check reads
 *  holds it too (a turned run: letters the page may publish, never invented).
 *  Abstains, and nothing is written: a colour with other big shapes than the word's letters (a part would be published for
 *  the whole), no embedded TrueType font that draws them, a page with no text of its own (a scan: the caller reads it).
 *  NOT here: what a diagonal watermark is (`columns/families/diagonal-watermark.ts`). Called by: `./pdf-document-signals.ts`
 *  (the words), `./pdf.ts` (the page). */
import type { IRBlock } from "doc-ir";

import { diagonalWatermarkOf } from "../columns";
import type { PdfExtractResult } from "../model";
import {
  createOutlineBudget,
  outlineFontOf,
  readOutlinedWord,
  type OutlineBudget,
  type OutlineFont,
  type Shape,
} from "./outlined-word";
import { readTrueTypeCmap } from "./pdf-fonts/truetype-cmap";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfStream } from "./pdf-objects/objects";
import { PdfObjectsRefusal } from "./pdf-objects/refusal";
import type { VisibleMark } from "./pdf-visible-marks";
import { readTrueTypeOutlines } from "./truetype-outlines";

/** Bounds against a hostile file: the font programs read, and the pages whose fonts are looked at. */
const MAX_PROGRAMS = 16;
const MAX_FONT_PAGES = 50;
/** The bytes of font programs read for this purpose, once decoded: they are paid out of the document's own budget, and a
 *  watermark must never cost the document its reading (18/12/2026: four programs of 50 MB had it refused as too large).
 *  38-SOP's five fonts hold under 1 MB. */
const MAX_PROGRAM_BYTES = 20_000_000;

/** The TrueType programs the pages' fonts embed (a composite font's is its descendant's, §9.7.4), each once. */
function trueTypePrograms(document: PdfObjectsDocument): PdfStream[] {
  const programs = new Set<PdfStream>();
  for (const page of document.readPages().slice(0, MAX_FONT_PAGES)) {
    const fonts = document.resolveDictionary(page.resources?.get("Font"));
    for (const key of fonts?.keys?.() ?? []) {
      const font = document.resolveDictionary(fonts?.get(key));
      const descendants = document.resolve(font?.get("DescendantFonts"));
      const holder: PdfDictionary | undefined =
        descendants?.kind === "array" ? document.resolveDictionary(descendants.items[0]) : font;
      const program = document.resolve(document.resolveDictionary(holder?.get("FontDescriptor"))?.get("FontFile2"));
      if (program?.kind === "stream") programs.add(program);
      if (programs.size >= MAX_PROGRAMS) return [...programs];
    }
  }
  return [...programs];
}

/** Reads what `read` reads, `undefined` when our reader refuses a part of the file: no letter, no word. */
function unlessRefused<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    if (error instanceof PdfObjectsRefusal) return undefined;
    throw error;
  }
}

function outlineFontsOf(document: PdfObjectsDocument, budget: OutlineBudget): OutlineFont[] {
  let read = 0;
  return (unlessRefused(() => trueTypePrograms(document)) ?? []).flatMap((program) => {
    if (read + program.length > MAX_PROGRAM_BYTES) return [];
    const bytes = unlessRefused(() => document.readStreamBytes(program));
    read += bytes?.length ?? 0;
    const outlines = bytes === undefined ? undefined : readTrueTypeOutlines(bytes);
    const cmap = bytes === undefined ? undefined : readTrueTypeCmap(bytes);
    const font = outlines === undefined || cmap === undefined ? undefined : outlineFontOf(outlines, cmap, budget);
    return font === undefined ? [] : [font];
  });
}

/** The shapes of a page's watermark letters, when they are the whole of its colour. */
function watermarkShapes(marks: readonly VisibleMark[]): Shape[] | undefined {
  const letters = diagonalWatermarkOf(marks);
  const shapes = letters?.flatMap((letter) => (letter.shapes === undefined ? [] : [letter.shapes]));
  return shapes === undefined || shapes.length !== letters?.length ? undefined : shapes;
}

/** The drawing itself, wherever it stands on its page: coordinates to a tenth of a point, from its first point. */
const drawingKey = (shapes: readonly Shape[]): string => {
  const from = shapes[0]?.[0]?.[0] ?? { x: 0, y: 0 };
  return shapes
    .map((shape) =>
      shape
        .map((line) => line.map(({ x, y }) => [(x - from.x).toFixed(1), (y - from.y).toFixed(1)].join()).join(" "))
        .join("|"),
    )
    .join("/");
};

/** The reader of a document's watermark words: its fonts are read once, for the first page that carries a watermark, and
 *  a drawing repeated from page to page is read once. */
export function watermarkWordReader(
  document: PdfObjectsDocument,
): (marks: readonly VisibleMark[]) => string | undefined {
  let fonts: OutlineFont[] | undefined;
  const budget = createOutlineBudget();
  const known = new Map<string, string | undefined>();
  return (marks) => {
    const shapes = watermarkShapes(marks);
    if (shapes === undefined) return undefined;
    const key = drawingKey(shapes);
    if (!known.has(key)) {
      fonts ??= outlineFontsOf(document, budget);
      known.set(key, readOutlinedWord(shapes, fonts, budget));
    }
    return known.get(key);
  };
}

/** The result with each watermark's word as the first paragraph of its page, in bold, and in the conservation source. */
export function withWatermarkWords(result: PdfExtractResult, words: ReadonlyMap<number, string>): PdfExtractResult {
  const published = new Map([...words].filter(([pageIndex]) => !result.scannedPageIndices.includes(pageIndex)));
  if (published.size === 0) return result;
  const opened = <T>(pages: readonly T[][], firstOf: (word: string) => T): T[][] =>
    pages.map((page, pageIndex) => {
      const word = published.get(pageIndex);
      return word === undefined ? page : [firstOf(word), ...page];
    });
  const { textSource } = result;
  return {
    ...result,
    pages: opened(result.pages, (text): IRBlock => ({ kind: "paragraph", inlines: [{ text, marks: ["strong"] }] })),
    textSource: {
      ...textSource,
      runs: opened(textSource.runs, (text) => ({ text, x: 0, y: 0, width: 0, fontSize: 0, hasEOL: true })),
      reference: {
        ...textSource.reference,
        pages: opened(textSource.reference.pages, (text) => ({ text, verticalCentre: 0, isRotated: true as const })),
      },
    },
  };
}
