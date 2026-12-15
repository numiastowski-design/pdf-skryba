/** A form walked from its program (`pdf-form-program.ts`) gives EXACTLY what the walk of every operator gave (1.0.1, kept
 *  frozen as an oracle): same operators, same glyphs, same refusal. Random pages draw random forms — nested, repeated,
 *  calling one another down to the depth ceiling, each with or without resources of its own, under different graphics
 *  states and transforms — with operators that emit nothing, paths painted or not, and `Do` of absent names, of names
 *  that are not streams, of images. */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { collectFontNames } from "./pdf-font-bridge";
import { collectFontNames as oracleCollectFontNames } from "./pdf-font-bridge.oracle.test.support";
import { readContentOperators } from "./pdf-objects/content";
import { readPageFontFacts } from "./pdf-symbol-page";
import { readPageFontFacts as oracleReadPageFontFacts } from "./pdf-symbol-page.oracle.test.support";
import { openGlyphSource } from "./pdf-glyph-source";
import { oracleGlyphsOfPage } from "./pdf-glyph-source.oracle.test.support";
import { openPdfObjects } from "./pdf-objects/document";
import { PdfObjectsRefusal } from "./pdf-objects/refusal";
import { readPageOperators } from "./pdf-ops-ours";
import { readPageOperators as oracleReadPageOperators } from "./pdf-ops-ours.oracle.test.support";
import type { PdfOperator } from "./pdf-ops";

/** The operators a stream may hold: some emit, some change the state, some do nothing, some draw. */
const VOCABULARY = [
  "q",
  "Q",
  "1 0 0 1 5 5 cm",
  "2 0 0 2 0 0 cm",
  "1 2 cm",
  "1 0 0 1 3 4 Tm",
  "/F1 12 Tf",
  "/F9 10 Tf",
  "/F1 Tf",
  "BT",
  "ET",
  "(ab) Tj",
  "[(a) -20 (b)] TJ",
  "5 TJ",
  "(c) '",
  '1 2 (d) "',
  "0 0 m",
  "10 10 l",
  "1 2 3 4 5 6 c",
  "0 0 5 5 re",
  "0 0 re",
  "/X m",
  "h",
  "S",
  "f",
  "n",
  "W",
  "b*",
  "0.5 g",
  "0.5 0.5 g",
  "1 0 0 rg",
  "0 0 0 1 k",
  "/CS1 cs",
  "/DeviceGray cs",
  "0.3 sc",
  "0.1 0.2 0.3 scn",
  "/G1 gs",
  "/Span << /MCID 3 >> BDC",
  "/OC /P1 BDC",
  "/Tag BMC",
  "EMC",
  "12 TL",
  "T*",
  "1 2 Td",
  "0 w",
  "/DeviceRGB CS",
  "0.2 SC",
  "0 0 1 RG",
  "foo",
  "toString",
  "/A Do",
  "/B Do",
  "/C Do",
  "/Z Do",
  "/N Do",
  "/I Do",
  "5 Do",
];

/** The operators the reader emits since the oracle was frozen, which the oracle cannot give: the line width and the
 *  stroke colour (15/12/2026). Left out of the reader's output before the comparison; the rest must agree. */
const NEWER_OPERATORS = new Set(["setLineWidth", "setStrokeRGBColor", "setStrokeColourUnknown"]);
const sinceOracle = (ops: readonly PdfOperator[]): PdfOperator[] =>
  ops.filter((op) => !NEWER_OPERATORS.has(op.operator));

/** The XObject names a dictionary may hold, and what each one is. */
const XOBJECT_TARGETS: Readonly<Record<string, string>> = {
  A: "6 0 R",
  B: "7 0 R",
  C: "8 0 R",
  N: "0",
  I: "9 0 R",
};

const xobjectsArb = fc.subarray(Object.keys(XOBJECT_TARGETS));
/** A `Do` of a form one time in four: enough for forms to nest down to the depth ceiling, and to repeat. */
const bodyArb = (maxLength: number): fc.Arbitrary<string[]> =>
  fc.array(
    fc.oneof(
      { weight: 3, arbitrary: fc.constantFrom(...VOCABULARY) },
      { weight: 1, arbitrary: fc.constantFrom("/A Do", "/B Do", "/C Do") },
    ),
    { maxLength },
  );
const formArb = fc.record({ body: bodyArb(14), own: fc.option(xobjectsArb, { nil: undefined }), font: fc.boolean() });
const documentArb = fc.record({
  pages: fc.array(fc.record({ body: bodyArb(30), xobjects: xobjectsArb }), { minLength: 1, maxLength: 2 }),
  forms: fc.tuple(formArb, formArb, formArb),
});

type DocumentModel = typeof documentArb extends fc.Arbitrary<infer T> ? T : never;

const xobjectDict = (names: readonly string[]): string =>
  `/XObject << ${names.map((name) => `/${name} ${XOBJECT_TARGETS[name]}`).join(" ")} >>`;

/** The PDF of a model: objects 1-2 catalog and pages, 3 a font, 4 an optional-content group, 5 unused, 6-8 the three
 *  forms, 9 an image, then each page and its content. `patch` may rewrite the objects before they are written. */
function pdfOf(model: DocumentModel, patch: (objects: string[]) => void = () => undefined): Uint8Array {
  const stream = (dict: string, body: string): string =>
    `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
  const pageNumbers = model.pages.map((_, i) => 10 + 2 * i);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${model.pages.length} /MediaBox [0 0 612 792] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /OCG /Name (L) >>",
    "null",
    ...model.forms.map(({ body, own, font }) => {
      const resources =
        own === undefined ? "" : `/Resources << ${xobjectDict(own)}${font ? " /Font << /F1 3 0 R >>" : ""} >>`;
      return stream(`/Type /XObject /Subtype /Form /BBox [0 0 10 10] ${resources}`, body.join(" "));
    }),
    stream("/Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceGray", "\u0000"),
  ];
  for (const [i, page] of model.pages.entries()) {
    const resources = `<< /Font << /F1 3 0 R >> ${xobjectDict(page.xobjects)} /ExtGState << /G1 << /ca 0.5 >> >> /Properties << /P1 4 0 R >> /ColorSpace << /CS1 /DeviceRGB >> >>`;
    objects.push(`<< /Type /Page /Parent 2 0 R /Resources ${resources} /Contents ${pageNumbers[i]! + 1} 0 R >>`);
    objects.push(stream("", page.body.join(" ")));
  }
  patch(objects);
  let file = "%PDF-1.7\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = file.length;
  let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  return Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
}

/** What a reading gave: its value, or the reason of its refusal. */
function outcomeOf<T>(read: () => T): { readonly value: T } | { readonly refused: string } {
  try {
    return { value: read() };
  } catch (error) {
    if (error instanceof PdfObjectsRefusal) return { refused: error.reason };
    throw error;
  }
}

describe("a form walked from its program gives what the walk of every operator gave", () => {
  it("the operator reader: same operators, page after page of one document", () => {
    fc.assert(
      fc.property(documentArb, (model) => {
        const bytes = pdfOf(model);
        const ours = openPdfObjects(bytes);
        const oracle = openPdfObjects(bytes);
        for (const [index, page] of ours.readPages().entries()) {
          const expected = outcomeOf(() => oracleReadPageOperators(oracle, oracle.readPages()[index]!));
          expect(outcomeOf(() => sinceOracle(readPageOperators(ours, page)))).toEqual(expected);
        }
      }),
      { numRuns: 400 },
    );
  });

  it("the glyph reader: same glyphs, page after page of one document", () => {
    fc.assert(
      fc.property(documentArb, (model) => {
        const bytes = pdfOf(model);
        const source = openGlyphSource(bytes);
        for (let index = 0; index < source.pageCount; index += 1) {
          const expected = outcomeOf(() => oracleGlyphsOfPage(bytes, index));
          expect(outcomeOf(() => source.glyphsOfPage(index))).toEqual(expected);
        }
      }),
      { numRuns: 400 },
    );
  });

  it("the font walk: same font objects, page after page of one document", () => {
    fc.assert(
      fc.property(documentArb, (model) => {
        const bytes = pdfOf(model);
        const ours = openPdfObjects(bytes);
        const oracle = openPdfObjects(bytes);
        for (const [index, page] of ours.readPages().entries()) {
          const expected = outcomeOf(() => oracleReadPageFontFacts(oracle, oracle.readPages()[index]!));
          expect(outcomeOf(() => readPageFontFacts(ours, page))).toEqual(expected);
        }
      }),
      { numRuns: 400 },
    );
  });

  it("the font-name bridge with a resolver of its caller: same keys", () => {
    const enc = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s, "latin1"));
    const index: Readonly<Record<string, number>> = { A: 0, B: 1, C: 2 };
    fc.assert(
      fc.property(documentArb, fc.boolean(), (model, asOperators) => {
        const resolve = (name: string, scope: string) => {
          const form = Object.hasOwn(index, name) ? model.forms[index[name]!] : undefined;
          if (form === undefined) return undefined;
          const data = enc(form.body.join(" "));
          const child = scope === "" ? `form:${name}` : `${scope}/form:${name}`;
          return asOperators ? { ops: readContentOperators(data), scope: child } : { data, scope: child };
        };
        const page = enc(model.pages[0]!.body.join(" "));
        const expected = outcomeOf(() => oracleCollectFontNames(page, resolve));
        expect(outcomeOf(() => collectFontNames(page, resolve))).toEqual(expected);
      }),
      { numRuns: 400 },
    );
  });

  it("the generator reaches what it is meant to: nested forms, refusals, silent and drawing Do", () => {
    const samples = fc.sample(documentArb, { numRuns: 400, seed: 7 });
    let nested = 0;
    let painted = 0;
    let refused = 0;
    for (const model of samples) {
      const doc = openPdfObjects(pdfOf(model));
      const outcome = outcomeOf(() => readPageOperators(doc, doc.readPages()[0]!));
      if ("refused" in outcome) {
        refused += 1;
        continue;
      }
      const begins = outcome.value.filter((op) => op.operator === "paintFormXObjectBegin").length;
      if (begins >= 2) nested += 1;
      if (outcome.value.some((op) => op.operator === "constructPath")) painted += 1;
    }
    // A fixture is worth what it exercises: each family is met by a share of the samples, not by luck.
    expect(nested).toBeGreaterThan(40);
    expect(painted).toBeGreaterThan(40);
    expect(refused).toBeLessThan(200);
  });
});

describe("the output ceiling refuses where it refused, even on an operator the program skips", () => {
  // The full walk checked the ceiling BEFORE each operator, the last one included. Here the second call of the form
  // reaches exactly MAX_CONTENT_OPERATORS on its last `q` (199 997 + 1 + 400 000 + 1 + 1 + 400 000 = 1 000 000): the
  // operator after it, which the program drops or skips, is where the page was refused. The same operator opens the
  // form too, so that a `Do` at the end is not the first one, whose scope is resolved where it stands.
  const ceilingModel = (trailing: string): DocumentModel => ({
    pages: [{ body: ["q ".repeat(199_997), "/A Do /A Do"], xobjects: ["A", "N"] }],
    forms: [
      { body: [trailing, "q ".repeat(400_000), trailing], own: undefined, font: false },
      { body: [], own: undefined, font: false },
      { body: [], own: undefined, font: false },
    ],
  });

  for (const [what, trailing] of [
    ["an operator no table maps", "0 w"],
    ["a `Do` of an absent name", "/Z Do"],
    ["a `Do` of a name that is not a stream", "/N Do"],
  ] as const) {
    it(`the last operator is ${what}`, () => {
      const bytes = pdfOf(ceilingModel(trailing));
      const oracle = openPdfObjects(bytes);
      const expected = outcomeOf(() => oracleReadPageOperators(oracle, oracle.readPages()[0]!));
      expect(expected).toEqual({ refused: "content-too-long" });
      const ours = openPdfObjects(bytes);
      expect(outcomeOf(() => readPageOperators(ours, ours.readPages()[0]!))).toEqual(expected);
    });
  }
});

describe("an XObject dictionary that cannot be read refuses the page where the first `Do` stands", () => {
  // The form's `/XObject` is `5 0 R`, and object 5 is `5 0 R` again: resolving it is refused (`ref-hops`). The operator
  // reader resolves it at the first `Do` of a name, after what came before; the glyph reader as the form opens.
  it("same outcome as the walk of every operator", () => {
    const model: DocumentModel = {
      pages: [{ body: ["q (a) Tj /A Do Q"], xobjects: ["A"] }],
      forms: [
        { body: ["/F1 9 Tf (b) Tj /Z Do /B Do"], own: [], font: true },
        { body: [], own: undefined, font: false },
        { body: [], own: undefined, font: false },
      ],
    };
    const bytes = pdfOf(model, (objects) => {
      objects[4] = "5 0 R";
      objects[5] = objects[5]!.replace("/XObject <<  >>", "/XObject 5 0 R");
    });
    const oracle = openPdfObjects(bytes);
    const expected = outcomeOf(() => oracleReadPageOperators(oracle, oracle.readPages()[0]!));
    expect(expected).toEqual({ refused: "ref-hops" });
    const ours = openPdfObjects(bytes);
    expect(outcomeOf(() => readPageOperators(ours, ours.readPages()[0]!))).toEqual(expected);
    expect(outcomeOf(() => openGlyphSource(bytes).glyphsOfPage(0))).toEqual(
      outcomeOf(() => oracleGlyphsOfPage(bytes, 0)),
    );
  });
});
