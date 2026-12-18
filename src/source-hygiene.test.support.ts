/** What every guard of the modules takes for granted about the sources (audit of 11/12/2026), each held here:
 *   - a load is a plain string: an `import(...)` of a computed path, or a `require(...)`, escapes every guard;
 *   - `src/` holds TypeScript sources, the listed data files and the projects the solution lists
 *     (`../tsconfig.projects.json`) only: a `.js`, `.mts`, `.cts`, `.tsx` or `.d.ts` file is read by no guard;
 *   - a production file imports no test file nor test support;
 *   - the development tools (`tools/`, `scripts/`) reach a module through its entry, as `src/` does;
 *   - a constant holding a decision is named as a rule (SCREAMING_CASE), the only name the guards recognise. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import type { ModuleBoundary } from "./module-boundaries.test.support";
import { isTest, parsedReader, SOURCE_ROOT, type SourceReader } from "./source-parse.test.support";

export const REPOSITORY_ROOT = join(SOURCE_ROOT, "..");

/** A path relative to the repository, with `/` between folders. */
export const fromRepository = (path: string): string => relative(REPOSITORY_ROOT, path).replaceAll("\\", "/");

/** Sources that load a computed path, relative to `src/`, each for a stated reason. */
export const LOOSE_LOADS_ALLOWED: readonly string[] = [
  // Runs the README's examples, written to a temporary folder as they are printed: their path is known at run time only.
  "readme-examples.test.ts",
];

/** The data files of `src/`, relative to it: the size ratchet's baseline and three test fixtures. */
export const DATA_FILES: readonly string[] = [
  "extractor/jpeg-reference/libjpeg-turbo.fixture.json",
  "file-size-baseline.json",
  "module-api.json",
  "tables/detect/boxes-in-voids.fixture.json",
  "tables/render/cell-text.superscript.fixture.json",
];

/** Imports of a development tool past a module's entry, as « tool -> target », each for a stated reason. */
export const TOOL_EXCEPTIONS: readonly string[] = [
  // The teacher of the figure labels runs the product's rule on its own inputs, before the page assembles them.
  "tools/marker-truth.ts -> figures/figure-labels.ts",
  "tools/marker-truth.ts -> figures/vector-figures.ts",
  // Measures the merged rules a grid is decided on, with the tables' own clustering and its default tolerance: the
  // entry no longer hands that function out, since it carries a rule (global review of 11/12/2026).
  "tools/pdf-geometry-probe.ts -> tables/detect/position-clusters.ts",
  // Builds the grid of the merged rules with the tables' own vector grid: the entry no longer hands it out, no
  // production outside the tables calls it (counter-review of 11/12/2026, every handed-out value has a reader).
  "tools/pdf-geometry-probe.ts -> tables/detect/vector-grid.ts",
  // The specimen store (owner, 17/12/2026) reads every case family where it lives: its specimens, and the object of its
  // condition, on which it listens while the reader runs. The families are read by their module's rules only; no
  // entry hands them out, and none should for a development tool.
  "tools/specimens/families.ts -> columns/families/diagonal-watermark.ts",
  "tools/specimens/families.ts -> columns/families/index.ts",
  "tools/specimens/families.ts -> figures/families/index.ts",
  "tools/specimens/families.ts -> grid-page/families/index.ts",
  "tools/specimens/families.ts -> headings/families/index.ts",
  "tools/specimens/families.ts -> images/families/index.ts",
  "tools/specimens/families.ts -> page-plan/families/framed-block.ts",
  "tools/specimens/families.ts -> page-plan/families/index.ts",
  "tools/specimens/families.ts -> page-plan/families/pictogram-note.ts",
  "tools/specimens/families.ts -> page-plan/families/short-line-cell.ts",
  "tools/specimens/families.ts -> paragraphs/alignment-families/index.ts",
  "tools/specimens/families.ts -> paragraphs/break-families/index.ts",
  "tools/specimens/families.ts -> rows/families/side-by-side-blocks.ts",
  "tools/specimens/families.ts -> superscript/families/index.ts",
  "tools/specimens/families.ts -> tables/families/cell-shading-stroke.ts",
  "tools/specimens/families.ts -> tables/families/flush-cell-bullets.ts",
  "tools/specimens/families.ts -> tables/families/foot-row-past-frame.ts",
  "tools/specimens/families.ts -> tables/families/highlighted-lines.ts",
  "tools/specimens/families.ts -> tables/families/index.ts",
  "tools/specimens/families.ts -> tables/families/rows-lower-than-text.ts",
  "tools/specimens/families.ts -> tables/families/rules-cut-at-cells.ts",
  "tools/specimens/families.ts -> tables/families/stat-cards.ts",
  "tools/specimens/families.ts -> tables/families/thin-empty-rows.ts",
];

/** Every file under a folder, relative to it, with `/` between folders. */
export function everyFile(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
}

/** The loads of a computed path in the given sources, but for `allowed`. */
export function looseLoadViolations(
  files: readonly string[],
  read?: SourceReader,
  allowed: readonly string[] = LOOSE_LOADS_ALLOWED,
): string[] {
  const parse = parsedReader(files, read);
  return files
    .filter((path) => !allowed.includes(relative(SOURCE_ROOT, path).replaceAll("\\", "/")))
    .flatMap((path) =>
      parse(path).looseLoads.map((load) => `${fromRepository(path)}, ${load}: a load is a plain string`),
    );
}

/** The project files of the solution (`../tsconfig.projects.json`), relative to `src/`: held by `projects.test.ts`. */
const solutionProjects = (): string[] =>
  (
    JSON.parse(readFileSync(join(SOURCE_ROOT, "..", "tsconfig.projects.json"), "utf8")) as {
      references: { path: string }[];
    }
  ).references.map((reference) => reference.path.slice("src/".length));

/** The files that are neither a TypeScript source, a listed data file nor a project of the solution. */
export function foreignFiles(
  files: readonly string[],
  data: readonly string[] = [...DATA_FILES, ...solutionProjects()],
): string[] {
  return files.filter((file) => (!file.endsWith(".ts") || file.endsWith(".d.ts")) && !data.includes(file));
}

/** The imports of a test file or test support by a production file. */
export function testImportViolations(files: readonly string[], read?: SourceReader): string[] {
  const parse = parsedReader(files, read);
  return files
    .filter((path) => !isTest(path))
    .flatMap((path) =>
      parse(path)
        .imports.filter((found) => found.target !== undefined && isTest(found.target))
        .map((found) => `${fromRepository(path)}: a production file imports the test file ${found.target!}`),
    );
}

/** The imports of a development tool that reach a module past its entry, but for `exceptions`. */
export function toolViolations(
  boundaries: readonly ModuleBoundary[],
  files: readonly string[],
  read?: SourceReader,
  exceptions: readonly string[] = TOOL_EXCEPTIONS,
): string[] {
  const parse = parsedReader(files, read);
  return files.flatMap((path) =>
    parse(path)
      .imports.map((found) => found.target)
      .filter((target): target is string => target !== undefined)
      .filter((target) =>
        boundaries.some(({ folder }) => target.startsWith(`${folder}/`) && target !== `${folder}/index.ts`),
      )
      .map((target) => `${fromRepository(path)} -> ${target}`)
      .filter((edge) => !exceptions.includes(edge))
      .map((edge) => `${edge}: a tool reaches a module through its entry`),
  );
}

/** Each rule renamed to another kind of name, and each default export: a rule leaves only under its own name. */
export function renameViolations(files: readonly string[], read?: SourceReader): string[] {
  const parse = parsedReader(files, read);
  return files.flatMap((path) => {
    const { renames, defaultExport } = parse(path);
    const lines = renames.map((rename) => `${fromRepository(path)}: renames the rule ${rename}`);
    return defaultExport ? [...lines, `${fromRepository(path)}: a default export`] : lines;
  });
}

/** The constants holding a decision under a name that is not a rule's: the guards know a rule by its SCREAMING_CASE
 *  name, so a `dropCapRatio = 2` would cross modules unseen (seal review of 11/12/2026). */
export function unnamedRuleViolations(files: readonly string[], read?: SourceReader): string[] {
  const parse = parsedReader(files, read);
  return files.flatMap((path) =>
    parse(path).unnamedRules.map(
      (name) => `${fromRepository(path)}: ${name} holds a decision under a name that is not a rule's`,
    ),
  );
}

const EXTENSION = /\.(?:[cm]?[jt]sx?|json)$/;

/** Each folder's entries, read once: the check below runs for every import of the tree. */
const entriesOf = new Map<string, ReadonlySet<string>>();
const listed = (folder: string): ReadonlySet<string> => {
  let entries = entriesOf.get(folder);
  if (entries === undefined) {
    entries = new Set(readdirSync(folder));
    entriesOf.set(folder, entries);
  }
  return entries;
};

/** Whether `path` exists with each of its segments under the repository written in its exact case (Windows ignores the
 *  case, tsc does not). */
function existsWithExactCase(path: string): boolean {
  if (!existsSync(path)) return false;
  for (let child = path, parent = dirname(path); child !== REPOSITORY_ROOT && parent !== child;) {
    if (!listed(parent).has(relative(parent, child))) return false;
    child = parent;
    parent = dirname(parent);
  }
  return true;
}

/** Each relative specifier written with an extension, or reaching no file in its exact case. */
export function specifierViolations(files: readonly string[], read?: SourceReader): string[] {
  const parse = parsedReader(files, read);
  return files.flatMap((path) =>
    parse(path)
      .imports.filter((found) => found.specifier.startsWith("."))
      .flatMap((found) => {
        if (EXTENSION.test(found.specifier))
          return [`${fromRepository(path)}: ${found.specifier} carries an extension`];
        const base = resolve(dirname(path), found.specifier);
        const reached = [`${base}.ts`, join(base, "index.ts")].some((candidate) => existsWithExactCase(candidate));
        return reached ? [] : [`${fromRepository(path)}: ${found.specifier} reaches no file with this exact case`];
      }),
  );
}
