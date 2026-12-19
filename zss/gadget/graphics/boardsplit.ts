/**
 * Board split-screen layout: pick host-family players and pane rects.
 * Pure helpers — no React.
 */

export type BOARD_PANE_RECT = {
  x: number
  y: number
  width: number
  height: number
}

export type BOARD_PANE = {
  player: string
  rect: BOARD_PANE_RECT
}

/** Gutter between panes in pixels. */
export const BOARD_SPLIT_GUTTER_PX = 2

const MAX_BOARD_PANES = 4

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
export function boardsplitsortcandidates(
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
export function boardsplitvisibleplayers(
  candidates: string[],
  displayplayer: string,
): string[] {
  if (candidates.length === 0) {
    return displayplayer ? [displayplayer] : []
  }
  if (candidates.length <= MAX_BOARD_PANES) {
    return candidates.slice()
  }
  let start = candidates.indexOf(displayplayer)
  if (start < 0) {
    start = 0
  }
  const out: string[] = []
  for (let i = 0; i < MAX_BOARD_PANES; ++i) {
    out.push(candidates[(start + i) % candidates.length])
  }
  return out
}

/**
 * Pane rects for N visible players in the framed pixel view (+Y up).
 * 1: full frame. 2: left/right. 3: TL/TR/BL (BR empty). 4: quadrants.
 */
export function boardsplitpanerects(
  count: number,
  framewidth: number,
  frameheight: number,
  gutter: number = BOARD_SPLIT_GUTTER_PX,
): BOARD_PANE_RECT[] {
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
  const rects: BOARD_PANE_RECT[] = [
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

/**
 * Split when 2+ visible modes and any is FPV, or the modes are mixed.
 * Same non-FPV mode stays a single display view.
 */
export function boardsplitshouldsplit(graphicsmodes: string[]): boolean {
  if (graphicsmodes.length < 2) {
    return false
  }
  let hasfpv = false
  const first = graphicsmodes[0]
  let mixed = false
  for (let i = 0; i < graphicsmodes.length; ++i) {
    const mode = graphicsmodes[i]
    if (mode === 'fpv') {
      hasfpv = true
    }
    if (mode !== first) {
      mixed = true
    }
  }
  return hasfpv || mixed
}

export type BOARD_SPLIT_BUILD_ARGS = {
  login: string
  connectedlocalids: string[]
  displayplayer: string
  /** Players that have a painted gadget board (include display when ready). */
  playerswithboard: ReadonlySet<string> | string[]
  /** Per-player `control.graphics` for board-ready players. */
  graphicsbyplayer: Readonly<Record<string, string>> | Map<string, string>
  framewidth: number
  frameheight: number
  gutter?: number
}

function readgraphicsmode(
  graphicsbyplayer: BOARD_SPLIT_BUILD_ARGS['graphicsbyplayer'],
  player: string,
): string {
  if (graphicsbyplayer instanceof Map) {
    return graphicsbyplayer.get(player) ?? 'flat'
  }
  return graphicsbyplayer[player] ?? 'flat'
}

/**
 * Build panes: filter to board-ready players, split on FPV or mixed modes,
 * otherwise keep a single display full frame.
 */
export function boardsplitbuildpanes(
  args: BOARD_SPLIT_BUILD_ARGS,
): BOARD_PANE[] {
  const {
    login,
    connectedlocalids,
    displayplayer,
    playerswithboard,
    graphicsbyplayer,
    framewidth,
    frameheight,
    gutter = BOARD_SPLIT_GUTTER_PX,
  } = args
  const boardset =
    playerswithboard instanceof Set
      ? playerswithboard
      : new Set(playerswithboard)
  const candidates = boardsplitsortcandidates(login, connectedlocalids).filter(
    (id) => boardset.has(id),
  )
  const visible = boardsplitvisibleplayers(candidates, displayplayer)
  const modes = visible.map((id) => readgraphicsmode(graphicsbyplayer, id))
  if (!boardsplitshouldsplit(modes)) {
    const player =
      visible.length === 1
        ? visible[0]
        : boardset.has(displayplayer)
          ? displayplayer
          : visible[0] || displayplayer || login
    return [
      {
        player,
        rect: { x: 0, y: 0, width: framewidth, height: frameheight },
      },
    ]
  }
  const rects = boardsplitpanerects(
    visible.length,
    framewidth,
    frameheight,
    gutter,
  )
  const panes: BOARD_PANE[] = []
  for (let i = 0; i < visible.length && i < rects.length; ++i) {
    panes.push({ player: visible[i], rect: rects[i] })
  }
  return panes
}
