/** The reader's projects (11/12/2026): one TypeScript project per group of files (a module, `layout/`, `util/`, `model/`,
 *  the decoder, the page assembly, `pipeline/`, `lib/`), each referencing the projects it imports, all listed in
 *  `../tsconfig.projects.json`. `tsc -b` (in `npm run typecheck`) refuses an import of a project that is not referenced,
 *  types included, and any cycle between projects. Held here, what the compiler does not hold: a reference no file uses
 *  (a dependency declared and loose), the decoder project drifting from the decoder stage, a group without its project.
 *  NOT here: which file of a referenced project may be imported (`module-boundaries.test.ts`: through its entry). */

import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { DECODER_STAGE, isDecoder } from "./module-closure.test.support";
import { fromSource, isTest, parsedReader, SOURCE_ROOT, sourceFiles } from "./source-parse.test.support";

const REPO = join(SOURCE_ROOT, "..");

/** The group a source file belongs to: the decoder and the page assembly share `extractor/`, every other group is a
 *  folder. */
const groupOf = (file: string): string => {
  if (file.startsWith("extractor/")) return isDecoder(file) ? "decoder" : "assembly";
  return file.split("/")[0]!;
};

/** Where a group's project lives, relative to the repository. */
const projectOf = (group: string): string =>
  group === "decoder" || group === "assembly" ? `src/extractor/tsconfig.${group}.json` : `src/${group}/tsconfig.json`;

interface Project {
  include: string[];
  exclude?: string[];
  references?: { path: string }[];
}

const readProject = (path: string): Project => JSON.parse(readFileSync(join(REPO, path), "utf8")) as Project;

/** The groups a group's production files import, outside itself. */
function importedGroups(): Map<string, Set<string>> {
  const files = sourceFiles(SOURCE_ROOT).filter((path) => !isTest(path));
  const parse = parsedReader(files);
  const found = new Map<string, Set<string>>();
  for (const path of files) {
    const group = groupOf(fromSource(path));
    const targets = found.get(group) ?? new Set<string>();
    for (const imported of parse(path).imports) {
      if (imported.target?.endsWith(".ts") !== true) continue;
      const target = groupOf(imported.target);
      if (target !== group) targets.add(target);
    }
    found.set(group, targets);
  }
  return found;
}

describe("the reader's projects", () => {
  const imported = importedGroups();
  const groups = [...imported.keys()].sort();
  const solution = readProject("tsconfig.projects.json");

  it("the solution lists one project per group of production files, and nothing else", () => {
    expect((solution.references ?? []).map((reference) => reference.path).sort()).toEqual(groups.map(projectOf).sort());
  });

  for (const group of groups) {
    it(`${group}: its references are exactly the groups its files import`, () => {
      const path = projectOf(group);
      const references = (readProject(path).references ?? []).map((reference) =>
        relative(REPO, join(REPO, dirname(path), reference.path)).replaceAll("\\", "/"),
      );
      expect(references.sort(), "a reference no file uses is a loose dependency: remove it").toEqual(
        [...imported.get(group)!].map(projectOf).sort(),
      );
    });
  }

  it("the decoder project holds exactly the decoder stage, and the page assembly leaves it out", () => {
    const stage = DECODER_STAGE.map(
      (entry) => entry.slice("extractor/".length) + (entry.endsWith("/") ? "**/*.ts" : ""),
    );
    expect(readProject(projectOf("decoder")).include).toEqual(stage);
    expect(readProject(projectOf("assembly")).exclude).toEqual(expect.arrayContaining(stage));
  });
});
