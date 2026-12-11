/**
 * Classic FPV split-screen layout: pick host-family players and pane rects.
 * Pure helpers — no React.
 */

export type FPV_PANE_RECT = {
  x: number
  y: number
  width: number
  height: number
}

export type FPV_PANE = {
  player: string
  rect: FPV_PANE_RECT
}

/** Gutter between panes in pixels. */
export const FPV_SPLIT_GUTTER_PX = 2

const MAX_FPV_PANES = 4

function locallocalindex(login: string, id: string): number {
  if (!id.startsWith(login)) {
    return Number.POSITIVE_INFINITY
  }
  const suffix = id.slice(login.length)
  if (!suffix.startsWith('local')) {
    return Number.POSITIVE_INFINITY
  }
  const n = Number(suffix.slice('local'.length))
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY
}

/**
 * Host-family candidates: login first, then connected locals sorted by localN
 * (`local1` before `local10`).
 */
export function fpvsplitsortcandidates(
  login: string,
  connectedlocalids: string[],
): string[] {
  const locals = connectedlocalids
    .filter((id) => id && id !== login)
    .slice()
    .sort((a, b) => {
      const di = locallocalindex(login, a) - locallocalindex(login, b)
      return di !== 0 ? di : a.localeCompare(b)
    })
  const out = [login]
  for (let i = 0; i < locals.length; ++i) {
    const id = locals[i]
    if (!out.includes(id)) {
      out.push(id)
    }
  }
  return out
}

/**
 * Up to four players to show. With more than four candidates, pane 0 is
 * `displayplayer` and the next three wrap from there.
 */
export function fpvsplitvisibleplayers(
  candidates: string[],
  displayplayer: string,
): string[] {
  if (candidates.length === 0) {
    return displayplayer ? [displayplayer] : []
  }
  if (candidates.length <= MAX_FPV_PANES) {
    return candidates.slice()
  }
  let start = candidates.indexOf(displayplayer)
  if (start < 0) {
    start = 0
  }
  const out: string[] = []
  for (let i = 0; i < MAX_FPV_PANES; ++i) {
    out.push(candidates[(start + i) % candidates.length])
  }
  return out
}

/**
 * Pane rects for N visible players in the framed pixel view (+Y up).
 * 1: full frame. 2: left/right. 3: TL/TR/BL (BR empty). 4: quadrants.
 */
export function fpvsplitpanerects(
  count: number,
  framewidth: number,
  frameheight: number,
  gutter: number = FPV_SPLIT_GUTTER_PX,
): FPV_PANE_RECT[] {
  if (count <= 1) {
    return [{ x: 0, y: 0, width: framewidth, height: frameheight }]
  }
  if (count === 2) {
    const half = (framewidth - gutter) * 0.5
    return [
      { x: 0, y: 0, width: half, height: frameheight },
      { x: half + gutter, y: 0, width: half, height: frameheight },
    ]
  }
  const halfw = (framewidth - gutter) * 0.5
  const halfh = (frameheight - gutter) * 0.5
  const topy = halfh + gutter
  const rects: FPV_PANE_RECT[] = [
    { x: 0, y: topy, width: halfw, height: halfh },
    { x: halfw + gutter, y: topy, width: halfw, height: halfh },
    { x: 0, y: 0, width: halfw, height: halfh },
  ]
  if (count >= 4) {
    rects.push({
      x: halfw + gutter,
      y: 0,
      width: halfw,
      height: halfh,
    })
  }
  return rects
}

export type FPV_SPLIT_BUILD_ARGS = {
  login: string
  connectedlocalids: string[]
  displayplayer: string
  /** Players that have a painted gadget board (include display when ready). */
  playerswithboard: ReadonlySet<string> | string[]
  framewidth: number
  frameheight: number
  gutter?: number
}

/**
 * Build FPV panes: filter to board-ready players, then layout.
 * One remaining player gets the full frame.
 */
export function fpvsplitbuildpanes(args: FPV_SPLIT_BUILD_ARGS): FPV_PANE[] {
  const {
    login,
    connectedlocalids,
    displayplayer,
    playerswithboard,
    framewidth,
    frameheight,
    gutter = FPV_SPLIT_GUTTER_PX,
  } = args
  const boardset =
    playerswithboard instanceof Set
      ? playerswithboard
      : new Set(playerswithboard)
  const candidates = fpvsplitsortcandidates(login, connectedlocalids).filter(
    (id) => boardset.has(id),
  )
  const visible = fpvsplitvisibleplayers(candidates, displayplayer)
  const rects = fpvsplitpanerects(
    visible.length,
    framewidth,
    frameheight,
    gutter,
  )
  const panes: FPV_PANE[] = []
  for (let i = 0; i < visible.length && i < rects.length; ++i) {
    panes.push({ player: visible[i], rect: rects[i] })
  }
  return panes
}
