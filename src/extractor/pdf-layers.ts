/** The optional-content layers a viewer shows (ISO 32000-1 §8.11.4), read from OUR dictionary: the default
 *  configuration `/OCProperties /D` (`/BaseState`, `/ON`, `/OFF`) and the usage `/View /ViewState` of each group
 *  (§8.11.4.4).
 *  Decides: whether one optional-content group, or one optional-content membership dictionary (§8.11.2.2: a policy or a
 *  visibility expression), is shown in the display intent.
 *  🔴 A group the configuration does not name is shown, and so is a page with no `/OCProperties`.
 *  NOT here: the operand of a marked-content operator (`BDC /OC`), which `pdf-ops-ours.ts` resolves to a group object; the
 *  print intent (it is not rendered here); the radio-button groups (`/RBGroups`), which only matter to a user clicking. */

import type { PdfObjectsDocument } from "./pdf-objects/document";
import { formatReferenceKey, type PdfDictionary, type PdfValue } from "./pdf-objects/objects";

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
  return {
    isVisible: (group: unknown) => {
      if (groupVisible.size === 0 || group === null || group === undefined) return true;
      return isGroupVisible(group, visibilityOfKey);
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
 *  Written limit: the expression branch is kept for the day `/VE` is read; until then an OCMD with `/VE` and no `/P`
 *  is judged by the default policy, which can give the opposite verdict. */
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
