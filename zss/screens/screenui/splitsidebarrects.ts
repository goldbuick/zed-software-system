import type { PANEL_ITEM } from 'zss/gadget/data/types'

export type SPLIT_SIDEBAR_STRIP = {
  x: number
  y: number
  width: number
  height: number
}

export type SPLIT_SIDEBAR_RECT = {
  name: string
  x: number
  y: number
  width: number
  height: number
  text: PANEL_ITEM[]
  player: string
}

/**
 * Even vertical split of the sidebar strip; each panel truncated to its rows.
 * Remainder rows go to the last panel.
 */
export function buildsplitsidebarrects(
  strip: SPLIT_SIDEBAR_STRIP,
  candidates: string[],
  sidebarsbyplayer: Record<string, PANEL_ITEM[]>,
  login: string,
): SPLIT_SIDEBAR_RECT[] {
  const n = candidates.length
  if (n < 1 || strip.height < 1) {
    return []
  }
  const base = Math.floor(strip.height / n)
  let remainder = strip.height - base * n
  const rects: SPLIT_SIDEBAR_RECT[] = []
  let y = strip.y
  for (let i = 0; i < n; ++i) {
    const player = candidates[i]
    let height = base
    if (i === n - 1) {
      height += remainder
      remainder = 0
    }
    if (height < 1) {
      continue
    }
    const text = (sidebarsbyplayer[player] ?? []).slice(0, height)
    const suffix =
      player === login
        ? 'local0'
        : player.startsWith(login)
          ? player.slice(login.length)
          : player
    rects.push({
      name: `sidebar-${suffix}`,
      x: strip.x,
      y,
      width: strip.width,
      height,
      text,
      player,
    })
    y += height
  }
  return rects
}
