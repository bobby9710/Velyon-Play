export type VideoRotation = -90 | 0 | 90;

/** DeviceOrientation angles are relative to the natural portrait screen.
 * Separate entry/exit thresholds avoid oscillation near diagonal positions.
 */
export function rotationForTilt(beta:number|null,gamma:number|null,previous:VideoRotation):VideoRotation {
  if (beta == null || gamma == null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return previous;
  if (Math.abs(gamma) >= 60 && Math.abs(beta) <= 55) return gamma > 0 ? -90 : 90;
  if (Math.abs(gamma) <= 35 || Math.abs(beta) >= 70) return 0;
  return previous;
}
