/** What a form drawn many times COSTS, counted, not timed (counter-review of 1.0.1). A form called ten thousand times
 *  (`MAX_FORM_CALLS_PER_PAGE`) was walked operator by operator at each call, and the output ceiling
 *  (`MAX_CONTENT_OPERATORS`) only sees what a call adds: four hundred thousand operators that add nothing, drawn a thousand
 *  times, took 52 s. A form too big for the document's cache was even tokenized again at each call.
 *  Two counters: the operators of a tokenized form read by the readers, and the tokenizer passes over a form. */
import { describe, expect, it, vi } from "vitest";

const counted = vi.hoisted(() => ({ reads: 0, tokenized: 0, staleReads: 0, failedParses: 0 }));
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
    // A parse that throws is counted too: the failed reads of one object.
    parseIndirectObject: (...args: Parameters<typeof actual.parseIndirectObject>) => {
      let parsed;
      try {
        parsed = actual.parseIndirectObject(...args);
      } catch (error) {
        counted.failedParses += 1;
        throw error;
      }
      if (parsed.objectNumber === 1) counted.staleReads += 1;
      return parsed;
    },
  };
});

import { openGlyphSource } from "./pdf-glyph-source";
import { openPdfObjects } from "./pdf-objects/document";
import { readPageOperators, UNREADABLE_XOBJECT_OPERATOR } from "./pdf-ops-ours";
import { readPageFontFacts } from "./pdf-symbol-page";
import { parseIndirectObject } from "./pdf-objects/parse";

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

describe("a `Do` whose read FAILED is still visited at each call, but the object is read once for the document", () => {
  // The operator reader marks each call unreadable; the read itself fails once, is charged once, and is remembered
  // (`document.ts#objectOf`).
  const stale = pdfDrawingForm(3, "/U Do");

  it("by the operator reader, which marks each one", () => {
    const doc = openPdfObjects(stale);
    doc.readPages();
    counted.staleReads = 0;
    const ops = readPageOperators(doc, doc.readPages()[0]!);
    expect(ops.filter((op) => op.operator === UNREADABLE_XOBJECT_OPERATOR)).toHaveLength(3);
    expect(counted.staleReads).toBe(1);
  });

  it("by the glyph reader, which ignores it", () => {
    const source = openGlyphSource(stale);
    counted.staleReads = 0;
    source.glyphsOfPage(0);
    expect(counted.staleReads).toBe(1);
  });

  it("by the font walk, which ignores it", () => {
    const doc = openPdfObjects(stale);
    doc.readPages();
    counted.staleReads = 0;
    readPageFontFacts(doc, doc.readPages()[0]!);
    expect(counted.staleReads).toBe(1);
  });
});

/** A one-page PDF whose page draws `/X` 200 times, `/X` being object 5 written as `body`, which does not parse. */
function pdfDrawingBroken(body: string): Uint8Array {
  const content = "/X Do ".repeat(200);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /XObject << /X 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    body,
  ];
  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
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

describe("an object that does not parse is parsed once per document, not at each `Do` (review of formes-1.0.2)", () => {
  // A string of 100 000 bytes, then a 201-digit token: the parse scans the string and is refused (`token-too-long`, a
  // parser bound skipped as an unread part since 29/11/2026). And a merely damaged one (`syntax`).
  for (const [what, body] of [
    ["a parser bound", `<< /A (${"a".repeat(100_000)}) /B 1${"0".repeat(200)} >>`],
    ["a syntax error", `<< /A (${"a".repeat(100_000)}) /B ] >>`],
  ] as const) {
    it(`${what}: one failed parse for 200 calls, in each reader`, () => {
      const bytes = pdfDrawingBroken(body);
      const doc = openPdfObjects(bytes);
      const page = doc.readPages()[0]!;
      counted.failedParses = 0;
      const ops = readPageOperators(doc, page);
      expect(ops.filter((op) => op.operator === UNREADABLE_XOBJECT_OPERATOR)).toHaveLength(200);
      openGlyphSource(bytes).glyphsOfPage(0);
      readPageFontFacts(doc, page);
      // Unguarded, 200 failed parses per reader: one for the operator reader and the font walk (one document), one for
      // the glyph reader (its own document).
      expect(counted.failedParses).toBe(2);
    });
  }
});

/** A one-page PDF whose page draws `/X1` … `/Xn`, object 4+i being `objects[i - 1]`, then `tail` (written last, before
 *  the table). */
function pdfOfObjects(objects: readonly string[], tail = ""): Uint8Array {
  const names = objects.map((_, i) => `/X${i + 1}`);
  const content = names.map((name) => `${name} Do`).join(" ");
  const xobjects = names.map((name, i) => `${name} ${i + 5} 0 R`).join(" ");
  const all = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    `<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /XObject << ${xobjects} >> >> >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ...objects,
  ];
  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  all.forEach((object, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  file += tail;
  const xrefAt = file.length;
  let table = `xref\n0 ${all.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  return Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
}

/** The reason a page's operator reading is refused for, `undefined` when it reads. */
function operatorRefusalOf(bytes: Uint8Array): string | undefined {
  const doc = openPdfObjects(bytes);
  try {
    readPageOperators(doc, doc.readPages()[0]!);
    return undefined;
  } catch (error) {
    return (error as { reason?: string }).reason;
  }
}

const FORM = "/Type /XObject /Subtype /Form /BBox [0 0 10 10]";

describe("a parse that fails is charged for what IT read, once (counter-review of formes-1.0.2)", () => {
  it("the bytes a failed parse read, up to its refusal", () => {
    const bytes = pdfDrawingBroken(`<< /A (${"a".repeat(100_000)}) /B 1${"0".repeat(200)} >>`);
    const offset = Buffer.from(bytes).indexOf("5 0 obj");
    let scanned = 0;
    expect(() =>
      parseIndirectObject(
        bytes,
        offset,
        () => undefined,
        (count) => {
          scanned += count;
        },
      ),
    ).toThrow(expect.objectContaining({ reason: "token-too-long", objectNumber: 5 }));
    // The string and the head of the long token; never past the end of the object.
    expect(scanned).toBeGreaterThan(100_000);
    expect(scanned).toBeLessThan(100_300);
  });

  it("failed parses are charged to the document: their scans alone exhaust its budget", () => {
    // 210 objects each opening a string that never closes: each read scans a megabyte (`MAX_STRING_BYTES`) of the
    // padding after them and is refused (`string-too-long`, an unread part). 210 MB charged > MAX_DOCUMENT_BYTES.
    const objects = Array.from({ length: 210 }, () => "<< /A (");
    expect(operatorRefusalOf(pdfOfObjects(objects, `%${"a".repeat(1_100_000)}\n`))).toBe("document-too-large");
    // Scanning 200 MB takes about 12 s alone, more under the suite's load: the deadline is the suite's 30 s times
    // four. What the test bounds is bytes charged, not time.
  }, 120_000);

  it("a /Length object that fails is charged once, not once per stream that names it", () => {
    // 250 forms whose `/Length` is object 255: a megabyte string then a 201-digit token. Charged 250 times, it was
    // `document-too-large`; charged once, the 250 forms are unread parts.
    const lengthObject = `<< /A (${"a".repeat(1_000_000)}) /B 1${"0".repeat(200)} >>`;
    const forms = Array.from({ length: 250 }, () => `<< ${FORM} /Length 255 0 R >>\nstream\nq Q\nendstream`);
    const bytes = pdfOfObjects([...forms, lengthObject]);
    const doc = openPdfObjects(bytes);
    const ops = readPageOperators(doc, doc.readPages()[0]!);
    expect(ops.filter((op) => op.operator === UNREADABLE_XOBJECT_OPERATOR)).toHaveLength(251);
  });

  it("a /Length that names no object is a fixed failure, remembered: one parse for 200 calls", () => {
    // `/Length 99 0 R`, absent from the table: `length-unresolved`, the same at every read, unlike the guard against a
    // `/Length` that points back at an object being read.
    const form = `<< ${FORM} /A (${"a".repeat(1_000_000)}) /Length 99 0 R >>\nstream\nq Q\nendstream`;
    const doc = openPdfObjects(pdfDrawingBroken(form));
    counted.failedParses = 0;
    const ops = readPageOperators(doc, doc.readPages()[0]!);
    expect(ops.filter((op) => op.operator === UNREADABLE_XOBJECT_OPERATOR)).toHaveLength(200);
    expect(counted.failedParses).toBe(1);
  });
});

describe("a /Length that names its own object is a fixed failure, remembered (second counter-review)", () => {
  it("one failed parse for 200 calls, 200 unread parts", () => {
    // The loop is written in the file: it fails the same way from wherever the object is reached.
    const form = `<< ${FORM} /A (${"a".repeat(1_000_000)}) /Length 5 0 R >>\nstream\nq Q\nendstream`;
    const doc = openPdfObjects(pdfDrawingBroken(form));
    counted.failedParses = 0;
    const ops = readPageOperators(doc, doc.readPages()[0]!);
    expect(ops.filter((op) => op.operator === UNREADABLE_XOBJECT_OPERATOR)).toHaveLength(200);
    expect(counted.failedParses).toBe(1);
  });
});
