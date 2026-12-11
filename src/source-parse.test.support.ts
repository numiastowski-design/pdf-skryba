/** What a source of the package imports and declares, read with the TypeScript parser: the one reading shared by the
 *  guards of `./module-boundaries.test.ts`, `./module-closure.test.ts` and `./source-hygiene.test.ts`. A guard's own
 *  tests hand in-memory files through a `SourceReader`; every other file is read from disk, parsed once. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import ts from "typescript";

export const SOURCE_ROOT = import.meta.dirname;

/** A rule: a named constant, written in SCREAMING_CASE. */
export const RULE_NAME = /^[A-Z][A-Z0-9_]*$/;

export interface Import {
  /** The specifier as written. */
  specifier: string;
  /** The file it reaches, relative to `src/`, for a relative specifier; undefined for a package. */
  target: string | undefined;
  /** The names it brings in. */
  names: string[];
  /** Whether the whole declaration is `import type` / `export type`: erased, it loads nothing at run time. */
  typeOnly: boolean;
}

/** The kind of a name a file exports: what an entry may hand out is decided on it. */
export type ExportKind = "function" | "type" | "value";

/** A name a file hands on from another file: `export { original as exported } from`, `export *` (both « * ») or
 *  `export * as exported` (original « * as »). */
export interface Reexport {
  readonly exported: string;
  readonly original: string;
  readonly target: string | undefined;
  readonly typeOnly: boolean;
}

export interface ParsedSource {
  readonly imports: readonly Import[];
  /** The loads no guard can follow: an `import(...)` of anything but a plain string, and every `require(...)`. */
  readonly looseLoads: readonly string[];
  /** The top-level SCREAMING_CASE constants holding a number or a regular expression: the file's own decisions. */
  readonly rules: readonly string[];
  /** Each rule renamed to another kind of name in an import or an export, « RULE to name ». */
  readonly renames: readonly string[];
  /** Whether the file has a default export. */
  readonly defaultExport: boolean;
  /** Every number written in the file but 0 and 1, outside types and indices, and « a regular expression » per regex:
   *  a decision in whatever form it is written (seal review of 11/12/2026: class fields, enums, values built by a call,
   *  a threshold inside a function). Written limit: a string (a character class) is not read. */
  readonly numbers: readonly string[];
  /** Top-level constants holding a decision under a name that is not SCREAMING_CASE. */
  readonly unnamedRules: readonly string[];
  /** Exported values under a name that is not a rule's which carry a rule (`ruleCarriers`). */
  readonly ruleCarriers: readonly string[];
  /** The names the file itself declares and exports, with their kind. */
  readonly ownExports: ReadonlyMap<string, ExportKind>;
  /** The names the file hands on from other files. */
  readonly reexports: readonly Reexport[];
}

/** A file's text, for a guard's own tests. */
export type SourceReader = (path: string) => string;

/** Sorts strings by code point, the same on every machine (a locale's order is not). */
export const byCodePoint = (left: string, right: string): number => Number(left > right) - Number(left < right);

export const isTest = (name: string): boolean => /\.(test|test\.support)\.ts$/.test(name);

export function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}

export const fromSource = (path: string): string => relative(SOURCE_ROOT, path).replaceAll("\\", "/");

/** The vitest calls whose first argument is a path the test loads or replaces: each is an import of that path. */
const MOCKING_CALLS = new Set(["importActual", "importMock", "mock", "doMock", "unmock", "doUnmock"]);

const isFile = (path: string, known: ReadonlySet<string>): boolean =>
  known.has(path) || (existsSync(path) && statSync(path).isFile());

/** The file a relative specifier reaches: the specifier plus « .ts », or its folder's index, or the specifier itself. */
function targetOf(file: string, specifier: string, known: ReadonlySet<string>): string {
  const base = resolve(dirname(file), specifier);
  const found = [`${base}.ts`, join(base, "index.ts"), base].find((candidate) => isFile(candidate, known));
  return fromSource(found ?? base);
}

/** The names an import declaration brings in, and whether it is erased (`import type`, or every name typed). */
function importedNames(node: ts.ImportDeclaration): { names: string[]; typeOnly: boolean } {
  const clause = node.importClause;
  const names: string[] = [];
  if (clause?.name !== undefined) names.push(clause.name.text);
  const bindings = clause?.namedBindings;
  if (bindings !== undefined && ts.isNamedImports(bindings))
    for (const element of bindings.elements) names.push((element.propertyName ?? element.name).text);
  if (bindings !== undefined && ts.isNamespaceImport(bindings)) names.push("*");
  const typeOnly =
    clause !== undefined &&
    (clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
      (clause.name === undefined &&
        bindings !== undefined &&
        ts.isNamedImports(bindings) &&
        bindings.elements.length > 0 &&
        bindings.elements.every((element) => element.isTypeOnly)));
  return { names, typeOnly };
}

/** `vi.mock("…")` and its kin: the vitest call's name, when the callee is one of `MOCKING_CALLS`. */
function mockingCall(node: ts.CallExpression): boolean {
  const callee = node.expression;
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === "vi" &&
    MOCKING_CALLS.has(callee.name.text)
  );
}

/** Whether a constant's value is a decision: a number, a regular expression, arithmetic over numbers and names, or such
 *  values bundled in an object (frozen or not), an array, a `Set` or a `Map` (review of 11/12/2026: the reseating rules travel as one
 *  object). Written limit: a string is never one (a label and a character class look alike to the parser). */
function isDecisionValue(node: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
    return isDecisionValue(node.expression);
  if (ts.isNumericLiteral(node) || ts.isRegularExpressionLiteral(node)) return true;
  if (ts.isPrefixUnaryExpression(node)) return isDecisionValue(node.operand);
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === "Object" &&
    node.expression.name.text === "freeze"
  )
    return node.arguments.some((argument) => isDecisionValue(argument));
  if (ts.isArrayLiteralExpression(node))
    return node.elements.some((element) => !ts.isSpreadElement(element) && isDecisionValue(element));
  if (ts.isObjectLiteralExpression(node))
    return node.properties.some(
      (property) => ts.isPropertyAssignment(property) && isDecisionValue(property.initializer),
    );
  if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && ["Set", "Map"].includes(node.expression.text))
    return (node.arguments ?? []).some((argument) => isDecisionValue(argument));
  if (ts.isNewExpression(node)) return ts.isIdentifier(node.expression) && node.expression.text === "RegExp";
  if (ts.isBinaryExpression(node))
    return [node.left, node.right].every((side) => ts.isIdentifier(side) || isDecisionValue(side));
  return false;
}

/** The top-level SCREAMING_CASE constants of a source that hold a decision. */
function declaredRules(file: ts.SourceFile): string[] {
  return file.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .filter(
      (declaration) =>
        ts.isIdentifier(declaration.name) &&
        RULE_NAME.test(declaration.name.text) &&
        declaration.initializer !== undefined &&
        isDecisionValue(declaration.initializer),
    )
    .map((declaration) => (declaration.name as ts.Identifier).text);
}

/** Whether a value holds a number other than 0 and 1, or a regular expression, anywhere inside it but in a nested
 *  function (a threshold inside a function is how that function decides). */
function holdsDecisionLiteral(node: ts.Node): boolean {
  if (ts.isRegularExpressionLiteral(node)) return true;
  if (ts.isNumericLiteral(node)) return Number(node.text) !== 0 && Number(node.text) !== 1;
  if (ts.isFunctionLike(node) || ts.isTypeNode(node)) return false;
  return ts.forEachChild(node, (child) => (holdsDecisionLiteral(child) ? true : undefined)) ?? false;
}

/** The top-level constants holding a decision under a name that is not SCREAMING_CASE (review of 11/12/2026: the
 *  guards know a rule by its name, so `dropCapRatio = 2` crossed modules unseen). The number itself decides, whatever
 *  form wraps it, a call, a condition or a destructuring (counter-review of 11/12/2026). A rule is named as one. */
function unnamedRules(file: ts.SourceFile): string[] {
  return file.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .filter((declaration) => declaration.initializer !== undefined && holdsDecisionLiteral(declaration.initializer))
    .flatMap((declaration) => boundNames(declaration.name))
    .filter((name) => !RULE_NAME.test(name));
}

/** Whether a node names a rule (a SCREAMING_CASE identifier) where a value is read: not as a property's name, not in
 *  a type, not inside a nested function body (a function that applies a rule is how a rule is used). */
function mentionsRule(node: ts.Node): boolean {
  if (ts.isTypeNode(node)) return false;
  if (ts.isFunctionLike(node) && "body" in node && node.body !== undefined)
    // The parameter's default and the defaults inside a destructured parameter; its type is skipped below.
    return node.parameters.some((parameter) => mentionsRule(parameter));
  if (ts.isIdentifier(node)) {
    const parent = node.parent;
    const isName =
      (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
      (ts.isPropertyAssignment(parent) && parent.name === node) ||
      (ts.isPropertyDeclaration(parent) && parent.name === node);
    return !isName && RULE_NAME.test(node.text);
  }
  return ts.forEachChild(node, (child) => (mentionsRule(child) ? true : undefined)) ?? false;
}

/** The exported top-level values under a name that is not a rule's which carry a rule (global review of 11/12/2026: an
 *  alias, a spread into an object, a class static or a parameter default took a rule out of its module unseen). */
function ruleCarriers(file: ts.SourceFile): string[] {
  const exportedLocally = new Set(
    file.statements
      .filter(ts.isExportDeclaration)
      .filter((statement) => statement.moduleSpecifier === undefined && statement.exportClause !== undefined)
      .flatMap((statement) =>
        ts.isNamedExports(statement.exportClause!)
          ? statement.exportClause.elements.map((element) => (element.propertyName ?? element.name).text)
          : [],
      ),
  );
  const isExported = (node: ts.Node, name: string): boolean =>
    exportedLocally.has(name) ||
    (ts.canHaveModifiers(node) &&
      (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword));
  const carriers: string[] = [];
  for (const statement of file.statements) {
    if (ts.isVariableStatement(statement))
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || RULE_NAME.test(declaration.name.text)) continue;
        if (!isExported(statement, declaration.name.text)) continue;
        if (declaration.initializer !== undefined && mentionsRule(declaration.initializer))
          carriers.push(declaration.name.text);
      }
    else if (
      (ts.isClassDeclaration(statement) || ts.isFunctionDeclaration(statement)) &&
      statement.name !== undefined
    ) {
      if (RULE_NAME.test(statement.name.text) || !isExported(statement, statement.name.text)) continue;
      const carries = ts.isFunctionDeclaration(statement)
        ? mentionsRule(statement)
        : statement.members.some(
            (member) =>
              (ts.isPropertyDeclaration(member) &&
                member.initializer !== undefined &&
                mentionsRule(member.initializer)) ||
              (ts.isFunctionLike(member) && mentionsRule(member)),
          );
      if (carries) carriers.push(statement.name.text);
    }
  }
  return carriers;
}

/** Whether an expression is a function (arrow or function expression), through parentheses and casts. */
function isFunctionValue(node: ts.Expression | undefined): boolean {
  if (node === undefined) return false;
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
    return isFunctionValue(node.expression);
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

/** Every name a binding declares, a destructuring pattern included. */
function boundNames(name: ts.BindingName): string[] {
  if (ts.isIdentifier(name)) return [name.text];
  return name.elements.flatMap((element) => (ts.isOmittedExpression(element) ? [] : boundNames(element.name)));
}

/** The kind of each name the file declares at top level: a function (declaration, or a `const` holding a function), a
 *  type (interface, type alias), or a value (anything else: a constant, a `let`, a class, an enum, a namespace). */
function declaredKinds(file: ts.SourceFile): Map<string, ExportKind> {
  const kinds = new Map<string, ExportKind>();
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name !== undefined) kinds.set(statement.name.text, "function");
    else if ((ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) && statement.name)
      kinds.set(statement.name.text, "type");
    else if (
      (ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement) || ts.isModuleDeclaration(statement)) &&
      statement.name !== undefined &&
      ts.isIdentifier(statement.name)
    )
      kinds.set(statement.name.text, "value");
    else if (ts.isVariableStatement(statement)) {
      const isConst = (statement.declarationList.flags & ts.NodeFlags.Const) !== 0;
      for (const declaration of statement.declarationList.declarations)
        for (const name of boundNames(declaration.name))
          kinds.set(
            name,
            isConst && ts.isIdentifier(declaration.name) && isFunctionValue(declaration.initializer)
              ? "function"
              : "value",
          );
    }
  }
  return kinds;
}

/** The names the file itself exports, with their kind: `export` on the declaration, or a local `export { a as b }`. */
function ownExportsOf(file: ts.SourceFile): Map<string, ExportKind> {
  const kinds = declaredKinds(file);
  const exported = new Map<string, ExportKind>();
  const isExported = (node: ts.Node): boolean =>
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
  for (const statement of file.statements) {
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier === undefined) {
      if (statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause))
        for (const element of statement.exportClause.elements)
          exported.set(
            element.name.text,
            statement.isTypeOnly || element.isTypeOnly
              ? "type"
              : (kinds.get((element.propertyName ?? element.name).text) ?? "value"),
          );
      continue;
    }
    if (!isExported(statement)) continue;
    if (ts.isVariableStatement(statement))
      for (const declaration of statement.declarationList.declarations)
        for (const name of boundNames(declaration.name)) exported.set(name, kinds.get(name) ?? "value");
    else if (
      (ts.isFunctionDeclaration(statement) ||
        ts.isClassDeclaration(statement) ||
        ts.isEnumDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement) ||
        ts.isModuleDeclaration(statement)) &&
      statement.name !== undefined &&
      ts.isIdentifier(statement.name)
    )
      exported.set(statement.name.text, kinds.get(statement.name.text) ?? "value");
  }
  return exported;
}

/** The imports, re-exports, loose loads and rules of a source. */
export function parseSource(path: string, source: string, known: ReadonlySet<string> = new Set()): ParsedSource {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const imports: Import[] = [];
  const looseLoads: string[] = [];
  const renames: string[] = [];
  const reexports: Reexport[] = [];
  const numbers = new Set<string>();
  let defaultExport = false;
  const noteNumber = (node: ts.Node): void => {
    if (ts.isRegularExpressionLiteral(node)) numbers.add("a regular expression");
    if (!ts.isNumericLiteral(node) || Number(node.text) === 0 || Number(node.text) === 1) return;
    const { parent } = node;
    if (ts.isLiteralTypeNode(parent) || (ts.isElementAccessExpression(parent) && parent.argumentExpression === node))
      return;
    numbers.add(node.text);
  };
  const noteRename = (element: ts.ImportSpecifier | ts.ExportSpecifier): void => {
    const from = element.propertyName?.text;
    if (from !== undefined && RULE_NAME.test(from) && !RULE_NAME.test(element.name.text))
      renames.push(`${from} to ${element.name.text}`);
  };
  const isDefault = (node: ts.Node): boolean =>
    (ts.isExportAssignment(node) && node.isExportEquals !== true) ||
    (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) === true);
  const lineOf = (node: ts.Node): string => String(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
  const add = (literal: ts.Expression | undefined, names: string[], typeOnly = false): void => {
    if (literal === undefined || !ts.isStringLiteral(literal)) return;
    const specifier = literal.text;
    const target = specifier.startsWith(".") ? targetOf(path, specifier, known) : undefined;
    imports.push({ specifier, target, names, typeOnly });
  };
  const visitCall = (node: ts.CallExpression): void => {
    const [first] = node.arguments;
    if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      if (first !== undefined && ts.isStringLiteral(first)) add(first, ["*"]);
      else looseLoads.push(`line ${lineOf(node)}: import(...) of a path that is not a plain string`);
    } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
      looseLoads.push(`line ${lineOf(node)}: require(...)`);
    } else if (mockingCall(node)) {
      add(first, ["*"]);
    }
  };
  const visit = (node: ts.Node): void => {
    if (isDefault(node)) defaultExport = true;
    noteNumber(node);
    if (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) noteRename(node);
    if (ts.isImportDeclaration(node)) {
      const { names, typeOnly } = importedNames(node);
      add(node.moduleSpecifier, names, typeOnly);
    } else if (ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
        const specifier = node.moduleSpecifier.text;
        const target = specifier.startsWith(".") ? targetOf(path, specifier, known) : undefined;
        const clause = node.exportClause;
        if (clause === undefined) reexports.push({ exported: "*", original: "*", target, typeOnly: node.isTypeOnly });
        else if (ts.isNamespaceExport(clause))
          reexports.push({ exported: clause.name.text, original: "* as", target, typeOnly: node.isTypeOnly });
        else
          for (const element of clause.elements)
            reexports.push({
              exported: element.name.text,
              original: (element.propertyName ?? element.name).text,
              target,
              typeOnly: node.isTypeOnly || element.isTypeOnly,
            });
      }
      const names =
        node.exportClause !== undefined && ts.isNamedExports(node.exportClause)
          ? node.exportClause.elements.map((element) => (element.propertyName ?? element.name).text)
          : ["*"];
      add(node.moduleSpecifier, names, node.isTypeOnly);
    } else if (ts.isCallExpression(node)) {
      visitCall(node);
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      // `typeof import("…")`: a door for types (review of 11/12/2026).
      add(node.argument.literal, ["*"], true);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return {
    imports,
    looseLoads,
    rules: declaredRules(file),
    unnamedRules: unnamedRules(file),
    ruleCarriers: ruleCarriers(file),
    ownExports: ownExportsOf(file),
    reexports,
    renames,
    defaultExport,
    numbers: [...numbers],
  };
}

const NOTHING: ParsedSource = {
  imports: [],
  looseLoads: [],
  rules: [],
  renames: [],
  defaultExport: false,
  numbers: [],
  unnamedRules: [],
  ruleCarriers: [],
  ownExports: new Map(),
  reexports: [],
};

/** Each file parsed once for all the guards (review of 11/12/2026: nine parses of ~490 files, about 25 s, run beside
 *  the suite's timing tests). A file that does not exist reads as empty. */
const parsed = new Map<string, ParsedSource>();
const parsedOnDisk = (path: string): ParsedSource => {
  const known = parsed.get(path);
  if (known !== undefined) return known;
  const found = existsSync(path) ? parseSource(path, readFileSync(path, "utf8").replaceAll("\r\n", "\n")) : NOTHING;
  parsed.set(path, found);
  return found;
};

/** A file's parse: from `read` for the given files when a guard's test hands them, from disk otherwise. */
export function parsedReader(files: readonly string[], read?: SourceReader): (path: string) => ParsedSource {
  if (read === undefined) return parsedOnDisk;
  const known = new Set(files.map((file) => resolve(file)));
  return (path) => (known.has(resolve(path)) ? parseSource(path, read(path), known) : parsedOnDisk(path));
}
