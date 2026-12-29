const TAU = Math.PI * 2;

/** Wraps an angle in radians into [-PI, PI]. */
export function wrapAngle(angle: number): number {
  let wrapped = angle;
  while (wrapped > Math.PI) wrapped -= TAU;
  while (wrapped < -Math.PI) wrapped += TAU;
  return wrapped;
}

/** Shortest signed rotation from `from` to `to`, in [-PI, PI]. */
export function shortestAngleDelta(from: number, to: number): number {
  return wrapAngle(to - from);
}
