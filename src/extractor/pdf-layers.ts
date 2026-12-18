/** The optional-content layers a viewer shows (ISO 32000-1 §8.11.4), read from OUR dictionary: the default
 *  configuration `/OCProperties /D` (`/BaseState`, `/ON`, `/OFF`) and the usage `/View /ViewState` of each group
 *  (§8.11.4.4).
 *  Decides: whether one optional-content group, or one optional-content membership dictionary (§8.11.2.2: a policy or a
 *  visibility expression), is shown in the display intent.
 *  🔴 A group the configuration does not name is shown, and so is a page with no `/OCProperties`.
 *  Also here: the group a marked-content operator names (`BDC /OC`), as the operand the walks carry. NOT here: the print
 *  intent (it is not rendered here); the radio-button groups (`/RBGroups`), which only matter to a user clicking. */

import type { PdfObjectsDocument } from "./pdf-objects/document";
import { readName } from "./pdf-image-pixels";
import { formatReferenceKey, type PdfDictionary, type PdfValue } from "./pdf-objects/objects";
import { readResourcePart } from "./pdf-objects/refusal";

/** The group, as a `BDC /OC` operand carries it (`pdf-ops-ours.ts`): an OCG (`id`), or a membership dictionary (`ids`, a
 *  `policy`, or an `expression`). `undefined` when the operand could not be read: shown. */
export interface LayerGroup {
  readonly type?: string;
  readonly id?: string | null;
  readonly ids?: readonly string[] | null;
  readonly policy?: string | null;
  readonly expression?: readonly unknown[] | null;
}

/** The layers of one document: `isVisible` for a group operand. */
export interface LayerConfig {
  isVisible(group: unknown): boolean;
}

/** The visibility of a named group, by its key; `undefined` for a group the configuration does not name. */
type GroupVisibility = (key: string) => boolean | undefined;

/** The groups are the references of /OCGs; a direct dictionary has no key, so it is never named. */
function readNamedGroups(doc: PdfObjectsDocument, ocProperties: PdfDictionary): Map<string, PdfDictionary> {
  const groupKeys = new Map<string, PdfDictionary>();
  const ocgs = doc.resolve(ocProperties.get("OCGs"));
  if (ocgs?.kind !== "array") return groupKeys;
  for (const item of ocgs.items) {
    if (item.kind !== "ref") continue;
    const group = doc.resolveDictionary(item);
    if (group !== undefined) groupKeys.set(formatReferenceKey(item), group);
  }
  return groupKeys;
}

/** The keys, among the named groups, that an array of references lists. */
function readNamedKeys(
  doc: PdfObjectsDocument,
  groupKeys: ReadonlyMap<string, PdfDictionary>,
  value: PdfValue | undefined,
): string[] {
  const array = doc.resolve(value);
  if (array?.kind !== "array") return [];
  return array.items.flatMap((item) =>
    item.kind === "ref" && groupKeys.has(formatReferenceKey(item)) ? [formatReferenceKey(item)] : [],
  );
}

/** §8.11.4.3: the default configuration starts from /BaseState (ON when absent), then /ON and /OFF switch groups. */
function readInitialStates(
  doc: PdfObjectsDocument,
  ocProperties: PdfDictionary,
  groupKeys: ReadonlyMap<string, PdfDictionary>,
): Map<string, boolean> {
  const defaults = doc.resolveDictionary(ocProperties.get("D"));
  const baseState = doc.resolve(defaults?.get("BaseState"));
  const initial = new Map<string, boolean>();
  for (const key of groupKeys.keys()) initial.set(key, baseState?.kind !== "name" || baseState.value !== "OFF");
  for (const key of readNamedKeys(doc, groupKeys, defaults?.get("ON"))) initial.set(key, true);
  for (const key of readNamedKeys(doc, groupKeys, defaults?.get("OFF"))) initial.set(key, false);
  return initial;
}

/** The groups the configuration names, by key, and whether each is visible in the display intent. */
export function buildLayerConfig(doc: PdfObjectsDocument): LayerConfig {
  const catalog = doc.resolveDictionary(doc.readTrailer().get("Root"));
  const ocProperties = doc.resolveDictionary(catalog?.get("OCProperties"));
  if (ocProperties === undefined) return { isVisible: () => true };

  const groupKeys = readNamedGroups(doc, ocProperties);
  const initial = readInitialStates(doc, ocProperties, groupKeys);

  // The usage of the display intent: a group whose view state is OFF is hidden whatever the configuration says.
  const groupVisible = new Map<string, boolean>();
  for (const [key, group] of groupKeys) {
    const viewState = doc.resolve(
      doc.resolveDictionary(doc.resolveDictionary(group.get("Usage"))?.get("View"))?.get("ViewState"),
    );
    const isViewOff = viewState?.kind === "name" && viewState.value === "OFF";
    groupVisible.set(key, (initial.get(key) ?? true) && !isViewOff);
  }

  const visibilityOfKey: GroupVisibility = (key) => groupVisible.get(key);
  // One verdict per operand: a page shares the operand of a group it names at every section (`pdf-ops-ours.ts`), and a
  // policy may walk thousands of members.
  const verdicts = new WeakMap<object, boolean>();
  return {
    isVisible: (group: unknown) => {
      if (groupVisible.size === 0 || group === null || typeof group !== "object") return true;
      const verdict = verdicts.get(group) ?? isGroupVisible(group, visibilityOfKey);
      verdicts.set(group, verdict);
      return verdict;
    },
  };
}

/** §8.11.2.2 Table 98 policy applied to one member's state: `true`/`false` decides at once, `undefined` goes on. */
function applyPolicy(policy: string, state: boolean): boolean | undefined {
  if (policy === "AllOn" && !state) return false;
  if (policy === "AnyOn" && state) return true;
  if (policy === "AnyOff" && !state) return true;
  if (policy === "AllOff" && state) return false;
  return undefined;
}

/** An OCMD's `/OCGs` members, read in order: the first verdict that decides wins, and an unnamed member shows the group
 *  at once. */
function isVisibleByPolicy(group: LayerGroup, visibilityOfKey: GroupVisibility): boolean {
  // §8.11.2.2 Table 98: AnyOn when /P is absent.
  const policy = group.policy ?? "AnyOn";
  if (!["AnyOn", "AllOn", "AnyOff", "AllOff"].includes(policy)) return true;
  for (const id of group.ids ?? []) {
    const state = visibilityOfKey(id);
    if (state === undefined) return true;
    const verdict = applyPolicy(policy, state);
    if (verdict !== undefined) return verdict;
  }
  return policy === "AllOn" || policy === "AllOff";
}

/** One membership dictionary: its expression first, then its single group, then its policy.
 *  The expression branch is kept for the day `/VE` is read; until then an OCMD with `/VE` is shown
 *  (`pdf-ops-ours.ts#readMembership`). */
function isMembershipVisible(group: LayerGroup, visibilityOfKey: GroupVisibility): boolean {
  if (group.expression !== undefined && group.expression !== null && group.expression.length > 0) {
    return evaluateVisibilityExpression(group.expression, visibilityOfKey);
  }
  if (group.id !== undefined && group.id !== null) return visibilityOfKey(group.id) ?? true;
  return isVisibleByPolicy(group, visibilityOfKey);
}

/** One group operand, decided against the groups the configuration names. An unnamed group is shown. */
function isGroupVisible(group: LayerGroup, visibilityOfKey: GroupVisibility): boolean {
  if (group.type === "OCG") {
    if (group.id === undefined || group.id === null) return true;
    return visibilityOfKey(group.id) ?? true;
  }
  if (group.type !== "OCMD") return true;
  return isMembershipVisible(group, visibilityOfKey);
}

/** The state of one expression operand: a sub-expression, a group key, or `undefined` when it is neither or unnamed. */
function readOperandState(element: unknown, visibilityOfKey: GroupVisibility): boolean | undefined {
  if (Array.isArray(element)) return evaluateVisibilityExpression(element, visibilityOfKey);
  if (typeof element === "string") return visibilityOfKey(element);
  return undefined;
}

/** What one operand's state decides for the operator: `true`/`false` ends the evaluation, `undefined` goes on. */
function applyOperator(operator: unknown, state: boolean): boolean | undefined {
  if (operator === "And" && !state) return false;
  if (operator === "Or" && state) return true;
  if (operator === "Not") return !state;
  if (operator !== "And" && operator !== "Or") return true;
  return undefined;
}

/** A visibility expression (§8.11.2.2 Table 99): `[operator, operands...]`, nested arrays for sub-expressions. */
function evaluateVisibilityExpression(expression: readonly unknown[], visibilityOfKey: GroupVisibility): boolean {
  if (expression.length < 2) return true;
  const operator = expression[0];
  for (let index = 1; index < expression.length; index += 1) {
    const state = readOperandState(expression[index], visibilityOfKey);
    if (state === undefined) return true;
    const verdict = applyOperator(operator, state);

    if (verdict !== undefined) return verdict;
  }
  return operator === "And";
}

/** The most members of one membership dictionary that are read; past it the group is shown (`null`). Starting value to
 *  calibrate: real groups name a handful of layers; the hostile file repeats one by the hundred thousand. */
const MAX_LAYER_MEMBERS = 1_000;

/** The group operands a document has read: by the group's reference, or by its own value when it is written in place; and
 *  the members of an array, which many groups may share. A group that does not read is kept too, as `null`. For the whole
 *  document, each read ONCE: a page may name a group at every section, and every page may name it again (reviews of
 *  18/12/2026: 2 000 members named 2 000 times held 196 MB; a damaged group of 20 000 read again at each of 1 000
 *  sections took 29 s). */
interface LayerOperands {
  readonly byGroup: Map<string | PdfValue, unknown>;
  readonly membersOf: WeakMap<readonly PdfValue[], readonly string[]>;
}
const OPERANDS = new WeakMap<PdfObjectsDocument, LayerOperands>();

/** The operands already read of a document. */
function operandsOf(doc: PdfObjectsDocument): LayerOperands {
  let operands = OPERANDS.get(doc);
  if (operands === undefined) {
    operands = { byGroup: new Map(), membersOf: new WeakMap() };
    OPERANDS.set(doc, operands);
  }
  return operands;
}

/** The group a section names (`BDC /OC`), in the shape `buildLayerConfig` reads: an OCG by its key, a membership dictionary
 *  by its members. The key of a group is its reference (`<num>R`, then the generation when it is not 0). A group that does
 *  not read is `null`, shown: it costs the page no word. */
export function readLayerOperand(doc: PdfObjectsDocument, entry: PdfValue): unknown {
  const { byGroup } = operandsOf(doc);
  const key = entry.kind === "ref" ? formatReferenceKey(entry) : entry;
  if (!byGroup.has(key)) byGroup.set(key, readResourcePart(() => readGroupOperand(doc, entry)) ?? null);
  return byGroup.get(key);
}

function readGroupOperand(doc: PdfObjectsDocument, entry: PdfValue): unknown {
  const group = doc.resolveDictionary(entry);
  const type = readName(doc.resolve(group?.get("Type")));
  if (type === "OCG") return entry.kind === "ref" ? { type: "OCG", id: formatReferenceKey(entry) } : null;
  return type === "OCMD" && group !== undefined ? readMembership(doc, group) : null;
}

/** A membership dictionary (§8.11.2.2, Table 99): its members, one group or an array of them, and its policy. `null`,
 *  shown, when it names no group (« no effect »), too many (`MAX_LAYER_MEMBERS`), or carries a visibility expression
 *  (`/VE`), which is not read and outranks the policy: judged by `/OCGs` alone it could get the opposite verdict and hide
 *  words a viewer shows. */
function readMembership(doc: PdfObjectsDocument, group: PdfDictionary): unknown {
  if (group.get("VE") !== undefined) return null;
  const policy = readName(doc.resolve(group.get("P"))) ?? null;
  const declared = group.get("OCGs");
  const members = doc.resolve(declared);
  if (members?.kind !== "array")
    return declared?.kind === "ref"
      ? { type: "OCMD", ids: [formatReferenceKey(declared)], policy, expression: null }
      : null;
  const ids = readMembers(doc, members.items);
  return ids.length === 0 ? null : { type: "OCMD", ids, policy, expression: null };
}

/** The keys of an array of groups, each once; none past `MAX_LAYER_MEMBERS`. */
function readMembers(doc: PdfObjectsDocument, items: readonly PdfValue[]): readonly string[] {
  const { membersOf } = operandsOf(doc);
  let ids = membersOf.get(items);
  if (ids === undefined) {
    const listed = items.length > MAX_LAYER_MEMBERS ? [] : items;
    ids = [...new Set(listed.flatMap((item) => (item.kind === "ref" ? [formatReferenceKey(item)] : [])))];
    membersOf.set(items, ids);
  }
  return ids;
}

/** The document's optional-content configuration, read the first time a page asks for it, then kept. One that does not
 *  read shows every layer, on every page alike. */
export function createLayerConfigReader(document: PdfObjectsDocument): () => LayerConfig | undefined {
  let layerConfig: LayerConfig | undefined;
  let layersRead = false;
  return () => {
    if (!layersRead) {
      layerConfig = readResourcePart(() => buildLayerConfig(document));
      layersRead = true;
    }
    return layerConfig;
  };
}
