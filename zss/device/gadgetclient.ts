import { createdevice } from 'zss/device'
import { apitoast, vmgadgetdesync } from 'zss/device/api'
import {
  hostfamilyisplayer,
  hostfamilyscrollupdatascroll,
} from 'zss/device/hostfamilyscroll'
import {
  registerreaddisplayplayer,
  registerreadplayer,
} from 'zss/device/registerplayer'
import { SOFTWARE } from 'zss/device/session'
import { createjsonpipe } from 'zss/feature/jsonpipe/observe'
import { decodepatchwire } from 'zss/feature/jsonpipe/wire'
import {
  type GADGET_STATE,
  type LAYER,
  attachcontroltogadget,
} from 'zss/gadget/data/types'
import {
  applylayercacheupdate,
  emptygadgetstate,
  ismaybeblankgadgetstate,
  useGadgetClient,
} from 'zss/gadget/data/zustandstores'
import {
  markboardfaderesetorigin,
  resetboardfade,
  startboardfade,
  startboardfadein,
  startboardfadeout,
  useBoardFade,
} from 'zss/gadget/fx/boardfade'
import { setcrtcurveamp } from 'zss/gadget/fx/crtanim'
import { setglitchpulse } from 'zss/gadget/fx/glitchpulse'
import { deepcopy, ispresent } from 'zss/mapping/types'
import { recordgadgetapply } from 'zss/perf/renderupdatestats'

type GADGET_PIPE = ReturnType<typeof createjsonpipe<GADGET_STATE>>

const playerpipes = new Map<string, GADGET_PIPE>()
const playerfallbacks = new Map<string, GADGET_STATE>()

/** Display player's pipe (legacy name used by apply path). */
let fallback = emptygadgetstate()
let gadgetjsonpipe = createjsonpipe<GADGET_STATE>({} as GADGET_STATE, () => true)

function ensureplayerpipe(player: string): GADGET_PIPE {
  let pipe = playerpipes.get(player)
  if (!pipe) {
    pipe = createjsonpipe<GADGET_STATE>({} as GADGET_STATE, () => true)
    playerpipes.set(player, pipe)
  }
  return pipe
}

function readplayerfallback(player: string) {
  return playerfallbacks.get(player) ?? emptygadgetstate()
}

function writeplayerfallback(player: string, gadget: GADGET_STATE) {
  playerfallbacks.set(player, deepcopy(gadget))
  if (player === registerreaddisplayplayer()) {
    fallback = playerfallbacks.get(player)!
  }
  notifyfallbacklisteners()
}

/** While true, board-changing paint/patch is held off the display until black. */
let awaitingboardreveal = false
let deferredgadget: GADGET_STATE | undefined

function toastviewlabel(player: string) {
  const login = registerreadplayer()
  if (player === login) {
    return 'main'
  }
  if (player.startsWith(login) && player.includes('local')) {
    return player.slice(login.length)
  }
  return player
}

/** After display id changed (already written): clear pipe and request paint. */
export function afterdisplayplayerchanged(player: string, toast = false) {
  resetgadgetclientdisplaypipe()
  vmgadgetdesync(SOFTWARE, player)
  if (toast) {
    apitoast(SOFTWARE, registerreadplayer(), `view ${toastviewlabel(player)}`)
  }
}

/** Sidebar lines for a host-family player (from last paint/patch). */
export function readgadgetclientplayersidebar(player: string) {
  return readplayerfallback(player).sidebar ?? []
}

let fallbackrevision = 0
const fallbacklisteners = new Set<() => void>()

function notifyfallbacklisteners() {
  ++fallbackrevision
  fallbacklisteners.forEach((cb) => {
    cb()
  })
}

/** Subscribe to any host-family fallback update (split sidebar re-render). */
export function subscribegadgetclientfallbacks(cb: () => void) {
  fallbacklisteners.add(cb)
  return () => {
    fallbacklisteners.delete(cb)
  }
}

export function readgadgetclientfallbackrevision() {
  return fallbackrevision
}

/** Clear display sync pipe so the next paint applies cleanly. */
export function resetgadgetclientdisplaypipe() {
  gadgetjsonpipe = createjsonpipe<GADGET_STATE>({} as GADGET_STATE, () => true)
  const display = registerreaddisplayplayer()
  playerpipes.set(display, gadgetjsonpipe)
  fallback = readplayerfallback(display)
  awaitingboardreveal = false
  deferredgadget = undefined
}

function maybeapplyscrollfocus(player: string, gadget: GADGET_STATE) {
  const scroll = gadget.scroll ?? []
  const apply = hostfamilyscrollupdatascroll(player, scroll.length)
  if (apply.displaychanged) {
    afterdisplayplayerchanged(apply.display)
  }
}

function commitgadgetdisplay(gadget: GADGET_STATE) {
  useGadgetClient.setState((state) => {
    if (ismaybeblankgadgetstate(gadget)) {
      return state
    }
    const withcontrol = attachcontroltogadget(gadget)
    const layercachemap = applylayercacheupdate(
      state.layercachemap,
      withcontrol?.board ?? '',
      withcontrol?.layers ?? [],
    )
    return {
      gadget: withcontrol,
      layercachemap,
    }
  })
}

function flushdeferredgadget() {
  if (!ispresent(deferredgadget)) {
    return
  }
  const gadget = deferredgadget
  deferredgadget = undefined
  awaitingboardreveal = false
  commitgadgetdisplay(gadget)
}

type GADGET_DISPLAY_STATE = {
  gadget: GADGET_STATE
  layercachemap: Map<string, LAYER[]>
}

function maybedefergadgetdisplay(
  state: GADGET_DISPLAY_STATE,
  gadget: GADGET_STATE,
): { deferred: boolean; next?: GADGET_DISPLAY_STATE } {
  if (ismaybeblankgadgetstate(gadget)) {
    return { deferred: true }
  }
  const displayedboard = state.gadget?.board ?? ''
  const nextboard = gadget.board ?? ''
  const boardchanged = nextboard !== displayedboard
  if (!awaitingboardreveal || !boardchanged) {
    const withcontrol = attachcontroltogadget(gadget)
    const layercachemap = applylayercacheupdate(
      state.layercachemap,
      nextboard,
      withcontrol?.layers ?? [],
    )
    return {
      deferred: false,
      next: { gadget: withcontrol, layercachemap },
    }
  }

  const phase = useBoardFade.getState().phase
  if (phase === 'out') {
    deferredgadget = gadget
    return { deferred: true }
  }

  // Hold / in / idle after out: already at or past black -- reveal now.
  awaitingboardreveal = false
  deferredgadget = undefined
  const withcontrol = attachcontroltogadget(gadget)
  const layercachemap = applylayercacheupdate(
    state.layercachemap,
    nextboard,
    withcontrol?.layers ?? [],
  )
  return {
    deferred: false,
    next: { gadget: withcontrol, layercachemap },
  }
}

const gadgetclientdevice = createdevice('gadgetclient', [], (message) => {
  if (!gadgetclientdevice.session(message)) {
    return
  }

  const login = registerreadplayer()
  const display = registerreaddisplayplayer()
  const ishostfamily = hostfamilyisplayer(login, message.player)
  const isdisplay = message.player === display

  // FX / fade only for the painted display player
  if (
    message.target === 'bonk' ||
    message.target === 'zap' ||
    message.target === 'fadeout' ||
    message.target === 'fadein' ||
    message.target === 'gotofade'
  ) {
    if (!isdisplay) {
      return
    }
  } else if (!ishostfamily) {
    // paint/patch: accept host-family only (login + locals)
    return
  }

  switch (message.target) {
    case 'paint': {
      const pipe = ensureplayerpipe(message.player)
      const applyt0 = performance.now()
      const gadget = pipe.applyfullsync(message.data)
      const applyms = performance.now() - applyt0
      writeplayerfallback(message.player, gadget)
      recordgadgetapply(0, applyms, 0)
      maybeapplyscrollfocus(message.player, gadget)
      // Display may have changed in maybeapplyscrollfocus; only paint if still us.
      if (message.player !== registerreaddisplayplayer()) {
        return
      }
      gadgetjsonpipe = pipe
      fallback = readplayerfallback(message.player)
      useGadgetClient.setState((state) => {
        const result = maybedefergadgetdisplay(state, gadget)
        if (result.deferred || !ispresent(result.next)) {
          return state
        }
        return result.next
      })
      break
    }
    case 'bonk': {
      setcrtcurveamp(0.025, 0.125)
      break
    }
    case 'zap': {
      setglitchpulse()
      break
    }
    case 'fadeout': {
      startboardfadeout()
      break
    }
    case 'fadein': {
      startboardfadein()
      break
    }
    case 'gotofade': {
      awaitingboardreveal = true
      deferredgadget = undefined
      if (message.data === true) {
        markboardfaderesetorigin()
      }
      startboardfade({
        onoutcomplete: () => {
          flushdeferredgadget()
        },
      })
      break
    }
    case 'patch': {
      const pipe = ensureplayerpipe(message.player)
      if (pipe.isdesynced()) {
        return
      }
      const patch = decodepatchwire(message.data)
      const prior = readplayerfallback(message.player)
      const applyt0 = performance.now()
      const gadget = pipe.applyremote(prior, patch)
      const applyms = performance.now() - applyt0
      if (!ispresent(gadget)) {
        if (message.player === registerreaddisplayplayer()) {
          gadgetclientdevice.reply(message, 'desync')
        }
        return
      }
      writeplayerfallback(message.player, gadget)
      recordgadgetapply(0, applyms, patch.length)
      maybeapplyscrollfocus(message.player, gadget)
      if (message.player !== registerreaddisplayplayer()) {
        return
      }
      gadgetjsonpipe = pipe
      fallback = readplayerfallback(message.player)
      useGadgetClient.setState((state) => {
        const result = maybedefergadgetdisplay(state, gadget)
        if (result.deferred || !ispresent(result.next)) {
          return state
        }
        return {
          ...state,
          ...result.next,
        }
      })
      break
    }
  }
})

/** Test helper: clear fade deferral state between cases. */
export function resetgadgetclientboardfade() {
  awaitingboardreveal = false
  deferredgadget = undefined
  resetboardfade()
}
