import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

describe("built PDFs: a PDF a test used to build, read from its frozen file (14/12/2026)", () => {
  it("🔴 reads fixtures/pdf-built/<test>/<name>.pdf", () => {
    // FAILS WITH: Error: Cannot find module './built-pdf.test.support'
    const root = mkdtempSync(join(tmpdir(), "built-"));
    mkdirSync(join(root, "fixtures/pdf-built/a-test"), { recursive: true });
    writeFileSync(join(root, "fixtures/pdf-built/a-test/one page.pdf"), new Uint8Array([37, 80, 68, 70]));
    expect([...builtPdf("a-test", "one page", root)]).toStrictEqual([37, 80, 68, 70]);
  });

  it("names the missing file instead of reading nothing", () => {
    const root = mkdtempSync(join(tmpdir(), "built-"));
    expect(() => builtPdf("a-test", "absent", root)).toThrow("fixtures/pdf-built/a-test/absent.pdf");
  });
});
