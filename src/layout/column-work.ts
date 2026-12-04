/** The work bound of the page columns: a counter every step charges, and the signal that a page is past it.
 *  Decides: nothing about columns. `./page-columns.ts` sets the bound and catches the signal; the other column
 *  modules charge their work to it. */

export interface Budget {
  left: number;
}

/** Thrown when a page is past its work bound: it then has no column. */
export class OutOfWork extends Error {}

/** Charges `units` (each obstacle or corridor looked at costs one); throws `OutOfWork` past the bound. */
export function spend(budget: Budget, units: number): void {
  budget.left -= units;
  if (budget.left < 0) throw new OutOfWork();
}
