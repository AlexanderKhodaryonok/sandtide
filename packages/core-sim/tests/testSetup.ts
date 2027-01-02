/**
 * Fails fast when a scenario precondition is not met. Not an assertion about the
 * behaviour under test, so it does not count towards the per-case assertion budget.
 */
export function ensure(condition: boolean, what: string): asserts condition {
  if (!condition) throw new Error(`Test setup failed: ${what}`);
}
