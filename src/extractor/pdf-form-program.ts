/** A form XObject (ISO 32000-1 §8.10) read ONCE per document into what a reader acts on, then walked on every call of
 *  the form without the rest.
 *  Decides: that an operator which does nothing whatever the state is dropped once, when the form is read, and not
 *  walked again at each call; that a `Do` naming an XObject that does nothing (absent, not a stream, of another kind) is
 *  known as such for the page, and walked no more; that the walk keeps the stream's order and calls the reader exactly
 *  where the full stream would have.
 *  🔴 WHY: a form drawn ten thousand times (`MAX_FORM_CALLS_PER_PAGE`) used to be walked ten thousand times, operator by
 *  operator. The output ceiling (`MAX_CONTENT_OPERATORS`) only sees what a call ADDS: four hundred thousand operators that
 *  add nothing, drawn ten thousand times, were four billion steps for no output (52 s for a thousand calls, measured on
 *  `0 w` repeated). Each step of the walk now either adds to the output, or happens once per name and page.
 *  NOT here: what an operator means for a reader (`pdf-ops-ours.ts`, `pdf-glyph-source.ts`), the tokenizing
 *  (`pdf-page-content.ts#parsedFormOf`). */

import { resolveDocumentCache } from "./document-cache";
import { HEAP_BYTES_PER_NODE, HEAP_BYTES_PER_OPERATOR } from "./pdf-objects/bounds";
import type { ContentOperator } from "./pdf-objects/content";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfStream, PdfValue } from "./pdf-objects/objects";
import { parsedFormOf } from "./pdf-page-content";

/** What one operator of a form becomes: a step the reader takes on every call, a `Do` of the named XObject, or nothing. */
export type CompiledOperator<S> = { readonly step: S } | { readonly call: string } | undefined;

/** A form as one reader acts on it. Positions are the indexes of the operators in the form's stream. */
export interface FormProgram<S> {
  /** The steps, in stream order, and the position of the operator each one comes from. */
  readonly steps: readonly S[];
  readonly stepAt: readonly number[];
  /** The positions of the `Do` operators, by the name they draw, each list in stream order. */
  readonly calls: ReadonlyMap<string, readonly number[]>;
  /** The position of the first `Do`, `Infinity` when there is none. */
  readonly firstCall: number;
  /** How many operators the stream holds. */
  readonly length: number;
}

/** The program of `form` for one reader (`kind`), compiled ONCE per document and kept in the document's cache.
 *  `compile` is given every operator in order, and `priceOf` what one step retains, in bytes.
 *  What it costs in the cache: each step's price, plus a node for each `Do` position. A program that does not fit is
 *  recompiled at the next call, as the document cache does for anything (`document-cache.ts`); it then holds steps
 *  that each ADD to the output, so the output ceiling bounds how often that happens. */
export function formProgramOf<S>(
  doc: PdfObjectsDocument,
  form: PdfStream,
  kind: symbol,
  compile: () => (operator: ContentOperator) => CompiledOperator<S>,
  priceOf: (step: S) => number,
): FormProgram<S> {
  let cost = 0;
  return resolveDocumentCache(doc).getOrCompute<FormProgram<S>>(
    kind,
    form,
    () => cost,
    () => {
      const program = compileProgram(parsedFormOf(doc, form), compile());
      cost = program.steps.reduce((total, step) => total + priceOf(step), 0);
      for (const positions of program.calls.values()) cost += (positions.length + 1) * HEAP_BYTES_PER_NODE;
      return program;
    },
  );
}

/** The program of a list of operators, each given to `compile` in order. */
export function compileProgram<S>(
  operators: readonly ContentOperator[],
  compile: (operator: ContentOperator) => CompiledOperator<S>,
): FormProgram<S> {
  const steps: S[] = [];
  const stepAt: number[] = [];
  const calls = new Map<string, number[]>();
  let firstCall = Infinity;
  operators.forEach((operator, position) => {
    const compiled = compile(operator);
    if (compiled === undefined) return;
    if ("step" in compiled) {
      steps.push(compiled.step);
      stepAt.push(position);
      return;
    }
    firstCall = Math.min(firstCall, position);
    const positions = calls.get(compiled.call);
    if (positions === undefined) calls.set(compiled.call, [position]);
    else positions.push(position);
  });
  return { steps, stepAt, calls, firstCall, length: operators.length };
}

/** What a step of an operator retains, in bytes: the operator, and the nodes of its operands (the string bytes too: the
 *  tokenizer copies them). Errs by excess, like the price of a tokenized form. */
export function priceOfOperator(operator: ContentOperator): number {
  let nodes = 0;
  let bytes = 0;
  const pending: PdfValue[] = [...operator.operands];
  for (let value = pending.pop(); value !== undefined; value = pending.pop()) {
    nodes += 1;
    if (value.kind === "array") pending.push(...value.items);
    else if (value.kind === "dict") for (const entry of value.entries.values()) pending.push(entry);
    else if (value.kind === "string") bytes += value.bytes.length;
  }
  return HEAP_BYTES_PER_OPERATOR + nodes * HEAP_BYTES_PER_NODE + bytes;
}

/** The `Do` of one XObject dictionary that did NOTHING on this page, by name. A `Do` does the same thing every time it
 *  names the same entry of the same dictionary: the objects are read once per document and the reading is
 *  deterministic (a read that FAILED is not silent: it is tried again, as it always was).
 *  Kept for ONE page (`createSilentCalls`). What it holds is bounded: `silent` by the entries of the dictionary, read
 *  under the document's budget (`MAX_DOCUMENT_BYTES`); `candidates`, between two walks, by the `Do` that did something
 *  in the last walk of each program — each emitted an operator (`MAX_CONTENT_OPERATORS`), drew a form
 *  (`MAX_FORM_CALLS_PER_PAGE`) or failed a read — the programs themselves held weakly. */
export interface SilentScope {
  readonly xobjects: PdfDictionary;
  readonly silent: Set<string>;
  /** The names of a program that may still do something here: present in `xobjects` and not yet found silent. */
  readonly candidates: WeakMap<FormProgram<unknown>, readonly string[]>;
}

/** The silent `Do` of one page, by XObject dictionary. */
export interface SilentCalls {
  scopeOf(xobjects: PdfDictionary): SilentScope;
}

/** A fresh memory of silent `Do`, for one page and one reading of its forms. */
export function createSilentCalls(): SilentCalls {
  const scopes = new WeakMap<PdfDictionary, SilentScope>();
  return {
    scopeOf: (xobjects) => {
      let scope = scopes.get(xobjects);
      if (scope === undefined) {
        scope = { xobjects, silent: new Set(), candidates: new WeakMap() };
        scopes.set(xobjects, scope);
      }
      return scope;
    },
  };
}

/** What a reader does as its program is walked. */
export interface ProgramVisitor<S> {
  /** Before each operator the walk reaches — the reader's ceiling check; once more at the end when the stream's last
   *  operator was skipped, since the full stream would have checked before it. It must not change anything. */
  readonly before: () => void;
  readonly step: (step: S) => void;
  /** Called once, where the first `Do` stands: the scope the `Do` of this stream resolve in, `undefined` when it holds no
   *  XObject (every `Do` then does nothing). Anything this resolution throws, it throws where the full stream did. */
  readonly scope: () => SilentScope | undefined;
  /** One `Do`. True when it did something; false when it did nothing at all, which it will then do every time. */
  readonly call: (name: string) => boolean;
}

/** Walks a program in stream order: its steps, and the `Do` of the names that may still do something. */
export function walkProgram<S>(program: FormProgram<S>, visitor: ProgramVisitor<S>): void {
  const { steps, stepAt } = program;
  const last = program.length - 1;
  let next = 0;
  let calls: CallQueue | undefined;
  let lastSeen = false;
  for (;;) {
    const stepPosition = next < steps.length ? stepAt[next]! : Infinity;
    if (calls === undefined && program.firstCall < stepPosition) {
      visitor.before();
      calls = new CallQueue(program, visitor.scope());
      continue;
    }
    const callPosition = calls?.peek() ?? Infinity;
    if (stepPosition === Infinity && callPosition === Infinity) break;
    visitor.before();
    if (stepPosition < callPosition) {
      lastSeen = stepPosition === last;
      visitor.step(steps[next]!);
      next += 1;
    } else {
      lastSeen = callPosition === last;
      calls?.visit(visitor.call);
    }
  }
  calls?.settle();
  if (last >= 0 && !lastSeen) visitor.before();
}

/** The names of `program` present in `xobjects`, walking the smaller of the two. An absent name does nothing: its entry
 *  resolves to nothing, without a read that could fail. */
function presentNames(program: FormProgram<unknown>, xobjects: PdfDictionary): string[] {
  if (xobjects.size < program.calls.size) return [...xobjects.keys()].filter((name) => program.calls.has(name));
  return [...program.calls.keys()].filter((name) => xobjects.has(name));
}

/** One name's `Do` still to visit: its positions, and the next one. */
interface CallCursor {
  readonly name: string;
  readonly positions: readonly number[];
  index: number;
}

/** The `Do` still to visit in one walk, the nearest first (a binary heap on positions). */
class CallQueue {
  readonly #heap: CallCursor[] = [];
  readonly #scope: SilentScope | undefined;
  readonly #program: FormProgram<unknown>;
  readonly #names: readonly string[];

  constructor(program: FormProgram<unknown>, scope: SilentScope | undefined) {
    this.#scope = scope;
    this.#program = program;
    this.#names = scope === undefined ? [] : (scope.candidates.get(program) ?? presentNames(program, scope.xobjects));
    for (const name of this.#names)
      if (!scope?.silent.has(name)) this.#push({ name, positions: program.calls.get(name) ?? [], index: 0 });
  }

  /** At the end of a walk, the program keeps only the names that did something in it: what the scope retains is then
   *  bounded by what the walks DID — each of those names drew a form, painted or failed a read in every walk. */
  settle(): void {
    const silent = this.#scope?.silent;
    if (silent !== undefined)
      this.#scope?.candidates.set(
        this.#program,
        this.#names.filter((name) => !silent.has(name)),
      );
  }

  /** The position of the nearest `Do`, `undefined` when none is left. */
  peek(): number | undefined {
    const top = this.#heap[0];
    return top === undefined ? undefined : top.positions[top.index];
  }

  /** Visits the nearest `Do`. A name found silent leaves the walk, and the page knows it. */
  visit(call: (name: string) => boolean): void {
    const cursor = this.#pop();
    if (cursor === undefined) return;
    if (!call(cursor.name)) {
      this.#scope?.silent.add(cursor.name);
      return;
    }
    cursor.index += 1;
    if (cursor.index < cursor.positions.length) this.#push(cursor);
  }

  #positionOf(at: number): number {
    const cursor = this.#heap[at]!;
    return cursor.positions[cursor.index]!;
  }

  #swap(a: number, b: number): void {
    const held = this.#heap[a]!;
    this.#heap[a] = this.#heap[b]!;
    this.#heap[b] = held;
  }

  #push(cursor: CallCursor): void {
    if (cursor.positions.length === 0) return;
    this.#heap.push(cursor);
    let at = this.#heap.length - 1;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (this.#positionOf(parent) <= this.#positionOf(at)) break;
      this.#swap(parent, at);
      at = parent;
    }
  }

  #pop(): CallCursor | undefined {
    const top = this.#heap[0];
    const tail = this.#heap.pop();
    if (top === undefined || tail === undefined || this.#heap.length === 0) return top;
    this.#heap[0] = tail;
    let at = 0;
    for (;;) {
      const left = 2 * at + 1;
      const right = left + 1;
      let smallest = at;
      if (left < this.#heap.length && this.#positionOf(left) < this.#positionOf(smallest)) smallest = left;
      if (right < this.#heap.length && this.#positionOf(right) < this.#positionOf(smallest)) smallest = right;
      if (smallest === at) return top;
      this.#swap(at, smallest);
      at = smallest;
    }
  }
}
