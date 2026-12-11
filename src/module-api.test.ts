/** The public API of each module, frozen (11/12/2026): what its entry hands out, name by name with its kind, is
 *  written in `./module-api.json`. A name that appears, disappears or changes kind at an entry shows in the diff of that
 *  file, as a version bump of a library would: the change is a decision, made in the open.
 *  And every value an entry hands out is read outside its module by production code (counter-review of 11/12/2026: an
 *  entry that hands out a rule no one outside calls invites a neighbour to call the rule instead of the reading), or is
 *  declared below as the tool of a test of another module, with its reason.
 *  NOT here: whether a name may be handed out at all (`module-boundaries.test.ts`, the inverted guard), nor the
 *  package's own public doors (`lib/*.door.test.ts`). */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { handedOut, MODULE_BOUNDARIES } from "./module-boundaries.test.support";
import { byCodePoint, fromSource, isTest, parsedReader, SOURCE_ROOT, sourceFiles } from "./source-parse.test.support";

const FROZEN = JSON.parse(readFileSync(join(SOURCE_ROOT, "module-api.json"), "utf8")) as Record<string, string[]>;

/** What an entry hands out, as « kind name », sorted. */
const apiOf = (folder: string, files: readonly string[]): string[] =>
  [
    ...handedOut(
      MODULE_BOUNDARIES.find((boundary) => boundary.folder === folder)!,
      files,
    ),
  ]
    .map(([name, kind]) => `${kind} ${name}`)
    .sort(byCodePoint);

/** Values an entry hands out that only a test of ANOTHER module reads, as a tool to build its input, with the reason. */
const TEST_TOOL_DOORS: Readonly<Record<string, readonly string[]>> = {
  // `extractor/pdf-columns.test.ts` reads the line grouping and the tabularity signal on the glyph fragments of real
  // PDFs, which only the extractor gives; the tables cannot import the extractor.
  tables: ["groupFragmentsIntoVisualLines", "hasWeakTabularitySignal"],
  // Tests of the lists, headings and links build their paragraphs from lines with it, the way the page does.
  paragraphs: ["paragraphsFromLines"],
  // `extractor/pdf-declared-order.fixtures.test.ts` reads the declared order of real tagged PDFs.
  reading: ["declaredRanks"],
  // `page-plan/pdf-page-plan.test.ts` gives the plan the column cuts of a real document.
  columns: ["findDocumentColumnCuts"],
};

/** The names files outside a module import or re-export from its entry, production and tests apart. */
function outsideReaders(folder: string, files: readonly string[]): { production: Set<string>; tests: Set<string> } {
  const parse = parsedReader(files);
  const entry = `${folder}/index.ts`;
  const production = new Set<string>();
  const tests = new Set<string>();
  for (const path of files) {
    const file = fromSource(path);
    if (file.startsWith(`${folder}/`)) continue;
    const parsed = parse(path);
    const names = [
      ...parsed.imports.filter((load) => load.target === entry).flatMap((load) => load.names),
      ...parsed.reexports.filter((load) => load.target === entry).map((load) => load.original),
    ];
    for (const name of names) (isTest(file) ? tests : production).add(name);
  }
  return { production, tests };
}

describe("the public API of each module", () => {
  const files = sourceFiles(SOURCE_ROOT);

  it("module-api.json lists the modules and nothing else", () => {
    expect(Object.keys(FROZEN).sort(byCodePoint)).toEqual(
      MODULE_BOUNDARIES.map((boundary) => boundary.folder).sort(byCodePoint),
    );
  });

  for (const { folder } of MODULE_BOUNDARIES) {
    it(`🔴 ${folder}: every value its entry hands out is read outside the module, or declared a test's tool`, () => {
      const readers = outsideReaders(folder, files);
      const tools = TEST_TOOL_DOORS[folder] ?? [];
      const values = (FROZEN[folder] ?? [])
        .filter((entry) => !entry.startsWith("type "))
        .map((entry) => entry.split(" ")[1]!);
      expect(
        values.filter((name) => !readers.production.has(name) && !tools.includes(name)),
        "hand it out only if production outside reads it; else move its tests into the module",
      ).toEqual([]);
      expect(
        tools.filter((name) => readers.production.has(name) || !readers.tests.has(name)),
        "a declared tool is read by a test outside, and by no production",
      ).toEqual([]);
    });

    it(`${folder}: its entry hands out exactly what module-api.json writes`, () => {
      expect(apiOf(folder, files), "a change of a module's API is a decision: write it in module-api.json").toEqual(
        FROZEN[folder],
      );
    });
  }
});
