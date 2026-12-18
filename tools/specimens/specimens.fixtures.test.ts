/** The specimen store (`../../specimens/*.jsonl`): every specimen and near miss of every family has its line, and the
 *  files are exactly what `./generate.ts` writes (the reader re-reads each case; a measure is never written by hand).
 *  Reads PDFs with our reader. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { WRITTEN_CASES } from "./cases";
import { STORED_FAMILIES } from "./families";
import { specimenLines } from "./measure";
import { fileTexts, parseLines, type SpecimenLine } from "./schema";

const STORE = join(import.meta.dirname, "..", "..", "specimens");

/** The files of the store, by decision. */
const storedTexts = (): Map<string, string> =>
  new Map(
    existsSync(STORE)
      ? readdirSync(STORE)
          .filter((name) => name.endsWith(".jsonl"))
          .map((name) => [
            name.slice(0, -".jsonl".length),
            readFileSync(join(STORE, name), "utf8").replaceAll("\r\n", "\n"),
          ])
      : [],
  );

const storedLines = (): SpecimenLine[] => [...storedTexts().values()].flatMap(parseLines);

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

  it("🔴 the files are exactly what the reader measures today (`npx tsx tools/specimens/generate.ts` rewrites them)", async () => {
    // FAILS WITH (18/12/2026): « expected 0 to be greater than 0 »: the generator measured nothing yet.
    const generated = fileTexts(await specimenLines());
    expect(generated.size).toBeGreaterThan(0);
    expect(storedTexts()).toEqual(generated);
  }, 900_000);
});
