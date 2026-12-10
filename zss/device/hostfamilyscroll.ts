/**
 * Client-side host-family scroll open tracking + display-player hand-off.
 * Login player + `${login}localN` only — no sim / memory imports.
 */

import {
  registerreaddisplayplayer,
  registerreadplayer,
  registerwritedisplayplayer,
} from 'zss/device/registerplayer'

const scrollopenbyplayer: Record<string, boolean> = {}

export function hostfamilyisplayer(login: string, player: string) {
  if (!login || !player) {
    return false
  }
  return (
    player === login || (player.startsWith(login) && player.includes('local'))
  )
}

export function hostfamilyscrollisopen(player: string) {
  return !!scrollopenbyplayer[player]
}

export function hostfamilyscrollanyopen(login: string) {
  const keys = Object.keys(scrollopenbyplayer)
  for (let i = 0; i < keys.length; ++i) {
    const player = keys[i]
    if (hostfamilyisplayer(login, player) && scrollopenbyplayer[player]) {
      return true
    }
  }
  return false
}

export function hostfamilylistcandidates(
  login: string,
  localids: string[],
): string[] {
  const out = [login]
  for (let i = 0; i < localids.length; ++i) {
    const id = localids[i]
    if (id && id !== login && !out.includes(id)) {
      out.push(id)
    }
  }
  return out
}

/** Next display player after `current` in cycle order (wraps). */
export function hostfamilycyclenext(
  candidates: string[],
  current: string,
): string {
  if (candidates.length === 0) {
    return current
  }
  const idx = candidates.indexOf(current)
  if (idx < 0) {
    return candidates[0]
  }
  return candidates[(idx + 1) % candidates.length]
}

/** After display scroll closes: next candidate (from after closed) with open scroll. */
export function hostfamilyhandoffafterclose(
  candidates: string[],
  closedplayer: string,
): string | undefined {
  if (candidates.length === 0) {
    return undefined
  }
  let start = candidates.indexOf(closedplayer)
  if (start < 0) {
    start = 0
  }
  for (let i = 1; i <= candidates.length; ++i) {
    const player = candidates[(start + i) % candidates.length]
    if (player !== closedplayer && scrollopenbyplayer[player]) {
      return player
    }
  }
  return undefined
}

export type HOSTFAMILY_SCROLL_APPLY = {
  /** Display player changed; caller should desync/paint. */
  displaychanged: boolean
  previousdisplay: string
  display: string
}

/**
 * Update scroll-open map for a host-family player and apply auto-switch rules.
 * Does not itself write display — returns whether caller should setdisplayplayer.
 */
function hostfamilylocalsfromscrollmap(login: string) {
  const keys = Object.keys(scrollopenbyplayer)
  const locals: string[] = []
  for (let i = 0; i < keys.length; ++i) {
    const id = keys[i]
    if (id !== login && hostfamilyisplayer(login, id)) {
      locals.push(id)
    }
  }
  return locals
}

export function hostfamilyscrollupdatascroll(
  player: string,
  scrolllength: number,
  extralocalids: string[] = [],
): HOSTFAMILY_SCROLL_APPLY {
  const login = registerreadplayer()
  const previousdisplay = registerreaddisplayplayer()
  const result: HOSTFAMILY_SCROLL_APPLY = {
    displaychanged: false,
    previousdisplay,
    display: previousdisplay,
  }
  if (!hostfamilyisplayer(login, player)) {
    return result
  }

  const wasopen = !!scrollopenbyplayer[player]
  const nowopen = scrolllength > 0
  scrollopenbyplayer[player] = nowopen

  if (!wasopen && nowopen) {
    // Open: auto-switch only if no other host-family scroll is already open.
    if (!hostfamilyscrollanyopenexcept(login, player)) {
      if (previousdisplay !== player) {
        registerwritedisplayplayer(player)
        result.displaychanged = true
        result.display = player
      }
    }
    return result
  }

  if (wasopen && !nowopen && previousdisplay === player) {
    // Close on display player: hand off to another open scroll.
    const locals = hostfamilylocalsfromscrollmap(login).concat(extralocalids)
    const candidates = hostfamilylistcandidates(login, locals)
    const next = hostfamilyhandoffafterclose(candidates, player)
    if (next && next !== previousdisplay) {
      registerwritedisplayplayer(next)
      result.displaychanged = true
      result.display = next
    }
  }

  return result
}

function hostfamilyscrollanyopenexcept(login: string, except: string) {
  const keys = Object.keys(scrollopenbyplayer)
  for (let i = 0; i < keys.length; ++i) {
    const player = keys[i]
    if (
      player !== except &&
      hostfamilyisplayer(login, player) &&
      scrollopenbyplayer[player]
    ) {
      return true
    }
  }
  return false
}

/** Clear scroll flag when a local leaves; snap display to login if needed. */
export function hostfamilyscrollclearplayer(player: string): boolean {
  delete scrollopenbyplayer[player]
  const login = registerreadplayer()
  if (registerreaddisplayplayer() === player && player !== login) {
    registerwritedisplayplayer(login)
    return true
  }
  return false
}

/** Test helper. */
export function resethostfamilyscrollstate() {
  const keys = Object.keys(scrollopenbyplayer)
  for (let i = 0; i < keys.length; ++i) {
    delete scrollopenbyplayer[keys[i]]
  }
}
