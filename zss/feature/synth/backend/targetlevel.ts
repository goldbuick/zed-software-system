/**
 * Absolute loudness targets under offline sweep SAB
 * (`#playvol` 90, `#vol` 100, maincomp / SC / lim bypass).
 */
/** Play / `#synth` mid-window RMS. */
export const TARGET_LEVEL_DBFS = -12

/** Drum stem peak (hi-snare proxy). */
export const TARGET_LEVEL_DRUM_DBFS = -10

/** Mid-window RMS gate for leveled `#synth` voices vs TARGET_LEVEL_DBFS. */
export const TARGET_LEVEL_VOICE_TOLERANCE_DB = 1.5

/** Absolute / relative band half-width for play↔drum gates. */
export const TARGET_LEVEL_DRUM_TOLERANCE_DB = 2

export const TARGET_LEVEL_LINEAR = 10 ** (TARGET_LEVEL_DBFS / 20)

/** Expected drum−play when both hit their absolute targets. */
export const TARGET_LEVEL_DRUM_MINUS_PLAY_DB =
  TARGET_LEVEL_DRUM_DBFS - TARGET_LEVEL_DBFS

/** dB volume so raw_linear * 10^(db/20) ≈ TARGET_LEVEL_LINEAR. */
export function volumemultidbfromrawlinear(rawlinear: number): number {
  if (!(rawlinear > 0)) {
    throw new Error('raw linear must be > 0')
  }
  return 20 * Math.log10(TARGET_LEVEL_LINEAR / rawlinear)
}
