/** The group a `BDC /OC` names, through the whole reader (counter-review of 18/12/2026): a membership dictionary written
 *  any way the norm allows, a damaged group, a damaged configuration. What we cannot judge is SHOWN. */
import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";
import { openPdfObjects } from "./pdf-objects/document";
import { readPageOperators } from "./pdf-ops-ours";

const CONFIGURATION = "<< /OCGs [7 0 R 8 0 R] /D << /OFF [8 0 R] >> >>";
/** A one-page PDF writing « Layered words » inside `/OC /L BDC`, `/L` being object 6. Groups: 7 shown, 8 hidden. */
function pdfOf(group: string, { configuration = CONFIGURATION, repeats = 1 } = {}): Uint8Array {
  const section = "/OC /L BDC BT /F 20 Tf 50 600 Td (Layered words) Tj ET EMC\n";
  const content = `BT /F 20 Tf 50 700 Td (Plain words) Tj ET\n${section}${"/OC /L BDC EMC\n".repeat(repeats - 1)}`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R /OCProperties 9 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 600 800] >>",
    "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /Font << /F 5 0 R >> /Properties << /L 6 0 R >> >> >>",
    `<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    group,
    "<< /Type /OCG /Name (On) >>",
    "<< /Type /OCG /Name (Off) >>",
    configuration,
  ];
  let file = "%PDF-1.7\n";
  let table = `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f\r\n`;
  objects.forEach((body, index) => {
    table += `${String(file.length).padStart(10, "0")} 00000 n\r\n`;
    file += `${String(index + 1)} 0 obj\n${body}\nendobj\n`;
  });
  const trailer = `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(file.length)}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(file + table + trailer, "latin1"));
}
const textOf = async (pdf: Uint8Array): Promise<string> => JSON.stringify((await extractPdf(pdf)).pages[0] ?? []);

describe("the words of a layer", () => {
  it("witness: shown in a group that is on, not in one that is off", async () => {
    expect(await textOf(pdfOf("<< /Type /OCMD /OCGs [7 0 R] >>"))).toContain("Layered words");
    expect(await textOf(pdfOf("<< /Type /OCMD /OCGs [8 0 R] >>"))).not.toContain("Layered words");
  });

  it("a membership dictionary naming one group without an array (ISO 32000-1 Table 99)", async () => {
    expect(await textOf(pdfOf("<< /Type /OCMD /OCGs 7 0 R >>"))).toContain("Layered words");
    expect(await textOf(pdfOf("<< /Type /OCMD /OCGs 8 0 R >>"))).not.toContain("Layered words");
  });

  it("no group named, or a visibility expression we do not read: shown", async () => {
    expect(await textOf(pdfOf("<< /Type /OCMD >>"))).toContain("Layered words");
    expect(await textOf(pdfOf("<< /Type /OCMD /OCGs [8 0 R] /VE [/Not 8 0 R] >>"))).toContain("Layered words");
  });

  it("a damaged group, or a damaged configuration, costs no word", async () => {
    expect(await textOf(pdfOf("<< /Type /OCMD /OCGs ["))).toContain("Layered words");
    const text = await textOf(pdfOf("<< /Type /OCMD /OCGs [8 0 R] >>", { configuration: "<< /OCGs [" }));
    expect(text).toContain("Plain words");
    expect(text).toContain("Layered words");
  });

  it("a group named again and again is read once: one operand, shared", () => {
    const members = "7 0 R ".repeat(900);
    const doc = openPdfObjects(pdfOf(`<< /Type /OCMD /OCGs [${members}] >>`, { repeats: 3 }));
    const groups = readPageOperators(doc, doc.readPages()[0]!)
      .filter(({ operator }) => operator === "beginMarkedContentProps")
      .map(({ operands }) => (operands as unknown[])[1]);
    expect(groups).toHaveLength(3);
    expect(new Set(groups).size).toBe(1);
    expect((groups[0] as { ids: string[] }).ids).toEqual(["7R"]);
  });

  it("past the cap on members, the group is shown", async () => {
    const members = "8 0 R ".repeat(1_001);
    expect(await textOf(pdfOf(`<< /Type /OCMD /OCGs [${members}] >>`))).toContain("Layered words");
  });

  it("a group that does not read is tried once, not at every section", async () => {
    // Its /P is object 9, cut short. Before: 250 sections of 20 000 members took 6.9 s (review of 18/12/2026).
    const group = `<< /Type /OCMD /OCGs [${"7 0 R ".repeat(20_000)}] /P 9 0 R >>`;
    const start = performance.now();
    expect(await textOf(pdfOf(group, { configuration: "<< /X [", repeats: 2_000 }))).toContain("Layered words");
    expect(performance.now() - start).toBeLessThan(5_000);
  });

  it("a configuration that trips a bound of the parser shows every layer, on every page alike", async () => {
    const configuration = `<< /OCGs [8 0 R] /D << /OFF [8 0 R] >> /X ${"9".repeat(200)} >>`;
    const text = await textOf(pdfOf("<< /Type /OCMD /OCGs [8 0 R] >>", { configuration }));
    expect(text).toContain("Plain words");
    expect(text).toContain("Layered words");
  });
});
