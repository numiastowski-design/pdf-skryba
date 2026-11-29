/** What a form drawn many times COSTS, counted, not timed (counter-review of 1.0.1). A form called ten thousand times
 *  (`MAX_FORM_CALLS_PER_PAGE`) was walked operator by operator at each call, and the output ceiling
 *  (`MAX_CONTENT_OPERATORS`) only sees what a call adds: four hundred thousand operators that add nothing, drawn a thousand
 *  times, took 52 s. A form too big for the document's cache was even tokenized again at each call.
 *  Two counters: the operators of a tokenized form read by the readers, and the tokenizer passes over a form. */
import { describe, expect, it, vi } from "vitest";

const counted = vi.hoisted(() => ({ reads: 0, tokenized: 0, staleReads: 0 }));
vi.mock("./pdf-page-content", async (importActual) => {
  const actual = await importActual<typeof import("./pdf-page-content")>();
  return {
    ...actual,
    // Every element read of a form's operators is counted: the walk of a reader is what it reads.
    parsedFormOf: (...args: Parameters<typeof actual.parsedFormOf>) =>
      new Proxy(actual.parsedFormOf(...args), {
        get(target, key, receiver) {
          if (typeof key === "string" && /^\d+$/.test(key)) counted.reads += 1;
          return Reflect.get(target, key, receiver) as unknown;
        },
      }),
  };
});
vi.mock("./pdf-objects/content", async (importActual) => {
  const actual = await importActual<typeof import("./pdf-objects/content")>();
  return {
    ...actual,
    tokenizeContent: (...args: Parameters<typeof actual.tokenizeContent>) => (
      (counted.tokenized += 1),
      actual.tokenizeContent(...args)
    ),
  };
});

vi.mock("./pdf-objects/parse", async (importActual) => {
  const actual = await importActual<typeof import("./pdf-objects/parse")>();
  return {
    ...actual,
    // The reads that land on object 1 once the document is open are the stale reads of object 6.
    parseIndirectObject: (...args: Parameters<typeof actual.parseIndirectObject>) => {
      const parsed = actual.parseIndirectObject(...args);
      if (parsed.objectNumber === 1) counted.staleReads += 1;
      return parsed;
    },
  };
});

import { openGlyphSource } from "./pdf-glyph-source";
import { openPdfObjects } from "./pdf-objects/document";
import { readPageOperators, UNREADABLE_XOBJECT_OPERATOR } from "./pdf-ops-ours";
import { readPageFontFacts } from "./pdf-symbol-page";

/** A one-page PDF whose page draws the form `/F` `calls` times; the form has no resources of its own. */
function pdfDrawingForm(calls: number, formBody: string): Uint8Array {
  const stream = (dict: string, body: string): string =>
    `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /XObject << /F 5 0 R /N 0 /U 6 0 R >> >> >>",
    stream("", "/F Do ".repeat(calls)),
    stream("/Type /XObject /Subtype /Form /BBox [0 0 10 10]", formBody),
  ];
  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  // Object 6, `/U`, is placed where object 1 stands: a stale entry, refused at each read (`xref-stale`) and never kept.
  offsets.push(offsets[0]!);
  const xrefAt = file.length;
  let table = `xref\n0 ${offsets.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  return Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
}

/** Operators that add nothing in any state: an operator no table maps, a path never painted, a `Do` of an absent name
 *  and one of a name that is not a stream, and the one painted path. */
const SILENT_FORM = `${"0 w /Z Do /N Do ".repeat(3_000)}0 0 m 5 5 l S ${"0 0 m ".repeat(3_000)}`;
const SILENT_OPERATORS = 12_003;
const CALLS = 300;

describe("a form drawn many times is walked once, not once per call", () => {
  it("the operator reader reads each operator of the form once for the page", () => {
    const doc = openPdfObjects(pdfDrawingForm(CALLS, SILENT_FORM));
    counted.reads = 0;
    const ops = readPageOperators(doc, doc.readPages()[0]!);
    // Each call still opens and closes the form, and paints its one path.
    expect(ops.filter((op) => op.operator === "constructPath")).toHaveLength(CALLS);
    expect(ops).toHaveLength(CALLS * 3);
    // Unguarded, CALLS × SILENT_OPERATORS reads (3.6 million).
    expect(counted.reads).toBeLessThanOrEqual(2 * SILENT_OPERATORS);
  });

  it("the glyph reader reads each operator of the form once for the page", () => {
    const source = openGlyphSource(pdfDrawingForm(CALLS, SILENT_FORM));
    counted.reads = 0;
    source.glyphsOfPage(0);
    expect(counted.reads).toBeLessThanOrEqual(2 * SILENT_OPERATORS);
  });

  it("the font walk reads each operator of the form once for the page", () => {
    const doc = openPdfObjects(pdfDrawingForm(CALLS, SILENT_FORM));
    counted.reads = 0;
    readPageFontFacts(doc, doc.readPages()[0]!);
    expect(counted.reads).toBeLessThanOrEqual(2 * SILENT_OPERATORS);
  });
});

describe("a form too big for the document's cache is tokenized once, not once per call", () => {
  // Half a million operators no table maps are priced 80 MB, past the cache (`MAX_DECODED_STREAM_BYTES`, 64 MB): each
  // one retains an operator object and a node. Unguarded, each call tokenized the form again.
  const big = pdfDrawingForm(4, "x ".repeat(500_000));

  it("by the operator reader", () => {
    const doc = openPdfObjects(big);
    counted.tokenized = 0;
    expect(readPageOperators(doc, doc.readPages()[0]!)).toHaveLength(8);
    expect(counted.tokenized).toBe(1);
  });

  it("by the glyph reader", () => {
    const source = openGlyphSource(big);
    counted.tokenized = 0;
    source.glyphsOfPage(0);
    expect(counted.tokenized).toBe(1);
  });

  it("by the font walk", () => {
    const doc = openPdfObjects(big);
    counted.tokenized = 0;
    readPageFontFacts(doc, doc.readPages()[0]!);
    expect(counted.tokenized).toBe(1);
  });
});

describe("a `Do` whose read FAILED is not taken for silent: it is read again at each call, as it was", () => {
  // Each failed read costs the document's budget again; skipping it would let through a document that budget refused.
  const stale = pdfDrawingForm(3, "/U Do");

  it("by the operator reader, which marks each one", () => {
    const doc = openPdfObjects(stale);
    doc.readPages();
    counted.staleReads = 0;
    const ops = readPageOperators(doc, doc.readPages()[0]!);
    expect(ops.filter((op) => op.operator === UNREADABLE_XOBJECT_OPERATOR)).toHaveLength(3);
    expect(counted.staleReads).toBe(3);
  });

  it("by the glyph reader, which ignores it", () => {
    const source = openGlyphSource(stale);
    counted.staleReads = 0;
    source.glyphsOfPage(0);
    expect(counted.staleReads).toBe(3);
  });

  it("by the font walk, which ignores it", () => {
    const doc = openPdfObjects(stale);
    doc.readPages();
    counted.staleReads = 0;
    readPageFontFacts(doc, doc.readPages()[0]!);
    expect(counted.staleReads).toBe(3);
  });
});
