/** The specimen store (`../../specimens/*.jsonl`), as written: every specimen and near miss of every family has its
 *  line, and every line is well formed. Fast: reads the files only. That they are what the reader measures today is
 *  `./specimens.heavy.test.ts` (`npm run test:heavy`). */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { WRITTEN_CASES } from "./cases";
import { STORED_FAMILIES } from "./families";
import { fileTexts, lineFaults, type SpecimenLine } from "./schema";
import { storedLines, storedTexts } from "./store";

const FIXTURES = join(import.meta.dirname, "..", "..", "fixtures");

describe("the specimen store", () => {
  it("🔴 every specimen of every family has its line, under its family's decision", () => {
    // FAILS WITH (18/12/2026): « expected [ …(107) ] to deeply equal [] », first « tables | fill-in form |
    // docx-reel/06-homes-england-ims-registration-Word.pdf p6 »: no store yet.
    const lines = storedLines();
    const missing = STORED_FAMILIES.flatMap((family) =>
      family.specimens
        .filter(
          (specimen) =>
            !lines.some(
              (line) =>
                line.source === "family" &&
                line.decision === family.decision &&
                line.family === family.name &&
                line.expected === (family.appliesTo(specimen) ? family.name : "none") &&
                line.pdf === specimen.file &&
                line.page === specimen.page &&
                line.date === specimen.date,
            ),
        )
        .map((specimen) => `${family.decision} | ${family.name} | ${specimen.file} p${specimen.page}`),
    );
    expect(missing).toEqual([]);
  });

  it("🔴 every near miss a family lists, and every written case, has its line", () => {
    // FAILS WITH (18/12/2026): « expected [ …(2) ] to deeply equal [] », the two near misses of « plain band under a
    // title »: no store yet.
    const lines = storedLines();
    const nearMisses = STORED_FAMILIES.flatMap((family) =>
      family.nearMisses.map((miss) => ({ family: family.name, pdf: miss.file, page: miss.page, source: "rejected" })),
    );
    const written = WRITTEN_CASES.map(({ family, pdf, page, source }) => ({ family, pdf, page, source }));
    const missing = [...nearMisses, ...written].filter(
      (wanted) =>
        !lines.some(
          (line) =>
            line.family === wanted.family &&
            line.pdf === wanted.pdf &&
            line.page === wanted.page &&
            line.source === wanted.source,
        ),
    );
    expect(missing).toEqual([]);
  });

  it("🔴 each written case names a family of the store", () => {
    const names = new Set(STORED_FAMILIES.map((family) => family.name));
    expect(WRITTEN_CASES.filter((written) => !names.has(written.family))).toEqual([]);
  });

  it("🔴 a line's faults are named", () => {
    // FAILS WITH (18/12/2026): « lineFaults is not a function »: no check of the lines yet.
    const line: SpecimenLine = {
      pdf: "pdf/x.pdf",
      page: 0,
      zone: { x0: 5, y0: 0, x1: 1, y1: 1 },
      decision: "tables",
      family: "f",
      expected: "f",
      source: "family",
      date: "18/12/2026",
      why: "w",
      instances: -1,
      measures: { a: Number.NaN },
    };
    expect(lineFaults(line, "figures", () => false)).toEqual([
      "pdf/x.pdf p0 (f): the PDF is not under fixtures/",
      "pdf/x.pdf p0 (f): page 0 is no page",
      "pdf/x.pdf p0 (f): the zone is no box",
      "pdf/x.pdf p0 (f): decision tables in the file of figures",
      "pdf/x.pdf p0 (f): date 18/12/2026 is not YYYY-MM-DD",
      "pdf/x.pdf p0 (f): instances -1",
      "pdf/x.pdf p0 (f): measure a is no number, yes/no or word",
    ]);
  });

  it("🔴 every line is well formed, and each file is written as the store writes it (sorted, keys in order)", () => {
    const texts = storedTexts();
    const faults = [...texts].flatMap(([decision, text]) =>
      text
        .split("\n")
        .filter((row) => row.trim() !== "")
        .flatMap((row) =>
          lineFaults(JSON.parse(row) as SpecimenLine, decision, (pdf) => existsSync(join(FIXTURES, pdf))),
        ),
    );
    expect(faults).toEqual([]);
    expect(texts).toEqual(fileTexts(storedLines()));
  });
});
