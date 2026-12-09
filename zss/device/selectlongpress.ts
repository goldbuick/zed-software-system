/** Pure Select short vs long-press discriminator (no DOM / gamepad). */

export const SELECT_LONGPRESS_MS = 500

export type SELECT_PRESS_STATE = {
  downtick: number
  longfired: boolean
}

export function selectpressdown(now: number): SELECT_PRESS_STATE {
  return { downtick: now, longfired: false }
}

/** True when hold has crossed the long-press threshold. */
export function selectpressshouldlong(
  state: SELECT_PRESS_STATE,
  now: number,
): boolean {
  if (state.longfired) {
    return false
  }
  return now - state.downtick >= SELECT_LONGPRESS_MS
}

export function selectpressmarklong(
  state: SELECT_PRESS_STATE,
): SELECT_PRESS_STATE {
  return { ...state, longfired: true }
}

/** True when release should run short-press cycle (long not already fired). */
export function selectpressisshort(
  state: SELECT_PRESS_STATE | undefined,
): boolean {
  return !!state && !state.longfired
}
