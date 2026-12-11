/**
 * TASK 8 of the « page plan » chantier: THE BOUNDARY. Nobody but the plan asks for the geometry of a page.
 *
 * What this guard holds: the LIST of production files that touch `readingBands`, `readingSegments` or `bandedSplit`.
 * A list, not a count — a name that appears fails, even if another one is gone. Without it, step 2 could fix the drop
 * cap in the plan while a second path goes on deciding beside it, and the defect would come back by the back door.
 *
 * ⚠️ A GUARD HAS A PERIMETER, AND A PERIMETER THAT SHRINKS DOES NOT FAIL (paid on 13/11/2026 on the `fast-xml-parser`
 * guard, which swept 79 files out of 461 since the split into packages). Hence the two coverage checks before the list.
 *
 * SWEEPS ITS OWN PACKAGE ALONE (19/11/2026): this package is the whole tree, and the base is an installed dependency.
 * An application that installs the package reaches the band reader through the package's entries only.
 *
 * This file belongs to the `main` batch: it reads sources, it extracts nothing.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// Its own package is found from where this file stands, never by its folder's name: the same path in the home
// repository and in the package's own.
const OWN_SOURCES = join(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/i.test(path) ? [path] : [];
  });

/** A VALUE taken from the band reader, in any form — a named or namespace import, a re-export, a dynamic import;
 *  a type-only import loads nothing and a mention in a comment is not a call (review of 14/11/2026, R7: the named
 *  import of the three readers was the only form seen).
 *  SINCE 10/12/2026 the reader lives in the reading module and is reached through its entry (`reading/index.ts`), which
 *  also hands out names that are not the band reader (`declaredRanks`, `segmentsInDeclaredOrder`): a named import counts when it names one of
 *  the three readers, whatever the path; a namespace or dynamic import counts when it reaches the reader's file or the
 *  module's entry. */
const BAND_READER_NAMES = /\b(?:readingBands|readingSegments|bandedSplit)\b/;
const BAND_READER_PATH = /(?:pdf-bands|\/reading(?:\/index)?)(?:\.ts)?$/;
const IMPORTS_AND_EXPORTS =
  /(?:\bimport(?!\s+type\b)\s([^;]*?)\bfrom|\bexport\s([^;]*?)\bfrom|\bimport\s*\()\s*["']([^"']*)["']/g;
const callsTheBandReader = (source: string): boolean =>
  [...source.matchAll(IMPORTS_AND_EXPORTS)].some(([, imported, exported, specifier]) => {
    const clause = imported ?? exported;
    if (clause === undefined || clause.includes("*")) return BAND_READER_PATH.test(specifier ?? "");
    const valueNames = clause.replace(/\btype\s+\w+/g, "");
    return BAND_READER_NAMES.test(valueNames);
  });

describe("la frontière du plan de page", () => {
  it("🔴 seuls le plan — et la prose des pages à tableau, nommée ici — demandent la géométrie d'une page", () => {
    const scanned = walk(OWN_SOURCES).filter((path) => !/\.test(\.support)?\.tsx?$/.test(path));
    // Measured on 19/11/2026: 135 production files in this package (167 when this test also swept the base). The floor
    // says the sweep does not collapse.
    expect(scanned.length, "le balayage a rétréci : les sources du paquet ont changé de place").toBeGreaterThan(120);

    const callers = scanned
      .filter((path) => callsTheBandReader(readFileSync(path, "utf8")))
      .map((path) => path.slice(OWN_SOURCES.length + 1).replace(/\\/g, "/"))
      .sort();
    // `pdf-page-plan.ts` is the intended boundary. `pdf-page-tables.ts` is the named exception: `bandedSplit` cuts the
    // prose around a grid into four named parts, which the plan (slices and segments) has no shape for yet.
    // `reading/index.ts` is the module's entry: it re-exports the readers and calls none.
    expect(callers).toEqual(["extractor/pdf-page-plan.ts", "extractor/pdf-page-tables.ts", "reading/index.ts"]);
  });

  it("le motif distingue un APPEL d'une mention en commentaire", () => {
    // The pattern must not count the comments that cite these names, or the list would be noise.
    expect(callsTheBandReader(`import { readingBands, readingSegments, type ReadSegment } from "../reading";`)).toBe(
      true,
    );
    expect(callsTheBandReader(" * voir `pdf-bands.ts#readingSegments`, qui se récurse dessus")).toBe(false);
  });

  it("🔴 the pattern also sees a namespace import, a re-export and a dynamic import, and lets a type-only import pass", () => {
    // Review of 14/11/2026 (R7): a named import was the only form seen, so `import * as bands` then
    // `bands.readingBands(...)`, or a module re-exporting the reader, went around the boundary unseen.
    expect(callsTheBandReader(`import * as bands from "../reading";`)).toBe(true);
    expect(callsTheBandReader(`export { readingBands } from "../reading";`)).toBe(true);
    expect(callsTheBandReader(`const bands = await import("../reading");`)).toBe(true);
    expect(callsTheBandReader(`import type { ReadSegment } from "../reading";`)).toBe(false);
    // Through the entry, a name that is not the band reader is not a call (10/12/2026).
    expect(callsTheBandReader(`import { declaredRanks, type DeclaredZone } from "../reading";`)).toBe(false);
    expect(callsTheBandReader(`import { bandedSplit, type ReadSegment } from "../../reading";`)).toBe(true);
    // Review of 11/12/2026: the entry spelled out (`reading/index`) went unseen by both guards.
    expect(callsTheBandReader(`import * as bands from "../reading/index";`)).toBe(true);
    expect(callsTheBandReader(`const bands = await import("../reading/index.ts");`)).toBe(true);
  });
});
