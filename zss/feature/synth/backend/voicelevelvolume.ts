/**
 * Per-`#synth` type volume (dB) so mid-window RMS lands near TARGET_LEVEL_DBFS
 * (−12) under sweep SAB (play 90, master 100, dynamics bypass).
 * Derived from raw (vol=0) measure × mult; see ops/public/renders/voice-raw-levels.json
 * and ops/lib/daisy-parity/voicelevelsweep.ts.
 */
export const VOICE_LEVEL_VOLUME_DB: Record<string, number> = {
  square: 4.4,
  pwm: 1.4,
  sine: -3.8,
  triangle: 4.2,
  sawtooth: 4.2,
  pulse: 3.4,
  custom: 0,
  amsine: 1.9,
  amsquare: 4.4,
  amtriangle: 2.8,
  amsawtooth: 3.6,
  fmsine: -2.9,
  fmsquare: 3.3,
  fmtriangle: 7.3,
  fmsawtooth: 6.2,
  fatsine: 9.2,
  fatsquare: 6.3,
  fattriangle: 9.1,
  fatsawtooth: 9.0,
  retro: 8.4,
  buzz: 8.6,
  clang: 8.0,
  metallic: 9.5,
  noise: 10.7,
  hollow: 9.2,
  bells: 22.6,
  doot: 3.0,
  algo0: 14.8,
  algo1: 15.4,
  algo2: 14.7,
  algo3: 14.8,
  algo4: 11.7,
  algo5: 17.3,
  algo6: 14.8,
  algo7: 16.8,
  string: 4.3,
  pluck: 6.1,
  flute: 3.7,
  clarinet: 3.5,
  brass: 2.2,
  piano: 6.8,
  violin: 4.2,
  steel: 4.5,
  tonewheel: -5.7,
}

export function voicelevelvolumedb(typename: string): number {
  return VOICE_LEVEL_VOLUME_DB[typename] ?? 0
}
