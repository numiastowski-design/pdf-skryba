/** The facts of a PDF read from REAL files: which tool wrote it
 *  (from OUR table, never the raw string), its PDF version, whether it is tagged. The
 *  Producer/Creator strings quoted below were read off each fixture once.
 *  NOT here: the same facts on the documents this package may not carry (Word, InDesign, Canva, Google Docs, Pages and
 *  PowerPoint exports, a Xerox scan). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { extractPdf } from "./pdf";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (path: string) => new Uint8Array(readFileSync(join(here, "../../fixtures", path)));

/** One extraction per file for the whole suite: the per-case tests, the pages test and the raw-string test all read the same
 *  PDFs, and a full extraction costs about a second each (the raw-string test alone re-ran them for 16 s). */
const extractions = new Map<string, ReturnType<typeof extractPdf>>();
const extracted = (path: string): ReturnType<typeof extractPdf> => {
  let result = extractions.get(path);
  if (result === undefined) {
    result = extractPdf(fixture(path));
    extractions.set(path, result);
  }
  return result;
};

const CASES: {
  path: string;
  strings: string;
  tool: string | undefined;
  toolVersion?: string;
  pdfVersion: string;
  tagged: boolean;
  linearized?: true;
  form?: true;
}[] = [
  {
    path: "pdf/31-Guide-Demarche-AAP-LibreOffice.pdf",
    strings: "LibreOffice 7.2 / Writer",
    tool: "libreoffice",
    toolVersion: "7.2",
    pdfVersion: "1.6",
    tagged: false,
  },
  {
    path: "pdf/05a-Rapport-Annuel-Digital.pdf",
    strings: "ReportLab PDF Library - (opensource)",
    tool: "reportlab",
    pdfVersion: "1.4",
    tagged: false,
  },
  // Outside our table: « another tool » (ugly and visible rather than wrong).
  { path: "pdf/05d-Dossier-Mixte.pdf", strings: "pypdf", tool: "other", pdfVersion: "1.4", tagged: false },
  // A Creator that is a file name of ours: classified, never carried.
  {
    path: "pdf/11-Brochure-Deux-Colonnes.pdf",
    strings: "d2c fixture generator / 11-Brochure-Deux-Colonnes.generator.mjs",
    tool: "other",
    pdfVersion: "1.7",
    tagged: false,
  },
  // No Producer, no Creator: nothing to say about the tool. (05b, the 40-page scan, is over the page cap and never reaches here.)
  {
    path: "pdf/22-Tableau-Balise-En-Tetes-Faux.pdf",
    strings: "none",
    tool: undefined,
    pdfVersion: "1.7",
    tagged: true,
  },
];

describe("the facts of a real PDF", () => {
  for (const c of CASES) {
    it(`${c.path} (${c.strings})`, async () => {
      const { documentFacts } = await extracted(c.path);
      expect(documentFacts, "extractPdf must hand the document's facts back").toBeDefined();
      expect(documentFacts?.tool).toBe(c.tool);
      expect(documentFacts?.toolVersion).toBe(c.toolVersion);
      expect(documentFacts?.pdfVersion).toBe(c.pdfVersion);
      expect(documentFacts?.isTagged).toBe(c.tagged);
      expect(documentFacts?.isLinearized).toBe(c.linearized);
      expect(documentFacts?.hasForm).toBe(c.form);
    });
  }

  // The second reading was pdf-lib's object model until 14/12/2026 (the dependency left); it is now the file's BYTES, read
  // with no PDF reader at all. A catalog inside a compressed object stream (`/ObjStm`) is invisible to it, so those files
  // are left out of this comparison, not counted as agreeing.
  it("tagged agrees with a second, independent reading: /StructTreeRoot WITH a /ParentTree in the bytes", () => {
    const read = CASES.filter((c) => !Buffer.from(fixture(c.path)).includes("/ObjStm"));
    expect(
      read.some((c) => c.tagged),
      "a tagged case must be read, or the agreement says nothing",
    ).toBe(true);
    for (const c of read) {
      const bytes = Buffer.from(fixture(c.path));
      expect(c.tagged, c.path).toBe(bytes.includes("/StructTreeRoot") && bytes.includes("/ParentTree"));
    }
  });

  it("counts the pages of the file", async () => {
    const { documentFacts, pages } = await extracted("pdf/05d-Dossier-Mixte.pdf");
    expect(documentFacts?.pages).toBe(3);
    expect(pages.length).toBe(3);
  });

  it("carries no producer when the file writes none", async () => {
    const { documentFacts } = await extracted("pdf/22-Tableau-Balise-En-Tetes-Faux.pdf");
    expect(documentFacts).toBeDefined();
    expect("producer" in (documentFacts ?? {})).toBe(false);
  });

  it("names which pages are scans (no text), which carry an invisible text layer, in 0-based order", async () => {
    const mixed = await extracted("pdf/05d-Dossier-Mixte.pdf");
    expect(mixed.documentFacts?.scannedPageIndices).toEqual([1, 2]);
    expect(mixed.documentFacts?.invisibleTextPageIndices).toEqual([]);
    const layered = await extracted("pdf/12-Archive-OCR-Ancien.pdf");
    expect(layered.documentFacts?.scannedPageIndices).toEqual([]);
    expect(layered.documentFacts?.invisibleTextPageIndices).toEqual([0]);
  });
});

// Extension of 02/10/2026: the attached files and the digital signatures the file declares. Read by pdf.js 6.2.108 until its removal
// (`getAttachments()`: the /Names /EmbeddedFiles tree, ISO 32000-1 §7.11.4; `getSignatures()`: the /FT /Sig form fields that
// carry a signature dictionary /V, §12.7.4.5 and §12.8), now by our reader (`pdf-document-info.ts`). Real files of the pdf.js test corpus (`fixtures/pdf/pdfjs-tests/PROVENANCE.md`).
describe("attached files and digital signatures", () => {
  it("a PDF with one attached file counts it, and no signature", async () => {
    const { documentFacts } = await extracted("pdf/pdfjs-tests/attachment.pdf");
    expect(documentFacts?.attachedFiles).toBe(1);
    expect("signatures" in (documentFacts ?? {})).toBe(false);
  });

  it("a signed PDF counts its signature, and no attached file", async () => {
    const { documentFacts } = await extracted("pdf/pdfjs-tests/signed_verified.pdf");
    expect(documentFacts?.signatures).toBe(1);
    expect("attachedFiles" in (documentFacts ?? {})).toBe(false);
  });

  it("a plain PDF carries neither: nothing is said when it is zero", async () => {
    const { documentFacts } = await extracted("pdf/05a-Rapport-Annuel-Digital.pdf");
    expect(documentFacts).toBeDefined();
    expect("attachedFiles" in (documentFacts ?? {})).toBe(false);
    expect("signatures" in (documentFacts ?? {})).toBe(false);
  });
});
