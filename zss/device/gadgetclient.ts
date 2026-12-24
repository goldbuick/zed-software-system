import { createdevice } from 'zss/device'
import { apitoast, vmgadgetdesync } from 'zss/device/api'
import { displayplayertoastlabel } from 'zss/device/displayplayertoast'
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
import { type GADGET_STATE, attachcontroltogadget } from 'zss/gadget/data/types'
import {
  type CACHED_BOARD_LAYERS,
  applylayercacheupdate,
  emptygadgetstate,
  ismaybeblankgadgetstate,
  useGadgetClient,
} from 'zss/gadget/data/zustandstores'
import {
  markboardfaderesetorigin,
  resetboardfade,
  startboardcoverin,
  startboardcoverout,
  startboardfade,
  useBoardFade,
} from 'zss/gadget/fx/boardfade'
import { setcrtcurveamp } from 'zss/gadget/fx/crtanim'
import { setglitchpulse } from 'zss/gadget/fx/glitchpulse'
import { resetscreenflash, startscreenflash } from 'zss/gadget/fx/screenflash'
import {
  resetscreenshake,
  startscreenshake,
  togglescreenrumble,
} from 'zss/gadget/fx/screenshake'
import { deepcopy, ispresent } from 'zss/mapping/types'
import { recordgadgetapply } from 'zss/perf/renderupdatestats'

type GADGET_PIPE = ReturnType<typeof createjsonpipe<GADGET_STATE>>

const playerpipes = new Map<string, GADGET_PIPE>()
const playerfallbacks = new Map<string, GADGET_STATE>()

let gadgetjsonpipe = createjsonpipe<GADGET_STATE>(
  {} as GADGET_STATE,
  () => true,
)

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
  notifyfallbacklisteners()
}

function commitlayercachefromgadget(gadget: GADGET_STATE) {
  if (ismaybeblankgadgetstate(gadget)) {
    return
  }
  const withcontrol = attachcontroltogadget(gadget)
  useGadgetClient.setState((state) => ({
    layercachemap: applylayercacheupdate(
      state.layercachemap,
      withcontrol.board ?? '',
      withcontrol.layers ?? [],
      withcontrol.over ?? [],
    ),
  }))
}

/** While true, board-changing paint/patch is held off the display until black. */
let awaitingboardreveal = false
let deferredgadget: GADGET_STATE | undefined

/** After display id changed (already written): clear pipe and request paint. */
export function afterdisplayplayerchanged(player: string, toast = false) {
  resetgadgetclientdisplaypipe()
  vmgadgetdesync(SOFTWARE, player)
  if (toast) {
    apitoast(
      SOFTWARE,
      registerreadplayer(),
      `view ${displayplayertoastlabel(player)}`,
    )
  }
}

/** Sidebar lines for a host-family player (from last paint/patch). */
export function readgadgetclientplayersidebar(player: string) {
  return readplayerfallback(player).sidebar ?? []
}

/** Full gadget fallback for a host-family player (FPV split panes). */
export function readgadgetclientplayergadget(player: string): GADGET_STATE {
  return readplayerfallback(player)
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
      withcontrol?.over ?? [],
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
  layercachemap: Map<string, CACHED_BOARD_LAYERS>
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
      withcontrol?.over ?? [],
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
    withcontrol?.over ?? [],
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
    message.target === 'wipeout' ||
    message.target === 'wipein' ||
    message.target === 'irisout' ||
    message.target === 'irisin' ||
    message.target === 'shake' ||
    message.target === 'flash' ||
    message.target === 'rumble' ||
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
        commitlayercachefromgadget(gadget)
        return
      }
      gadgetjsonpipe = pipe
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
      startboardcoverout('fade')
      break
    }
    case 'fadein': {
      startboardcoverin('fade')
      break
    }
    case 'wipeout': {
      startboardcoverout('wipe')
      break
    }
    case 'wipein': {
      startboardcoverin('wipe')
      break
    }
    case 'irisout': {
      startboardcoverout('iris')
      break
    }
    case 'irisin': {
      startboardcoverin('iris')
      break
    }
    case 'shake': {
      startscreenshake()
      break
    }
    case 'flash': {
      startscreenflash()
      break
    }
    case 'rumble': {
      togglescreenrumble()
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
        gadgetclientdevice.reply(message, 'desync')
        return
      }
      const patch = decodepatchwire(message.data)
      const prior = readplayerfallback(message.player)
      const applyt0 = performance.now()
      const gadget = pipe.applyremote(prior, patch)
      const applyms = performance.now() - applyt0
      if (!ispresent(gadget)) {
        gadgetclientdevice.reply(message, 'desync')
        return
      }
      writeplayerfallback(message.player, gadget)
      recordgadgetapply(0, applyms, patch.length)
      maybeapplyscrollfocus(message.player, gadget)
      if (message.player !== registerreaddisplayplayer()) {
        commitlayercachefromgadget(gadget)
        return
      }
      gadgetjsonpipe = pipe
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
  resetscreenshake()
  resetscreenflash()
}
