/**
 * How a cost GROWS, not how long it takes: a cost test that compares a wall-clock time against a fixed number fails
 * whenever the machine is busy (other suites, the app's CI on the same PC). Timing the same work at n and at 4n
 * and taking the ratio cancels the load, which slows both runs alike: linear work grows about ×4, quadratic ×16,
 * cubic ×64. Each size is timed a few times and the fastest kept, the run least disturbed by the rest of the machine.
 */

const RUNS_PER_SIZE = 3;

const fastestRun = (work: () => void): number => {
  let fastest = Number.POSITIVE_INFINITY;
  for (let run = 0; run < RUNS_PER_SIZE; run += 1) {
    const started = performance.now();
    work();
    fastest = Math.min(fastest, performance.now() - started);
  }
  return fastest;
};

/** The time at 4n divided by the time at n. `prepare` builds the input outside the timed part. */
export const growthOverFourfoldSize = <T>(
  baseSize: number,
  prepare: (size: number) => T,
  work: (input: T) => void,
): number => {
  const small = prepare(baseSize);
  const large = prepare(4 * baseSize);
  work(small); // warm-up: the first run pays the JIT, which would inflate the small size and hide a blow-up
  return fastestRun(() => work(large)) / fastestRun(() => work(small));
};

/** Above this, the work is not linear (or n log n) in its input: ×4 expected, ×16 for quadratic. */
export const MAX_LINEAR_GROWTH_OVER_FOURFOLD = 8;
