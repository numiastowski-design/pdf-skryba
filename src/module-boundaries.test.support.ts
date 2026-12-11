/** The boundary of a module of the reader, held by its imports, one function for every module (owner's decision of
 *  10/12/2026: each family of rules is its own module, fully sealed at all times). Read with the TypeScript
 *  parser, as `./file-size.test.ts` reads the sources:
 *   (a) a production file of the module imports only files of the module, the allowed packages, or a shared low-level
 *       function or type of the module's closed list; and it imports no RULE (a SCREAMING_CASE name) from outside;
 *   (b) a production file outside the module reaches it only through its entry, `<module>/index.ts`, and takes no RULE
 *       from it: a module's thresholds are its own, never handed out;
 *   (c) a test outside the module does the same, but for the module's named exceptions.
 *  The modules and their doors are listed here, `MODULE_BOUNDARIES`; `./module-boundaries.test.ts` holds them, and its
 *  ratchet (`MODULE_DOORS`) lets the doors only go down. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import ts from "typescript";

/** One module: its folder under `src/`, and what it may reach outside itself. */
export interface ModuleBoundary {
  /** The folder, relative to `src/`, without slash: « tables ». */
  readonly folder: string;
  /** The shared low-level files a module file may import, relative to `src/`. A new entry is a decision, not a fix. */
  readonly sharedLowLevel: readonly string[];
  /** The packages a module file may import. */
  readonly packages: readonly string[];
  /** Tests outside the module that read a module file directly, each for a stated reason. */
  readonly testExceptions: readonly string[];
  /** SCREAMING_CASE names the module may take from its closed list because they are a shared PROTOCOL, not a
   *  threshold (a marker character both sides must write the same). Each one is a door. */
  readonly sharedConstants?: readonly string[];
  /** SCREAMING_CASE names OTHER files may take from the module's entry, for the same reason (a protocol, an option's
   *  default). Apart from `sharedConstants`, which open inward only (review of 11/12/2026). Each one is a door. */
  readonly givenConstants?: readonly string[];
  /** Rules the module hands to the package's FIRST-PARTY entry (`lib/pdf-first-party-reader.ts`) and to no other file,
   *  because a tool of the application must read the reader's own value. Each one is a door. */
  readonly publishedRules?: readonly string[];
  /** Files of the closed list the module may read for TYPES only (`import type`): a run-time import of one would close
   *  a cycle between two module entries. */
  readonly typeOnlyDoors?: readonly string[];
}

/** The one file a module may hand a rule to (`ModuleBoundary.publishedRules`). */
const FIRST_PARTY_ENTRY = "lib/pdf-first-party-reader.ts";

/** A rule: a named constant, written in SCREAMING_CASE. */
const RULE_NAME = /^[A-Z][A-Z0-9_]*$/;

export const SOURCE_ROOT = import.meta.dirname;

interface Import {
  /** The specifier as written. */
  specifier: string;
  /** The file it reaches, relative to `src/`, for a relative specifier; undefined for a package. */
  target: string | undefined;
  /** The names it brings in. */
  names: string[];
  /** Whether the whole declaration is `import type` / `export type`: erased, it loads nothing at run time. */
  typeOnly: boolean;
}

const isTest = (name: string): boolean => /\.(test|test\.support)\.ts$/.test(name);

export function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}

export const fromSource = (path: string): string => relative(SOURCE_ROOT, path).replaceAll("\\", "/");

/** The file a relative specifier reaches: the specifier plus « .ts », or its folder's index, or the specifier itself. */
function targetOf(file: string, specifier: string): string {
  const base = resolve(dirname(file), specifier);
  const found = [`${base}.ts`, join(base, "index.ts"), base].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  );
  return fromSource(found ?? base);
}

/** The imports and re-exports of a source. */
function importsOf(path: string, source: string): Import[] {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const found: Import[] = [];
  const add = (literal: ts.Expression | undefined, names: string[], typeOnly = false): void => {
    if (literal === undefined || !ts.isStringLiteral(literal)) return;
    const specifier = literal.text;
    found.push({
      specifier,
      target: specifier.startsWith(".") ? targetOf(path, specifier) : undefined,
      names,
      typeOnly,
    });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const names: string[] = [];
      if (clause?.name !== undefined) names.push(clause.name.text);
      const bindings = clause?.namedBindings;
      if (bindings !== undefined && ts.isNamedImports(bindings))
        for (const element of bindings.elements) names.push((element.propertyName ?? element.name).text);
      if (bindings !== undefined && ts.isNamespaceImport(bindings)) names.push("*");
      const allTypes =
        clause !== undefined &&
        (clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
          (clause.name === undefined &&
            bindings !== undefined &&
            ts.isNamedImports(bindings) &&
            bindings.elements.length > 0 &&
            bindings.elements.every((element) => element.isTypeOnly)));
      add(node.moduleSpecifier, names, allTypes);
    } else if (ts.isExportDeclaration(node)) {
      const names =
        node.exportClause !== undefined && ts.isNamedExports(node.exportClause)
          ? node.exportClause.elements.map((element) => (element.propertyName ?? element.name).text)
          : ["*"];
      add(node.moduleSpecifier, names, node.isTypeOnly);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      add(node.arguments[0], ["*"]);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Each file's imports, parsed once for all the modules (review of 11/12/2026: nine parses of ~490 files, about 25 s,
 *  run beside the suite's timing tests). */
const parsed = new Map<string, Import[]>();
const importsOnDisk = (path: string): Import[] => {
  const known = parsed.get(path);
  if (known !== undefined) return known;
  const found = importsOf(path, readFileSync(path, "utf8").replaceAll("\r\n", "\n"));
  parsed.set(path, found);
  return found;
};

/** What breaks a module's boundary in the given files: one line per offending import. `read`: a file's text, for the
 *  guard's own tests; by default the file on disk. */
export function boundaryViolations(
  boundary: ModuleBoundary,
  files: readonly string[],
  read?: (path: string) => string,
): string[] {
  const prefix = `${boundary.folder}/`;
  const entry = `${prefix}index.ts`;
  const inModule = (fileFromSource: string): boolean => fileFromSource.startsWith(prefix);
  const violations: string[] = [];
  for (const path of files) {
    const file = fromSource(path);
    const test = isTest(path);
    const imports = read === undefined ? importsOnDisk(path) : importsOf(path, read(path));
    for (const { specifier, target, names, typeOnly } of imports) {
      if (inModule(file)) {
        if (test) continue;
        if (target === undefined) {
          if (!boundary.packages.includes(specifier))
            violations.push(`${file}: package « ${specifier} » is not allowed`);
          continue;
        }
        if (inModule(target)) continue;
        if (!boundary.sharedLowLevel.includes(target)) {
          violations.push(`${file}: imports ${target}, outside the module and the closed list`);
          continue;
        }
        if (!typeOnly && names.includes("*"))
          violations.push(`${file}: takes every name of ${target} at once; name what it takes`);
        if (!typeOnly && (boundary.typeOnlyDoors ?? []).includes(target))
          violations.push(`${file}: imports ${target} at run time; ${boundary.folder} reads it for types only`);
        for (const name of names.filter(
          (imported) => RULE_NAME.test(imported) && !(boundary.sharedConstants ?? []).includes(imported),
        ))
          violations.push(
            `${file}: imports the rule ${name} from ${target}; a rule of ${boundary.folder} lives in ${prefix}rules.ts`,
          );
        continue;
      }
      if (target === undefined || !inModule(target)) continue;
      if (target === entry) {
        if (!test && !typeOnly && names.includes("*"))
          violations.push(`${file}: takes every name of ${entry} at once; name what it takes`);
        if (!test)
          for (const name of names.filter(
            (imported) =>
              RULE_NAME.test(imported) &&
              !(boundary.givenConstants ?? []).includes(imported) &&
              !(file === FIRST_PARTY_ENTRY && (boundary.publishedRules ?? []).includes(imported)),
          ))
            violations.push(`${file}: takes the rule ${name} from ${entry}; a module's rules are its own`);
        continue;
      }
      if (test && boundary.testExceptions.includes(file)) continue;
      violations.push(`${file}: reaches ${target} past the entry ${entry}`);
    }
  }
  return violations;
}

/** The closed-list files and test exceptions of a module that no longer exist: a moved file cannot leave a stale door open. */
export function staleDoors(boundary: ModuleBoundary): string[] {
  const all = new Set(sourceFiles(SOURCE_ROOT).map(fromSource));
  return [...boundary.sharedLowLevel, ...boundary.testExceptions].filter((file) => !all.has(file));
}

/** The shared low-level files a module file may import, relative to `src/`. A new entry is a decision, not a fix. */
const TABLES_SHARED_LOW_LEVEL: readonly string[] = [
  "extractor/glyph-positions.ts",
  "extractor/glyph-runs.ts",
  "links/index.ts",
  "extractor/pdf-model.ts",
  "extractor/pdf-source.ts",
  "extractor/text-writing-direction.ts",
  // 11/12/2026, the detector moved in (`detect/pdf-table-detector.ts`): its page walk reads the decoded operators and
  // the graphics state (`pdf-ops.ts`), the form XObject window (`pdf-form-window.ts`), the inline-image crop and encode
  // budget (`pdf-image-window.ts`), the visible marks it collects for the page columns (`pdf-visible-marks.ts`), and
  // the work counter's type (`extraction-cost.ts`). Decoding, not table rules: each stays where the reader decodes.
  "extractor/extraction-cost.ts",
  "extractor/pdf-form-window.ts",
  "extractor/pdf-image-window.ts",
  "extractor/pdf-ops.ts",
  "extractor/pdf-visible-marks.ts",
  "layout/baseline-lines.ts",
  "cut-words/index.ts",
  "layout/dominant-size.ts",
  "layout/first-word-width.ts",
  "layout/hidden-repaints.ts",
  "layout/text-size.ts",
  "lib/extent.ts",
  "images/index.ts",
  "lib/sorted-window.ts",
  "lists/index.ts",
  "superscript/index.ts",
];
/** Tests outside the module that read a module file directly, each for a stated reason. */
const TABLES_TEST_EXCEPTIONS: readonly string[] = [
  // Times the cell regular expressions on hostile input, beside the page's own: it needs the cell functions themselves.
  "regex-linear-time.test.ts",
];

/** Every module of the reader. A folder of `src/` with an `index.ts` and a `rules.ts` is a module and must be here. */
export const MODULE_BOUNDARIES: readonly ModuleBoundary[] = [
  {
    // 10/12/2026, « tout doit être propre aux tables ».
    folder: "tables",
    sharedLowLevel: TABLES_SHARED_LOW_LEVEL,
    packages: ["doc-ir", "doc-ir/internal"],
    testExceptions: TABLES_TEST_EXCEPTIONS,
    // 11/12/2026, read by the detector's page walk: the text render modes that paint nothing (ISO 32000-1 §9.3.6,
    // a format fact the glyph reading holds), and the visible-mark collector's own two caps, which the walk must stop
    // at and weigh a document with exactly as the collector does (`MAX_DOCUMENT_VISIBLE_WEIGHT`).
    sharedConstants: ["NOT_PAINTED_MODES", "MAX_VISIBLE_MARKS", "MAX_PAGE_SHAPE_POINTS"],
    // The work counter is read for its type only.
    typeOnlyDoors: ["extractor/extraction-cost.ts"],
  },
  {
    // 10/12/2026: the moves between lines are a mechanism with no threshold, shared with the lone list marker.
    folder: "superscript",
    sharedLowLevel: ["layout/line-moves.ts"],
    packages: [],
    testExceptions: [],
  },
  {
    // 10/12/2026. The reading order is reached through its entry, for its types only (a run-time import would close a
    // cycle: the reading calls `cutAt`). The tables too, since 11/12/2026, for the detector's page signals
    // (`PdfPageSignals`, a type): the detector is handed the columns' prose verdict by its caller
    // (`extractor/pdf-open.ts`), so no run-time edge runs between the two entries either way.
    folder: "columns",
    sharedLowLevel: [
      "extractor/pdf-source.ts",
      "layout/mode.ts",
      "layout/text-size.ts",
      "lib/extent.ts",
      "reading/index.ts",
      "tables/index.ts",
    ],
    packages: ["doc-ir/internal"],
    testExceptions: [],
    typeOnlyDoors: ["reading/index.ts", "tables/index.ts"],
  },
  {
    // 10/12/2026. The lists and the headings are reached through their entries; the side blocks
    // (`extractor/pdf-side-blocks.ts`) stay a door.
    folder: "paragraphs",
    sharedLowLevel: [
      "extractor/glyph-positions.ts",
      "lines/index.ts",
      "extractor/pdf-model.ts",
      "extractor/pdf-side-blocks.ts",
      "cut-words/index.ts",
      "layout/first-word-width.ts",
      "headings/index.ts",
      "layout/mode.ts",
      "lists/index.ts",
      "lib/extent.ts",
    ],
    packages: ["doc-ir"],
    testExceptions: [],
    // The soft hyphen a join writes in place of a cut word's hyphen, read again by `cut-words/cut-word.ts#resolveCutHyphens`.
    sharedConstants: ["CUT_MARK"],
  },
  {
    // 10/12/2026.
    folder: "lists",
    sharedLowLevel: [
      "extractor/pdf-model.ts",
      "extractor/pdf-visible-marks.ts",
      "layout/line-moves.ts",
      "lib/extent.ts",
    ],
    packages: [],
    testExceptions: [],
  },
  {
    // 10/12/2026.
    folder: "headings",
    sharedLowLevel: ["extractor/pdf-model.ts", "extractor/pdf-source.ts", "layout/mode.ts"],
    packages: [],
    testExceptions: [],
    publishedRules: ["DEFAULT_HEADING_SIZE_RATIO"],
  },
  {
    // 10/12/2026.
    folder: "furniture",
    sharedLowLevel: ["layout/grid-band.ts"],
    packages: [],
    testExceptions: [],
  },
  {
    // 10/12/2026. The columns hand the zone tree's `cutAt`; the columns read this module for its types only, so no
    // cycle runs between the two entries.
    folder: "reading",
    sharedLowLevel: [
      "columns/index.ts",
      "lines/index.ts",
      "extractor/pdf-model.ts",
      "extractor/pdf-source.ts",
      "extractor/pdf-word-pieces.ts",
      "layout/mode.ts",
      "lib/extent.ts",
    ],
    packages: [],
    testExceptions: [],
  },
  {
    // 11/12/2026: the page's lines read the glyph runs (types), the writing direction, the baseline mechanism and the
    // reseatings of the superscripts and the lists, with the page flow's rules.
    folder: "lines",
    sharedLowLevel: [
      "extractor/pdf-model.ts",
      "extractor/pdf-source.ts",
      "extractor/text-writing-direction.ts",
      "layout/baseline-lines.ts",
      "layout/dominant-size.ts",
      "lib/extent.ts",
      "lists/index.ts",
      "superscript/index.ts",
    ],
    typeOnlyDoors: ["extractor/pdf-model.ts", "extractor/pdf-source.ts"],
    packages: ["doc-ir"],
    testExceptions: [],
    // The drop-cap rule's two values, read by the page plan: the rule lives in ONE place.
    givenConstants: ["MAX_DROP_CAP_CANDIDATES", "MIN_DROP_CAP_RATIO"],
  },
  {
    // 11/12/2026: the row zones read the columns' verdicts, the tables' coordinate reading, the reading's zone types and
    // the images' cell lines, each through its entry; the run and mark types from the decoder.
    folder: "rows",
    sharedLowLevel: [
      "columns/index.ts",
      "extractor/pdf-source.ts",
      "extractor/pdf-visible-marks.ts",
      "images/index.ts",
      "lib/extent.ts",
      "reading/index.ts",
      "tables/index.ts",
    ],
    typeOnlyDoors: ["extractor/pdf-source.ts", "extractor/pdf-visible-marks.ts"],
    packages: ["doc-ir", "doc-ir/internal"],
    testExceptions: [],
  },
  {
    // 11/12/2026: the plan and the page read with its images assemble what the other modules decide, so they hold the
    // most doors; each only goes down.
    folder: "page-plan",
    sharedLowLevel: [
      "columns/index.ts",
      "extractor/pdf-aside-figures.ts",
      "extractor/pdf-captions.ts",
      "extractor/pdf-framed-blocks.ts",
      "lines/index.ts",
      "extractor/pdf-model.ts",
      "extractor/pdf-source.ts",
      "images/index.ts",
      "lib/extent.ts",
      "paragraphs/index.ts",
      "reading/index.ts",
      "rows/index.ts",
    ],
    packages: ["doc-ir", "doc-ir/internal"],
    testExceptions: [],
    // Read in: an option's default, and the drop-cap rule's two values, kept in ONE place (`lines/pdf-lines.ts`).
    sharedConstants: ["DEFAULT_FRAMED_BLOCKS", "MAX_DROP_CAP_CANDIDATES", "MIN_DROP_CAP_RATIO"],
    // Given out: an option's default.
    givenConstants: ["DEFAULT_BAND_LAYOUT"],
  },
  {
    // 11/12/2026: the links read the glyphs of the page and the run types; the centre window and the published schemes
    // are shared with the page flow and the IR.
    folder: "links",
    sharedLowLevel: [
      "extractor/glyph-positions.ts",
      "extractor/glyph-window.ts",
      "extractor/pdf-model.ts",
      "extractor/pdf-source.ts",
      "lib/link-schemes.ts",
    ],
    typeOnlyDoors: ["extractor/glyph-positions.ts", "extractor/pdf-model.ts", "extractor/pdf-source.ts"],
    packages: [],
    testExceptions: [],
    sharedConstants: ["CENTRE_WINDOW", "PUBLISHED_LINK_SCHEME_PATTERN"],
  },
  {
    // 11/12/2026: the cut words read only their packages.
    folder: "cut-words",
    sharedLowLevel: [],
    packages: ["doc-ir", "doc-ir/internal", "doc-ir/language"],
    testExceptions: [],
    // The soft hyphen a join writes in place of a cut word's hyphen, written by the paragraphs, read again here.
    givenConstants: ["CUT_MARK"],
  },
  {
    // 11/12/2026: the figures read the page's tables for their lines, the runs and marks for types only.
    folder: "figures",
    sharedLowLevel: [
      "extractor/pdf-source.ts",
      "extractor/pdf-visible-marks.ts",
      "layout/geometry.ts",
      "lib/extent.ts",
      "lib/sorted-window.ts",
    ],
    typeOnlyDoors: ["extractor/pdf-source.ts", "extractor/pdf-visible-marks.ts", "layout/geometry.ts"],
    packages: [],
    testExceptions: [],
  },
  {
    // 10/12/2026.
    folder: "images",
    sharedLowLevel: [
      "columns/index.ts",
      "extractor/pdf-model.ts",
      "extractor/pdf-source.ts",
      "layout/baseline-lines.ts",
      "layout/grid-band.ts",
      "lib/extent.ts",
      "reading/index.ts",
    ],
    packages: ["doc-ir"],
    testExceptions: [],
  },
];
