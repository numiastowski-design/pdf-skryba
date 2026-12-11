/** TEXT SET ON A CIRCLE, READ AS ONE HORIZONTAL LINE (01/12/2026, the owner: « in this case it lets us rebuild the text!
 *  Let us try then »). A badge's ring (« En respect des mesures sanitaires en vigueur » around « ENTRÉE LIBRE » on a
 *  festival booklet's cover) is drawn one letter per run, each tilted along the circle. Grouped by baseline, every
 *  letter stood on a line of its own and the page published a column of loose letters.
 *
 *  Two independent readings must agree, else nothing changes: the letters' PLACES fall on one circle, and their TILTS
 *  follow its tangent. Measured on the badge: 38 letters, every one within 0.01 pt of a 28.84 pt radius, every tilt
 *  within 1.4° of the tangent; the gap along the arc between two letters of a word 0 pt (± 0.11), between two words
 *  1.81 pt — one space — at the six word boundaries.
 *
 *  Decides: which runs form such a chain, the sentence they spell (with its spaces), and where the line stands — at
 *  the top of the circle, centred, so that it reads before what the ring surrounds.
 *  A LINE decision, so this module's (moved from the decoder stage on 11/12/2026, unchanged): the decoder receives it
 *  as data, in the page reading's rules the page assembly builds (`extractor/pdf-read.ts`), and calls it on each page's
 *  runs at the same place as before.
 *  NOT here: the line grouping that follows (`extractor/glyph-runs.ts` built the runs; the bands read them).
 *  Called by: `extractor/pdf-source.ts#readPageText`, through `PageReadingRules.joinRuns`. */

import type { PdfTextRun } from "../extractor/pdf-source";

/**
 * Starting values to calibrate, each with what the badge measured (one positive witness, no negative one yet):
 *   `MIN_CIRCLE_LETTERS`    8     38 letters on the badge; a few letters on an arc say nothing
 *   `MAX_TILT_STEP_DEG`     20    4° to 12° from one letter to the next
 *   `RADIUS_TOLERANCE`      0.05  0.0003 of the radius
 *   `TANGENT_TOLERANCE_DEG` 5     1.4°
 *   `SPACE_GAP_EM`          0.1   0.014 em inside a word, 0.23 em between two
 */
const MIN_CIRCLE_LETTERS = 8;
const MAX_TILT_STEP_DEG = 20;
const RADIUS_TOLERANCE = 0.05;
const TANGENT_TOLERANCE_DEG = 5;
const SPACE_GAP_EM = 0.1;

const DEG = Math.PI / 180;

/** An angle brought into (-π, π]. */
const wrapped = (angle: number): number => {
  const turn = 2 * Math.PI;
  return angle - turn * Math.ceil((angle - Math.PI) / turn);
};

const tiltOf = (run: PdfTextRun): number => Math.atan2(run.matrix.b, run.matrix.a);

/** Whether a run may belong to a ring: one letter, tilted. */
const isRingLetter = (run: PdfTextRun): boolean => run.isRotated && [...run.text.trim()].length === 1;

/** The middle of a letter: its origin moved half its advance along its own baseline. */
const middleOf = (run: PdfTextRun): { x: number; y: number } => {
  const tilt = tiltOf(run);
  return { x: run.x + (run.width / 2) * Math.cos(tilt), y: run.y + (run.width / 2) * Math.sin(tilt) };
};

const det3 = (m: readonly (readonly number[])[]): number =>
  m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) -
  m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) +
  m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);

/** The circle through these points, least squares (Kåsa's fit); undefined when the points are on a line. */
const fitCircle = (points: readonly { x: number; y: number }[]): { cx: number; cy: number; r: number } | undefined => {
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sxz = 0;
  let syz = 0;
  let sz = 0;
  for (const { x, y } of points) {
    const z = x * x + y * y;
    sx += x;
    sy += y;
    sxx += x * x;
    syy += y * y;
    sxy += x * y;
    sxz += x * z;
    syz += y * z;
    sz += z;
  }
  const matrix = [
    [sxx, sxy, sx],
    [sxy, syy, sy],
    [sx, sy, points.length],
  ];
  const rhs = [sxz, syz, sz];
  const det = det3(matrix);
  if (Math.abs(det) < 1e-9) return undefined;
  const solved = [0, 1, 2].map(
    (column) => det3(matrix.map((row, k) => row.map((value, j) => (j === column ? rhs[k]! : value)))) / det,
  );
  const cx = solved[0]! / 2;
  const cy = solved[1]! / 2;
  const r2 = solved[2]! + cx * cx + cy * cy;
  return r2 > 0 ? { cx, cy, r: Math.sqrt(r2) } : undefined;
};

/** Whether a run is a space drawn tilted, as some rings draw them: part of the ring, a word break, no letter. */
const isRingSpace = (run: PdfTextRun): boolean => run.isRotated && run.text.trim() === "";

/** The chains of consecutive ring letters of one size whose tilt turns steadily one way, in run order. A space drawn
 *  tilted inside a chain belongs to it (the festival badge draws its six word breaks so): it neither breaks the chain
 *  nor counts as a letter. */
const chainsOf = (runs: readonly PdfTextRun[]): { from: number; to: number }[] => {
  const chains: { from: number; to: number }[] = [];
  let from = -1;
  let last: PdfTextRun | undefined;
  let letters = 0;
  let direction = 0;
  const close = (to: number): void => {
    if (from >= 0 && letters >= MIN_CIRCLE_LETTERS) chains.push({ from, to });
    from = -1;
    last = undefined;
    letters = 0;
    direction = 0;
  };
  const open = (at: number, run: PdfTextRun): void => {
    from = at;
    last = run;
    letters = 1;
  };
  for (let at = 0; at < runs.length; at++) {
    const current = runs[at]!;
    if (from >= 0 && isRingSpace(current)) continue;
    if (!isRingLetter(current)) {
      close(at);
      continue;
    }
    if (last === undefined) {
      open(at, current);
      continue;
    }
    const step = wrapped(tiltOf(current) - tiltOf(last));
    const sameSize = Math.abs(current.fontSize - last.fontSize) < 0.01;
    const steady =
      step !== 0 && Math.abs(step) <= MAX_TILT_STEP_DEG * DEG && (direction === 0 || Math.sign(step) === direction);
    if (sameSize && steady) {
      direction = Math.sign(step);
      last = current;
      letters += 1;
      continue;
    }
    close(at);
    open(at, current);
  }
  close(runs.length);
  return chains;
};

/** The one horizontal run a chain becomes, or undefined when its places or tilts are not those of a circle. */
const ringLine = (chain: readonly PdfTextRun[]): PdfTextRun | undefined => {
  const letters = chain.filter((run) => !isRingSpace(run));
  const middles = letters.map(middleOf);
  const circle = fitCircle(middles);
  if (circle === undefined) return undefined;
  const { cx, cy, r } = circle;
  const radial = middles.map((point) => Math.atan2(point.y - cy, point.x - cx));
  if (middles.some((point) => Math.abs(Math.hypot(point.x - cx, point.y - cy) - r) > RADIUS_TOLERANCE * r))
    return undefined;
  // Clockwise text (tilts turning down) runs along the tangent a quarter turn behind the radius; counter-clockwise, ahead.
  const clockwise = wrapped(tiltOf(letters[1]!) - tiltOf(letters[0]!)) < 0;
  const quarter = clockwise ? -Math.PI / 2 : Math.PI / 2;
  if (
    letters.some(
      (letter, i) => Math.abs(wrapped(tiltOf(letter) - (radial[i]! + quarter))) > TANGENT_TOLERANCE_DEG * DEG,
    )
  )
    return undefined;
  const first = letters[0]!;
  const spaceAt = SPACE_GAP_EM * first.fontSize;
  let text = "";
  let width = 0;
  let index = -1;
  let spaced = false;
  for (const run of chain) {
    if (isRingSpace(run)) {
      spaced = true;
      continue;
    }
    index += 1;
    if (index > 0) {
      // A drawn space says it; else the gap along the arc does.
      const gap =
        Math.abs(wrapped(radial[index]! - radial[index - 1]!)) * r - (run.width + letters[index - 1]!.width) / 2;
      if (spaced || gap > spaceAt) {
        text += " ";
        width += Math.max(gap, spaceAt);
      }
    }
    spaced = false;
    text += run.text.trim();
    width += run.width;
  }
  const x = cx - width / 2;
  const y = cy + r;
  const size = first.fontSize;
  return {
    ...first,
    text,
    x,
    y,
    width,
    matrix: { a: size, b: 0, c: 0, d: size, e: x, f: y },
    isRotated: false,
    hasEOL: true,
  };
};

/** The page's runs, each ring of letters replaced, at its place in the run order, by the line it spells. */
export function joinCircularText(runs: readonly PdfTextRun[]): PdfTextRun[] {
  const chains = chainsOf(runs);
  if (chains.length === 0) return [...runs];
  const out: PdfTextRun[] = [];
  let at = 0;
  for (const { from, to } of chains) {
    out.push(...runs.slice(at, from));
    const letters = runs.slice(from, to);
    const line = ringLine(letters);
    if (line === undefined) out.push(...letters);
    else out.push(line);
    at = to;
  }
  out.push(...runs.slice(at));
  return out;
}
