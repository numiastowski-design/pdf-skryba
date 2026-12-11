/** The public API of each module, frozen (11/12/2026): what its entry hands out, name by name with its kind, is
 *  written in `./module-api.json`. A name that appears, disappears or changes kind at an entry shows in the diff of that
 *  file, as a version bump of a library would: the change is a decision, made in the open.
 *  NOT here: whether a name may be handed out at all (`module-boundaries.test.ts`, the inverted guard), nor the
 *  package's own public doors (`lib/*.door.test.ts`). */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { handedOut, MODULE_BOUNDARIES } from "./module-boundaries.test.support";
import { byCodePoint, SOURCE_ROOT, sourceFiles } from "./source-parse.test.support";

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

describe("the public API of each module", () => {
  const files = sourceFiles(SOURCE_ROOT);

  it("module-api.json lists the modules and nothing else", () => {
    expect(Object.keys(FROZEN).sort(byCodePoint)).toEqual(
      MODULE_BOUNDARIES.map((boundary) => boundary.folder).sort(byCodePoint),
    );
  });

  for (const { folder } of MODULE_BOUNDARIES) {
    it(`${folder}: its entry hands out exactly what module-api.json writes`, () => {
      expect(apiOf(folder, files), "a change of a module's API is a decision: write it in module-api.json").toEqual(
        FROZEN[folder],
      );
    });
  }
});
