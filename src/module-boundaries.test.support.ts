/** The boundary of a module of the reader, held by its imports, one function for every module (owner's decision of
 *  10/12/2026: each family of rules is its own module, fully sealed at all times). Read with the TypeScript
 *  parser, as `./file-size.test.ts` reads the sources:
 *   (a) a production file of the module imports only files of the module, the allowed packages, or a shared low-level
 *       function or type of the module's closed list; and it imports no RULE (a SCREAMING_CASE name) from outside;
 *   (b) a production file outside the module reaches it only through its entry, `<module>/index.ts`, and takes no RULE
 *       from it: a module's thresholds are its own, never handed out;
 *   (c) a test outside the module does the same, but for the module's named exceptions; a `vi.mock`, `vi.doMock` or
 *       `vi.importActual` of a path is an import of it (audit of 11/12/2026).
 *  The modules and their doors are listed here, `MODULE_BOUNDARIES`; `./module-boundaries.test.ts` holds them, and its
 *  ratchet (`MODULE_DOORS`, each door named by `doorsOf`) lets the doors only go down. */
import {
  byCodePoint,
  type ExportKind,
  fromSource,
  isTest,
  parsedReader,
  RULE_NAME,
  SOURCE_ROOT,
  sourceFiles,
  type SourceReader,
} from "./source-parse.test.support";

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

/** The files a module may hand a rule to (`ModuleBoundary.publishedRules`): the package's two first-party entries, the
 *  reader's (`./first-party/reader`) and the reader-free one (`./first-party`, which holds no logic and re-exports the
 *  published link schemes since the links own them, 11/12/2026). */
const FIRST_PARTY_ENTRIES: ReadonlySet<string> = new Set(["lib/pdf-first-party-reader.ts", "lib/pdf-first-party.ts"]);

/** What breaks a module's boundary in the given files: one line per offending import. `read`: a file's text, for the
 *  guard's own tests; by default the file on disk. */
export function boundaryViolations(boundary: ModuleBoundary, files: readonly string[], read?: SourceReader): string[] {
  const prefix = `${boundary.folder}/`;
  const entry = `${prefix}index.ts`;
  const inModule = (fileFromSource: string): boolean => fileFromSource.startsWith(prefix);
  const violations: string[] = [];
  const parse = parsedReader(files, read);
  for (const path of files) {
    const file = fromSource(path);
    const test = isTest(path);
    for (const { specifier, target, names, typeOnly } of parse(path).imports) {
      if (inModule(file)) {
        if (test) continue;
        if (target === undefined) {
          if (!boundary.packages.includes(specifier))
            violations.push(`${file}: package « ${specifier} » is not allowed`);
          for (const name of names.filter(
            (imported) => RULE_NAME.test(imported) && !(boundary.sharedConstants ?? []).includes(imported),
          ))
            violations.push(
              `${file}: imports the rule ${name} from the package ${specifier}; name it in the module's sharedConstants`,
            );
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
              !(FIRST_PARTY_ENTRIES.has(file) && (boundary.publishedRules ?? []).includes(imported)),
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

/** What a module's entry hands out, each name with its kind, re-exports followed through the files they name. A
 *  namespace re-export (`export * as`) is its own kind: it hands out a whole file at once. */
export function handedOut(
  boundary: ModuleBoundary,
  files: readonly string[],
  read?: SourceReader,
): Map<string, ExportKind | "namespace"> {
  const parse = parsedReader(files, read);
  const pathOf = new Map(files.map((path) => [fromSource(path), path]));
  const resolving = new Set<string>();
  const exportsOf = (file: string): Map<string, ExportKind | "namespace"> => {
    const path = pathOf.get(file);
    const out = new Map<string, ExportKind | "namespace">();
    if (path === undefined || resolving.has(file)) return out;
    resolving.add(file);
    const parsed = parse(path);
    for (const [name, kind] of parsed.ownExports) out.set(name, kind);
    for (const { exported, original, target, typeOnly } of parsed.reexports) {
      const from = target === undefined ? new Map<string, ExportKind | "namespace">() : exportsOf(target);
      if (original === "* as") out.set(exported, typeOnly ? "type" : "namespace");
      else if (original === "*") for (const [name, kind] of from) out.set(name, typeOnly ? "type" : kind);
      else out.set(exported, typeOnly ? "type" : (from.get(original) ?? "value"));
    }
    resolving.delete(file);
    return out;
  };
  return exportsOf(`${boundary.folder}/index.ts`);
}

/** The names an entry hands out that are neither a function, nor a type, nor one of its declared doors
 *  (`givenConstants`, `publishedRules`): the entry hands out what APPLIES the module's rules, never a value that holds
 *  one (counter-review of 11/12/2026: every guard that chased the forms a rule could take, an alias, an object, a
 *  class static, an enum, a namespace, was bypassed by the next form). */
export function handedOutValueViolations(
  boundary: ModuleBoundary,
  files: readonly string[],
  read?: SourceReader,
): string[] {
  const doors = new Set([...(boundary.givenConstants ?? []), ...(boundary.publishedRules ?? [])]);
  return [...handedOut(boundary, files, read)]
    .filter(([name, kind]) => kind !== "function" && kind !== "type" && !doors.has(name))
    .map(([name, kind]) =>
      kind === "namespace"
        ? `${boundary.folder}/index.ts: hands out ${name}, a whole file at once (export * as)`
        : `${boundary.folder}/index.ts: hands out the value ${name}; an entry hands out functions, types and its declared doors`,
    )
    .sort(byCodePoint);
}

/** The values a module's entry hands out that carry a rule under another name (global review of 11/12/2026: an alias, a
 *  spread into an object, a class static, a parameter default). The entry's re-exports are followed through the module;
 *  a carrier the entry does not hand out stays the module's own use. Written limit: a function that RETURNS a rule
 *  from its body is not seen (a body that applies a rule is how a rule is used). */
export function ruleCarrierViolations(
  boundary: ModuleBoundary,
  files: readonly string[],
  read?: SourceReader,
): string[] {
  const prefix = `${boundary.folder}/`;
  const parse = parsedReader(files, read);
  const pathOf = new Map(files.map((path) => [fromSource(path), path]));
  const violations = new Set<string>();
  const seen = new Set<string>();
  const handOut = (file: string, names: readonly string[], isEntry: boolean): void => {
    const path = pathOf.get(file);
    if (path === undefined || seen.has(`${file}:${names.join(",")}`)) return;
    seen.add(`${file}:${names.join(",")}`);
    const parsed = parse(path);
    for (const carrier of parsed.ruleCarriers)
      if (isEntry || names.includes("*") || names.includes(carrier))
        violations.add(`${file}: ${carrier} carries a rule and leaves the module by its entry`);
    for (const found of parsed.imports)
      if (!found.typeOnly && found.target !== undefined && found.target.startsWith(prefix))
        handOut(
          found.target,
          isEntry || names.includes("*") ? found.names : found.names.filter((name) => names.includes(name)),
          false,
        );
  };
  handOut(`${prefix}index.ts`, ["*"], true);
  return [...violations].sort(byCodePoint);
}

/** The doors of a module no file uses any more: a constant no module file reads in, a constant no file outside takes
 *  from the entry, a closed-list file no module file imports, a published rule the first-party entry does not take, a
 *  test exception that reads nothing past the entry. A door is used, or it closes. */
export function unusedDoors(boundary: ModuleBoundary, files: readonly string[], read?: SourceReader): string[] {
  const prefix = `${boundary.folder}/`;
  const entry = `${prefix}index.ts`;
  const parse = parsedReader(files, read);
  const production = files.filter((path) => !isTest(path));
  const inside = production
    .filter((path) => fromSource(path).startsWith(prefix))
    .flatMap((path) => parse(path).imports);
  const outside = production
    .filter((path) => !fromSource(path).startsWith(prefix))
    .flatMap((path) => parse(path).imports);
  const readIn = new Set(inside.flatMap((found) => found.names));
  const reached = new Set(inside.map((found) => found.target));
  const takenOut = new Set(outside.filter((found) => found.target === entry).flatMap((found) => found.names));
  const published = new Set(
    files
      .filter((path) => FIRST_PARTY_ENTRIES.has(fromSource(path)))
      .flatMap((path) => parse(path).imports)
      .filter((found) => found.target === entry)
      .flatMap((found) => found.names),
  );
  const pastEntry = (test: string): boolean =>
    files
      .filter((path) => fromSource(path) === test)
      .some((path) =>
        parse(path).imports.some(
          (found) => found.target !== undefined && found.target.startsWith(prefix) && found.target !== entry,
        ),
      );
  return [
    ...(boundary.sharedConstants ?? [])
      .filter((name) => !readIn.has(name))
      .map((name) => `${boundary.folder}: the door constant-in:${name} is used by no file of the module`),
    ...(boundary.givenConstants ?? [])
      .filter((name) => !takenOut.has(name))
      .map((name) => `${boundary.folder}: the door constant-out:${name} is taken by no file outside the module`),
    ...boundary.sharedLowLevel
      .filter((file) => !reached.has(file))
      .map((file) => `${boundary.folder}: the door file:${file} is used by no file of the module`),
    ...(boundary.publishedRules ?? [])
      .filter((name) => !published.has(name))
      .map((name) => `${boundary.folder}: the door published:${name} is taken by no first-party entry`),
    ...boundary.testExceptions
      .filter((file) => !pastEntry(file))
      .map((file) => `${boundary.folder}: the door test:${file} reads no file of the module past its entry`),
  ].sort(byCodePoint);
}

/** Every door of a module, each named by its kind, sorted: the ratchet compares this list whole, so swapping one door
 *  for another fails as surely as adding one. */
export function doorsOf(boundary: ModuleBoundary): string[] {
  const kinds: [string, readonly string[] | undefined][] = [
    ["file", boundary.sharedLowLevel],
    ["type-only", boundary.typeOnlyDoors],
    ["test", boundary.testExceptions],
    ["constant-in", boundary.sharedConstants],
    ["constant-out", boundary.givenConstants],
    ["published", boundary.publishedRules],
  ];
  return kinds.flatMap(([kind, doors]) => (doors ?? []).map((door) => `${kind}:${door}`)).sort(byCodePoint);
}

/** The shared low-level files a module file may import, relative to `src/`. A new entry is a decision, not a fix. */
const TABLES_SHARED_LOW_LEVEL: readonly string[] = [
  "extractor/glyph-positions.ts",
  "extractor/glyph-runs.ts",
  "links/index.ts",
  "model/index.ts",
  "extractor/pdf-source.ts",
  "extractor/text-writing-direction.ts",
  // 11/12/2026, the detector moved in (`detect/pdf-table-detector.ts`): its page walk reads the decoded operators and
  // the graphics state (`pdf-ops.ts`), the form XObject window (`pdf-form-window.ts`), the inline-image encode budget
  // (`pdf-image-window.ts`; the crop is the tables' own since 11/12/2026, `detect/picture-crop.ts`), the visible marks it collects for the page columns (`pdf-visible-marks.ts`), and
  // the work counter's type (`extraction-cost.ts`). Decoding, not table rules: each stays where the reader decodes.
  "extractor/extraction-cost.ts",
  "extractor/pdf-form-window.ts",
  "extractor/pdf-ops.ts",
  "extractor/pdf-visible-marks.ts",
  "layout/index.ts",
  "cut-words/index.ts",
  "util/index.ts",
  "images/index.ts",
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
    // From the base package (seal review of 11/12/2026): the rectangle rules the IR declares for every reader
    // (`doc-ir/internal#RECT_RULES`), and the identity matrix, a mathematical constant.
    sharedConstants: [
      "NOT_PAINTED_MODES",
      "MAX_VISIBLE_MARKS",
      "MAX_PAGE_SHAPE_POINTS",
      "RECT_RULES",
      "IDENTITY_MATRIX",
    ],
    // The work counter is read for its type only.
    typeOnlyDoors: ["extractor/extraction-cost.ts"],
  },
  {
    // 10/12/2026: the moves between lines are a mechanism with no threshold, shared with the lone list marker.
    folder: "superscript",
    sharedLowLevel: ["layout/index.ts"],
    packages: [],
    testExceptions: [],
  },
  {
    // 11/12/2026: the rule-free helpers, read by the decoder and every family.
    folder: "util",
    sharedLowLevel: [],
    packages: [],
    testExceptions: [],
  },
  {
    // 11/12/2026: the shared layout of the page; the glyph window reads the decoder's glyph shape.
    folder: "layout",
    sharedLowLevel: ["extractor/glyph-positions.ts", "util/index.ts"],
    typeOnlyDoors: ["extractor/glyph-positions.ts"],
    packages: ["doc-ir", "doc-ir/internal"],
    testExceptions: [],
    // doc-ir's position key, handed through `geometry.ts`: a function of a package, which the guard cannot see as one.
    givenConstants: ["positionKey"],
  },
  {
    // 11/12/2026: the shapes the PDF path passes around, types of the decoder and of the layout among them.
    folder: "model",
    sharedLowLevel: ["layout/index.ts", "extractor/extraction-cost.ts", "extractor/pdf-source.ts"],
    typeOnlyDoors: ["layout/index.ts", "extractor/extraction-cost.ts", "extractor/pdf-source.ts"],
    packages: ["doc-ir", "doc-ir/internal"],
    testExceptions: [],
  },
  {
    // 11/12/2026: the one sentence end, read by the paragraphs and by the join of cut paragraphs (light entry).
    folder: "sentences",
    sharedLowLevel: [],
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
      "util/index.ts",
      "layout/index.ts",
      "model/index.ts",
      "extractor/pdf-visible-marks.ts",
    ],
    packages: ["doc-ir/internal"],
    testExceptions: [],
    // Given out: the paper share, read by the page assembly (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`) to hand it to the
    // table detector's page walk, which collects the visible marks for the columns (seal review of 11/12/2026).
    // And the prose-column verdict, an object of the columns' functions (no value in it), handed to the table detector
    // through the same assembly (counter-review of 11/12/2026: an entry hands out functions, types and declared doors).
    givenConstants: ["PAPER_SHARE", "proseColumnRules"],
    typeOnlyDoors: ["extractor/pdf-visible-marks.ts", "model/index.ts"],
  },
  {
    // 10/12/2026. The lists and the headings are reached through their entries. The side blocks moved in on 11/12/2026
    // (`paragraphs/pdf-side-blocks.ts`, read by the paragraphs alone): one door fewer. The body text area moved in the
    // same day (`paragraphs/body-text-area.ts`, from `extractor/pdf-document-scale.ts`): it leaves the grid bands out.
    folder: "paragraphs",
    sharedLowLevel: [
      // 11/12/2026 (global review): the bounded window the first-word reader takes its line from, a search with no rule.
      "sentences/index.ts",
      "extractor/glyph-positions.ts",
      "lines/index.ts",
      "model/index.ts",
      "cut-words/index.ts",
      "layout/index.ts",
      "headings/index.ts",
      "util/index.ts",
      "lists/index.ts",
    ],
    packages: ["doc-ir"],
    testExceptions: [],
    // The soft hyphen a join writes in place of a cut word's hyphen, read again by `cut-words/cut-word.ts#resolveCutHyphens`.
    sharedConstants: ["CUT_MARK"],
  },
  {
    // 10/12/2026.
    folder: "lists",
    sharedLowLevel: ["model/index.ts", "extractor/pdf-visible-marks.ts", "layout/index.ts", "util/index.ts"],
    packages: [],
    testExceptions: [],
  },
  {
    // 10/12/2026. The document's heading classes moved in on 11/12/2026 (`headings/document-headings.ts`, from
    // `extractor/pdf-document-scale.ts`): they leave the grid bands out of the size distribution.
    folder: "headings",
    sharedLowLevel: ["model/index.ts", "extractor/pdf-source.ts", "layout/index.ts", "util/index.ts"],
    packages: [],
    testExceptions: [],
    publishedRules: ["DEFAULT_HEADING_SIZE_RATIO"],
  },
  {
    // 10/12/2026.
    folder: "furniture",
    // The crop marks moved in on 11/12/2026 (`furniture/pdf-trim-marks.ts`): they read the marks and the runs, for their
    // types only.
    sharedLowLevel: ["extractor/pdf-source.ts", "extractor/pdf-visible-marks.ts", "layout/index.ts"],
    typeOnlyDoors: ["extractor/pdf-source.ts", "extractor/pdf-visible-marks.ts"],
    packages: [],
    testExceptions: [],
  },
  {
    // 10/12/2026. The columns hand the zone tree's `cutAt`; the columns read this module for its types only, so no
    // cycle runs between the two entries. The pieces of one word moved in on 11/12/2026 (`reading/pdf-word-pieces.ts`,
    // read by the bands alone): one door fewer.
    folder: "reading",
    sharedLowLevel: [
      "model/index.ts",
      "columns/index.ts",
      "lines/index.ts",
      "extractor/pdf-source.ts",
      "util/index.ts",
    ],
    packages: [],
    testExceptions: [],
  },
  {
    // 11/12/2026: the page's lines read the glyph runs (types), the writing direction, the baseline mechanism and the
    // reseatings of the superscripts and the lists, with the page flow's rules.
    folder: "lines",
    sharedLowLevel: [
      "model/index.ts",
      "extractor/pdf-source.ts",
      "extractor/text-writing-direction.ts",
      "layout/index.ts",
      "util/index.ts",
      "lists/index.ts",
      "superscript/index.ts",
    ],
    typeOnlyDoors: ["model/index.ts", "extractor/pdf-source.ts"],
    packages: ["doc-ir"],
    testExceptions: [],
    // The page flow's run rules, read by the page assembly (`extractor/pdf-read.ts`) to hand them to the decoder, which imports no module (seal of
    // the decoder stage, 11/12/2026): the rules are this module's, the decoder only applies them.
    givenConstants: ["PAGE_RUN_RULES"],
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
      "util/index.ts",
      "model/index.ts",
      "tables/index.ts",
    ],
    typeOnlyDoors: ["extractor/pdf-source.ts", "extractor/pdf-visible-marks.ts", "model/index.ts"],
    packages: ["doc-ir", "doc-ir/internal"],
    testExceptions: [],
  },
  {
    // 11/12/2026: the plan and the page read with its images assemble what the other modules decide, so they hold the
    // most doors; each only goes down. The captions, the lines beside a picture and the framed blocks moved in the same
    // day (their one caller is `page-plan/pdf-image-anchors.ts`): three doors fewer.
    folder: "page-plan",
    sharedLowLevel: [
      "columns/index.ts",
      "lines/index.ts",
      "model/index.ts",
      "extractor/pdf-source.ts",
      "images/index.ts",
      "util/index.ts",
      "paragraphs/index.ts",
      "reading/index.ts",
      "rows/index.ts",
    ],
    packages: ["doc-ir", "doc-ir/internal"],
    testExceptions: [],
    // Given out: two options' defaults, the band layout and the framed blocks (`page-plan/pdf-framed-blocks.ts`).
    givenConstants: ["DEFAULT_BAND_LAYOUT", "DEFAULT_FRAMED_BLOCKS"],
  },
  {
    // 11/12/2026: the links read the glyphs of the page and the run types; the published schemes are shared with the
    // IR. The centre window became the links' own the same day (`links/pdf-links.ts#CENTRE_WINDOW`): one door fewer.
    folder: "links",
    sharedLowLevel: ["extractor/glyph-positions.ts", "layout/index.ts", "model/index.ts", "extractor/pdf-source.ts"],
    typeOnlyDoors: ["extractor/glyph-positions.ts", "model/index.ts", "extractor/pdf-source.ts"],
    packages: [],
    testExceptions: [],
    publishedRules: ["PUBLISHED_LINK_SCHEME_PATTERN"],
  },
  {
    // 11/12/2026: the letter-spaced runs, moved from `extractor/` (`pdf-letter-spacing.ts`). They pick the glyphs of a
    // run with the selection the links use too (`layout/glyph-window.ts`, naming their own window), and read the
    // glyphs and runs for their types only.
    folder: "letter-spacing",
    sharedLowLevel: ["extractor/glyph-positions.ts", "layout/index.ts", "extractor/pdf-source.ts"],
    typeOnlyDoors: ["extractor/glyph-positions.ts", "extractor/pdf-source.ts"],
    packages: ["doc-ir/internal"],
    testExceptions: [],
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
    sharedLowLevel: ["extractor/pdf-source.ts", "extractor/pdf-visible-marks.ts", "layout/index.ts", "util/index.ts"],
    typeOnlyDoors: ["extractor/pdf-source.ts", "extractor/pdf-visible-marks.ts", "layout/index.ts"],
    packages: [],
    testExceptions: [],
  },
  {
    // 11/12/2026: the page read on its 5 mm grid, moved from `extractor/` (`pdf-grid-page.ts`, `pdf-grid-rows.ts`). It
    // groups the lines, reads a list marker, and reads the items for their type only.
    folder: "grid-page",
    sharedLowLevel: ["model/index.ts", "util/index.ts", "lines/index.ts", "lists/index.ts"],
    typeOnlyDoors: ["model/index.ts"],
    packages: ["doc-ir"],
    testExceptions: [],
  },
  {
    // 10/12/2026.
    folder: "images",
    sharedLowLevel: [
      "columns/index.ts",
      "model/index.ts",
      "extractor/pdf-source.ts",
      "layout/index.ts",
      "util/index.ts",
      "extractor/pdf-images.ts",
      "extractor/pdf-objects/bounds.ts",
    ],
    packages: ["doc-ir"],
    testExceptions: [],
    // Given out: the scan page and the inline-or-block verdicts, read by the page assembly
    // (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`) to hand them to the table detector's page walk (seal review of
    // 11/12/2026).
    // The inline-image encode window moved in on 11/12/2026 (`pdf-image-window.ts`): it reads the decoder's document byte
    // cap to bound what it encodes. A cost bound of the decoder, not an image rule.
    sharedConstants: ["MAX_DOCUMENT_BYTES"],
    givenConstants: ["FULL_PAGE_IMAGE_COVERAGE", "INLINE_IMAGE_MAX_HEIGHT_RATIO"],
  },
];
