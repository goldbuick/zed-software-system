import { create } from 'zustand'

export type BOARDFADE_PHASE = 'idle' | 'out' | 'hold' | 'in'
export type BOARDCOVER_KIND = 'fade' | 'wipe' | 'iris'

type BOARDFADE_STATE = {
  alpha: number
  phase: BOARDFADE_PHASE
  kind: BOARDCOVER_KIND
}

export const BOARDFADE_OUT_MS = 125
export const BOARDFADE_HOLD_MS = 32
export const BOARDFADE_IN_MS = 125

const BOARDFADE_STEP_MS = 16

export const useBoardFade = create<BOARDFADE_STATE>(() => ({
  alpha: 0,
  phase: 'idle',
  kind: 'fade',
}))

type STARTBOARDFADE_OPTIONS = {
  onoutcomplete?: () => void
}

let fadegeneration = 0
let fadetimeout = 0
/** Logout/endgame gotofade: next non-edge board change should snap grid to 0,0. */
let resetoriginpending = false

function clearfadetimer() {
  if (fadetimeout !== 0) {
    clearTimeout(fadetimeout)
    fadetimeout = 0
  }
}

function clampfadealpha(value: number): number {
  if (value <= 0) {
    return 0
  }
  if (value >= 1) {
    return 1
  }
  return value
}

function beginfadegeneration(): number {
  fadegeneration += 1
  clearfadetimer()
  return fadegeneration
}

function schedulefadestep(generation: number, step: () => void) {
  if (generation !== fadegeneration) {
    return
  }
  fadetimeout = setTimeout(step, BOARDFADE_STEP_MS) as unknown as number
}

/** Per-cell cover for fade / wipe / iris. `cover` 0 is clear, 1 is full black. */
export function boardcovercellalpha(
  kind: BOARDCOVER_KIND,
  cover: number,
  x: number,
  y: number,
  width: number,
  height: number,
): number {
  const t = clampfadealpha(cover)
  if (t <= 0) {
    return 0
  }
  if (t >= 1) {
    return 1
  }
  if (kind === 'fade') {
    return t
  }
  if (kind === 'wipe') {
    const edge = t * width
    if (x + 1 <= edge) {
      return 1
    }
    if (x >= edge) {
      return 0
    }
    return edge - x
  }
  const cx = (width - 1) * 0.5
  const cy = (height - 1) * 0.5
  const maxr = Math.hypot(cx + 0.5, cy + 0.5)
  const visible = (1 - t) * maxr
  const dist = Math.hypot(x - cx, y - cy)
  if (dist <= visible - 0.5) {
    return 0
  }
  if (dist >= visible + 0.5) {
    return 1
  }
  return dist - (visible - 0.5)
}

export function readboardcoveralphas(
  kind: BOARDCOVER_KIND,
  cover: number,
  width: number,
  height: number,
): number[] {
  const alphas = new Array<number>(width * height)
  let i = 0
  for (let y = 0; y < height; ++y) {
    for (let x = 0; x < width; ++x) {
      alphas[i] = boardcovercellalpha(kind, cover, x, y, width, height)
      i += 1
    }
  }
  return alphas
}

/** Restartable dither dissolve: out to black, brief hold, in from black. */
export function startboardfade(options: STARTBOARDFADE_OPTIONS = {}) {
  const generation = beginfadegeneration()

  const onoutcomplete = options.onoutcomplete
  let outcompletefired = false
  let elapsed = 0

  useBoardFade.setState({ alpha: 0, phase: 'out', kind: 'fade' })

  function fireoutcomplete() {
    if (outcompletefired) {
      return
    }
    outcompletefired = true
    onoutcomplete?.()
  }

  function step() {
    if (generation !== fadegeneration) {
      return
    }
    elapsed += BOARDFADE_STEP_MS

    if (elapsed < BOARDFADE_OUT_MS) {
      useBoardFade.setState({
        alpha: clampfadealpha(elapsed / BOARDFADE_OUT_MS),
        phase: 'out',
        kind: 'fade',
      })
      schedulefadestep(generation, step)
      return
    }

    fireoutcomplete()

    if (elapsed < BOARDFADE_OUT_MS + BOARDFADE_HOLD_MS) {
      useBoardFade.setState({ alpha: 1, phase: 'hold', kind: 'fade' })
      schedulefadestep(generation, step)
      return
    }

    const inelapsed = elapsed - BOARDFADE_OUT_MS - BOARDFADE_HOLD_MS
    if (inelapsed < BOARDFADE_IN_MS) {
      useBoardFade.setState({
        alpha: clampfadealpha(1 - inelapsed / BOARDFADE_IN_MS),
        phase: 'in',
        kind: 'fade',
      })
      schedulefadestep(generation, step)
      return
    }

    useBoardFade.setState({ alpha: 0, phase: 'idle', kind: 'fade' })
    fadetimeout = 0
  }

  schedulefadestep(generation, step)
}

/** Cover to black with fade, wipe, or iris and stay. */
export function startboardcoverout(kind: BOARDCOVER_KIND) {
  const generation = beginfadegeneration()
  const startalpha = useBoardFade.getState().alpha
  let elapsed = 0
  const duration = Math.max(
    BOARDFADE_STEP_MS,
    Math.round((1 - startalpha) * BOARDFADE_OUT_MS),
  )

  useBoardFade.setState({ phase: 'out', kind })

  function step() {
    if (generation !== fadegeneration) {
      return
    }
    elapsed += BOARDFADE_STEP_MS
    if (elapsed < duration) {
      const t = elapsed / duration
      useBoardFade.setState({
        alpha: clampfadealpha(startalpha + (1 - startalpha) * t),
        phase: 'out',
        kind,
      })
      schedulefadestep(generation, step)
      return
    }
    useBoardFade.setState({ alpha: 1, phase: 'hold', kind })
    fadetimeout = 0
  }

  schedulefadestep(generation, step)
}

/** Reveal from current cover (or full black if already clear) with fade, wipe, or iris. */
export function startboardcoverin(kind: BOARDCOVER_KIND) {
  const generation = beginfadegeneration()
  const current = useBoardFade.getState().alpha
  const startalpha = current <= 0 ? 1 : current
  let elapsed = 0
  const duration = Math.max(
    BOARDFADE_STEP_MS,
    Math.round(startalpha * BOARDFADE_IN_MS),
  )

  useBoardFade.setState({ alpha: startalpha, phase: 'in', kind })

  function step() {
    if (generation !== fadegeneration) {
      return
    }
    elapsed += BOARDFADE_STEP_MS
    if (elapsed < duration) {
      const t = elapsed / duration
      useBoardFade.setState({
        alpha: clampfadealpha(startalpha * (1 - t)),
        phase: 'in',
        kind,
      })
      schedulefadestep(generation, step)
      return
    }
    useBoardFade.setState({ alpha: 0, phase: 'idle', kind })
    fadetimeout = 0
  }

  schedulefadestep(generation, step)
}

/** Dither to black and stay (alpha ends at 1). */
export function startboardfadeout() {
  startboardcoverout('fade')
}

/** Dither from black (or current alpha) to clear. Starts from 1 if already clear. */
export function startboardfadein() {
  startboardcoverin('fade')
}

export function resetboardfade() {
  fadegeneration += 1
  clearfadetimer()
  resetoriginpending = false
  useBoardFade.setState({ alpha: 0, phase: 'idle', kind: 'fade' })
}

export function markboardfaderesetorigin() {
  resetoriginpending = true
}

export function consumeboardfaderesetorigin(): boolean {
  if (!resetoriginpending) {
    return false
  }
  resetoriginpending = false
  return true
}
