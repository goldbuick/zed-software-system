import type { DataConnection } from 'peerjs'
import { apierror, apilog, apitoast, vmmediaqueueboard } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { mediaqueuebootstrap } from 'zss/feature/mediaqueue/bootstrap'
import {
  mediaqueueclearboardhelper,
  mediaqueueclearlistenstate,
  mediaqueuehasanybind,
  mediaqueuehelperconnected,
  mediaqueueislistening,
  mediaqueuereadboardsforhelper,
  mediaqueuereadboundboardids,
  mediaqueuereadboundboardlabel,
  mediaqueuereadhelperforboard,
  mediaqueuereadlistenplayer,
  mediaqueuesetboardhelper,
  mediaqueuesethelperconnected,
  mediaqueuesetlistenplayer,
} from 'zss/feature/mediaqueue/listenstate'
import {
  mediaqueueformatnowplayinglabel,
  mediaqueuesyncnowplayingboard,
} from 'zss/feature/mediaqueue/nowplayinglabel'
import {
  mediaqueueconnectifonboard,
  mediaqueuedisconnect,
  mediaqueueretryplayerconnect,
} from 'zss/feature/mediaqueue/playerconnect'
import {
  type MEDIAQUEUE_MESSAGE,
  MEDIAQUEUE_PROTOCOL,
  ismediaqueuemessage,
} from 'zss/feature/mediaqueue/protocol'
import {
  mediaqueueapplysnapshot,
  mediaqueueclearhelpersnapshot,
  mediaqueuecurrenturl,
  mediaqueuereadperplayerlimit,
} from 'zss/feature/mediaqueue/queue'
import {
  mediapipeconnopen,
  mediapiperegisterboundlistener,
  mediapiperegisterqueuelisteners,
  mediapipesend,
} from 'zss/feature/mediapipe/host'
import {
  ismediapipepeerid,
  type MEDIAPIPE_MESSAGE,
} from 'zss/feature/mediapipe/protocol'
import {
  mediapipereadboundpeerid,
  mediapipeisbound,
} from 'zss/feature/mediapipe/session'
import {
  netterminaldataconnect,
  netterminalregisterpeeropenhandler,
  readnetworkpeerid,
} from 'zss/feature/netterminal'
import { write } from 'zss/feature/writeui'
import { MAYBE, ispresent } from 'zss/mapping/types'

const HELPER_RECONNECT_MS = 1000

const helperconnections = new Map<string, DataConnection>()
let helperreconnecttimer: ReturnType<typeof setTimeout> | undefined

function usemediapipecontrol(peerid: string): boolean {
  const trimmed = peerid.trim()
  if (!trimmed || !ismediapipepeerid(trimmed)) {
    return false
  }
  return (
    mediapipeisbound() &&
    mediapipereadboundpeerid() === trimmed &&
    mediapipeconnopen()
  )
}

function tomediapipequeuemessage(
  message: MEDIAQUEUE_MESSAGE,
): MEDIAPIPE_MESSAGE | undefined {
  switch (message.type) {
    case 'mediaqueue:add':
      return {
        type: 'mediapipe:queue:add',
        url: message.url,
        player: message.player,
        name: message.name,
      }
    case 'mediaqueue:skip':
      return { type: 'mediapipe:queue:skip' }
    case 'mediaqueue:clear':
      return { type: 'mediapipe:queue:clear' }
    case 'mediaqueue:setlimit':
      return { type: 'mediapipe:queue:setlimit', limit: message.limit }
    case 'mediaqueue:approve':
      return { type: 'mediapipe:queue:approve', index: message.index }
    case 'mediaqueue:reject':
      return { type: 'mediapipe:queue:reject', index: message.index }
    case 'mediaqueue:requestcall':
      return { type: 'mediapipe:queue:requestcall' }
    default:
      return undefined
  }
}

function sendtohelper(peerid: string, message: MEDIAQUEUE_MESSAGE) {
  const trimmed = peerid.trim()
  if (usemediapipecontrol(trimmed)) {
    const mapped = tomediapipequeuemessage(message)
    if (mapped) {
      mediapipesend(mapped)
    }
    return
  }
  const conn = helperconnections.get(trimmed)
  if (!ispresent(conn) || !conn.open) {
    return
  }
  void conn.send(message)
}

function helperdatalinkup(peerid: string): boolean {
  const trimmed = peerid.trim()
  if (!trimmed) {
    return false
  }
  if (usemediapipecontrol(trimmed)) {
    return true
  }
  if (ismediapipepeerid(trimmed) && mediapipeisbound()) {
    return (
      mediapipereadboundpeerid() === trimmed &&
      mediaqueuehelperconnected(trimmed) &&
      mediapipeconnopen()
    )
  }
  const conn = helperconnections.get(trimmed)
  return mediaqueuehelperconnected(trimmed) && ispresent(conn) && conn.open
}

export function mediaqueuehelperdatalinkup(peerid?: string): boolean {
  const trimmed = (peerid ?? '').trim()
  if (trimmed) {
    return helperdatalinkup(trimmed)
  }
  for (const peer of helperconnections.keys()) {
    if (helperdatalinkup(peer)) {
      return true
    }
  }
  return false
}

export function mediaqueuesendtohelper(
  message: MEDIAQUEUE_MESSAGE,
  peerid: string,
): boolean {
  const trimmed = peerid.trim()
  if (!trimmed || !helperdatalinkup(trimmed)) {
    return false
  }
  sendtohelper(trimmed, message)
  return true
}

function wiremediapipelisteners() {
  mediapiperegisterqueuelisteners({
    onsnapshot: (msg) => {
      const peerid = mediapipereadboundpeerid()
      if (!peerid) {
        return
      }
      handlehelperdata(peerid, {
        type: 'mediaqueue:queuesnapshot',
        urls: msg.urls,
        names: msg.names,
        titles: msg.titles,
        submittedats: msg.submittedats,
        index: msg.index,
        limit: msg.limit,
        pendingurls: msg.pendingurls,
        pendingnames: msg.pendingnames,
        pendingtitles: msg.pendingtitles,
        pendingdurations: msg.pendingdurations,
        playedurls: msg.playedurls,
        playednames: msg.playednames,
        playedtitles: msg.playedtitles,
        playedsubmittedats: msg.playedsubmittedats,
      })
    },
    onstatus: (msg) => {
      const peerid = mediapipereadboundpeerid()
      if (!peerid) {
        return
      }
      handlehelperdata(peerid, {
        type: 'mediaqueue:status',
        status: msg.status,
        detail: msg.detail,
        player: msg.player,
      })
    },
  })
  mediapiperegisterboundlistener({
    onbound: (peerid) => {
      mediaqueuesethelperconnected(peerid, true)
      if (mediaqueuereadboardsforhelper(peerid).length > 0) {
        mediaqueuerequesthelpercall(peerid)
        mediaqueueretryplayerconnect()
      }
    },
    onclose: () => {
      const peerid = mediapipereadboundpeerid()
      if (peerid) {
        mediaqueuesethelperconnected(peerid, false)
      }
    },
  })
}

wiremediapipelisteners()

function mediaqueuerequesthelpercall(peerid: string) {
  sendtohelper(peerid, { type: 'mediaqueue:requestcall' })
}

function mediaqueuestatusdetail(detail?: string): string {
  if (!detail) {
    return ''
  }
  const trimmed = detail.trim()
  if (!trimmed) {
    return ''
  }
  if (trimmed.includes('://')) {
    return ` ${trimmed}`
  }
  const slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  if (slash >= 0) {
    return ` ${trimmed.slice(slash + 1)}`
  }
  return ` ${trimmed}`
}

function syncboardhelperlayer(
  player: string,
  boardid: string,
  helperpeerid: string | undefined,
) {
  vmmediaqueueboard(SOFTWARE, player, boardid, helperpeerid)
}

function mediaqueuesyncnowplayingforhelper(peerid: string, detail?: string) {
  const player = mediaqueuereadlistenplayer()
  const boards = mediaqueuereadboardsforhelper(peerid)
  if (!player || boards.length === 0) {
    return
  }
  const label = mediaqueueformatnowplayinglabel(
    detail,
    mediaqueuecurrenturl(peerid),
  )
  if (!label) {
    return
  }
  for (let i = 0; i < boards.length; ++i) {
    mediaqueuesyncnowplayingboard(player, boards[i], label)
  }
}

function mediaqueueclearnowplayingforhelper(peerid: string) {
  const player = mediaqueuereadlistenplayer()
  const boards = mediaqueuereadboardsforhelper(peerid)
  if (!player || boards.length === 0) {
    return
  }
  for (let i = 0; i < boards.length; ++i) {
    mediaqueuesyncnowplayingboard(player, boards[i], undefined)
  }
}

function mediaqueuecopynowplayingtoboard(
  player: string,
  peerid: string,
  boardid: string,
) {
  const label = mediaqueueformatnowplayinglabel(
    undefined,
    mediaqueuecurrenturl(peerid),
  )
  if (!label) {
    return
  }
  mediaqueuesyncnowplayingboard(player, boardid, label)
}

function mediaqueueapplynowplayingstatus(
  peerid: string,
  status: string,
  detail?: string,
) {
  if (status === 'buffering' || status === 'playing') {
    mediaqueuesyncnowplayingforhelper(peerid, detail)
    return
  }
  if (
    status === 'playback-ended' ||
    status === 'download-failed' ||
    status === 'playback-failed' ||
    status === 'call-stopped' ||
    status === 'queue-cleared'
  ) {
    mediaqueueclearnowplayingforhelper(peerid)
  }
}

function toastlistenplayer(ok: boolean, text: string) {
  const player = mediaqueuereadlistenplayer()
  if (!player) {
    return
  }
  if (ok) {
    write(SOFTWARE, player, text)
    return
  }
  apierror(SOFTWARE, player, 'media', text)
}

function handlequeuestatus(
  peerid: string,
  status: string,
  detail?: string,
  submitter?: string,
) {
  const toastplayer =
    String(submitter ?? '').trim() || mediaqueuereadlistenplayer()
  if (status === 'queue-added') {
    if (toastplayer) {
      apitoast(SOFTWARE, toastplayer, `media added: ${detail ?? ''}`.trim())
    }
    return
  }
  if (status === 'queue-skipped') {
    toastlistenplayer(true, 'queue skipped to next')
    return
  }
  if (status === 'queue-cleared') {
    toastlistenplayer(true, 'queue cleared')
    return
  }
  if (status === 'queue-limit') {
    const limit =
      (detail ?? '').trim() || String(mediaqueuereadperplayerlimit(peerid))
    toastlistenplayer(true, `queue limit: ${limit} per player`)
    return
  }
  if (status === 'queue-error') {
    if (!toastplayer) {
      return
    }
    if (detail === 'duplicate') {
      apitoast(SOFTWARE, toastplayer, 'URL already in queue')
      return
    }
    if (detail === 'limit') {
      apitoast(
        SOFTWARE,
        toastplayer,
        `queue limit (${mediaqueuereadperplayerlimit(peerid)} per player)`,
      )
      return
    }
    apitoast(SOFTWARE, toastplayer, 'usage: #watch <url>')
    return
  }
  if (status === 'queue-pending') {
    if (toastplayer) {
      apitoast(SOFTWARE, toastplayer, `needs approval: ${detail ?? ''}`.trim())
    }
    return
  }
  if (status === 'queue-playlist') {
    toastlistenplayer(true, `playlist: ${detail ?? ''}`.trim())
    return
  }
  if (status === 'queue-unplayable') {
    toastlistenplayer(false, `cannot play: ${detail ?? ''}`.trim())
    return
  }
  if (status === 'queue-approved') {
    toastlistenplayer(true, `approved: ${detail ?? ''}`.trim())
    return
  }
  if (status === 'queue-rejected') {
    toastlistenplayer(true, `rejected: ${detail ?? ''}`.trim())
  }
}

function handlehelperdata(peerid: string, data: unknown) {
  if (!ismediaqueuemessage(data)) {
    return
  }
  switch (data.type) {
    case 'mediaqueue:hello':
      if (data.role === 'helper' && mediaqueuereadlistenplayer()) {
        apilog(
          SOFTWARE,
          mediaqueuereadlistenplayer(),
          `media connected (${data.peerid})`,
        )
        mediaqueuerequesthelpercall(peerid)
      }
      break
    case 'mediaqueue:queuesnapshot':
      mediaqueueapplysnapshot(
        {
          urls: data.urls,
          names: data.names,
          titles: data.titles,
          submittedats: data.submittedats,
          index: data.index,
          limit: data.limit,
          pendingurls: data.pendingurls,
          pendingnames: data.pendingnames,
          pendingtitles: data.pendingtitles,
          pendingdurations: data.pendingdurations,
          playedurls: data.playedurls,
          playednames: data.playednames,
          playedtitles: data.playedtitles,
          playedsubmittedats: data.playedsubmittedats,
        },
        peerid,
      )
      if (!mediaqueuecurrenturl(peerid)) {
        mediaqueueclearnowplayingforhelper(peerid)
      }
      break
    case 'mediaqueue:status': {
      const listenplayer = mediaqueuereadlistenplayer()
      const submitter = String(data.player ?? '').trim()
      const queueoutcome =
        data.status === 'queue-added' ||
        data.status === 'queue-pending' ||
        data.status === 'queue-error' ||
        data.status === 'queue-unplayable' ||
        data.status === 'queue-playlist'
      if (listenplayer || (queueoutcome && submitter)) {
        const detail = mediaqueuestatusdetail(data.detail)
        const player = listenplayer || submitter
        if (listenplayer) {
          mediaqueueapplynowplayingstatus(peerid, data.status, data.detail)
        }
        handlequeuestatus(peerid, data.status, data.detail, submitter)
        if (listenplayer) {
          if (data.status === 'download-failed') {
            apierror(SOFTWARE, player, 'media', `download failed${detail}`)
          } else if (data.status === 'playback-failed') {
            apierror(SOFTWARE, player, 'media', `playback failed${detail}`)
          } else if (data.status === 'playing') {
            mediaqueueretryplayerconnect()
          }
        }
      }
      break
    }
    default:
      break
  }
}

function clearhelperreconnecttimer() {
  if (ispresent(helperreconnecttimer)) {
    clearTimeout(helperreconnecttimer)
    helperreconnecttimer = undefined
  }
}

function closehelperconnection(peerid: string) {
  const trimmed = peerid.trim()
  if (!trimmed) {
    return
  }
  // Session #media DataConnection stays open; board unattach only clears local flags.
  if (ismediapipepeerid(trimmed) && mediapipereadboundpeerid() === trimmed) {
    mediaqueuesethelperconnected(trimmed, false)
    mediaqueueclearhelpersnapshot(trimmed)
    return
  }
  const conn = helperconnections.get(trimmed)
  helperconnections.delete(trimmed)
  mediaqueuesethelperconnected(trimmed, false)
  mediaqueueclearhelpersnapshot(trimmed)
  if (ispresent(conn)) {
    try {
      conn.close()
    } catch {
      // ignore
    }
  }
}

function mediaqueuereconnecthelpers() {
  if (!mediaqueueislistening()) {
    return
  }
  const peers = new Set<string>()
  const bound = mediaqueuereadboundboardids()
  for (let i = 0; i < bound.length; ++i) {
    const helper = mediaqueuereadhelperforboard(bound[i])
    if (helper) {
      peers.add(helper)
    }
  }
  for (const helper of peers) {
    if (helperdatalinkup(helper)) {
      continue
    }
    if (ismediapipepeerid(helper)) {
      ensurehelperconnection(helper)
      continue
    }
    const conn = netterminaldataconnect(helper)
    if (ispresent(conn)) {
      wirehelperconnection(conn, helper)
    }
  }
}

function schedulehelperreconnect() {
  if (!mediaqueueislistening()) {
    return
  }
  if (ispresent(helperreconnecttimer)) {
    return
  }
  helperreconnecttimer = setTimeout(() => {
    helperreconnecttimer = undefined
    mediaqueuereconnecthelpers()
  }, HELPER_RECONNECT_MS)
}

function wirehelperconnection(conn: DataConnection, peerid: string) {
  const trimmed = peerid.trim()
  if (!trimmed) {
    return
  }
  const previous = helperconnections.get(trimmed)
  helperconnections.set(trimmed, conn)
  mediaqueuesethelperconnected(trimmed, conn.open)
  if (ispresent(previous) && previous !== conn) {
    try {
      previous.close()
    } catch {
      // ignore
    }
  }
  conn.on('data', (data: unknown) => {
    handlehelperdata(trimmed, data)
  })
  conn.on('open', () => {
    if (helperconnections.get(trimmed) !== conn) {
      return
    }
    clearhelperreconnecttimer()
    mediaqueuesethelperconnected(trimmed, true)
    sendtohelper(trimmed, {
      type: 'mediaqueue:hello',
      protocol: MEDIAQUEUE_PROTOCOL,
      role: 'cafe',
      peerid: readnetworkpeerid() ?? '',
    })
    mediaqueuerequesthelpercall(trimmed)
  })
  conn.on('close', () => {
    if (helperconnections.get(trimmed) === conn) {
      helperconnections.delete(trimmed)
      mediaqueuesethelperconnected(trimmed, false)
      if (mediaqueuereadboardsforhelper(trimmed).length > 0) {
        schedulehelperreconnect()
      }
    }
  })
  conn.on('error', () => {
    if (helperconnections.get(trimmed) === conn) {
      helperconnections.delete(trimmed)
      mediaqueuesethelperconnected(trimmed, false)
      if (mediaqueuereadboardsforhelper(trimmed).length > 0) {
        schedulehelperreconnect()
      }
    }
  })
}

function ensurehelperconnection(peerid: string): MAYBE<DataConnection> {
  const trimmed = peerid.trim()
  if (!trimmed) {
    return undefined
  }
  if (ismediapipepeerid(trimmed)) {
    if (
      mediapipeisbound() &&
      mediapipereadboundpeerid() === trimmed &&
      mediapipeconnopen()
    ) {
      mediaqueuesethelperconnected(trimmed, true)
      mediaqueuerequesthelpercall(trimmed)
      return undefined
    }
    return undefined
  }
  if (helperdatalinkup(trimmed)) {
    return helperconnections.get(trimmed)
  }
  const conn = netterminaldataconnect(trimmed)
  if (ispresent(conn)) {
    wirehelperconnection(conn, trimmed)
  }
  return conn
}

netterminalregisterpeeropenhandler(() => {
  mediaqueuereconnecthelpers()
})

function openorreusehelper(
  player: string,
  peerid: string,
  boardid: string,
  boardname: string,
  replaced: boolean,
): void {
  syncboardhelperlayer(player, boardid, peerid)
  const boundcount = mediaqueuereadboardsforhelper(peerid).length
  const label = boardname || boardid
  if (replaced) {
    apilog(
      SOFTWARE,
      player,
      `media replaced helper ${peerid} on board ${label}`,
    )
  } else if (boundcount > 1) {
    apilog(
      SOFTWARE,
      player,
      `media bound to helper ${peerid} on board ${label} (${boundcount} boards)`,
    )
  } else {
    apilog(
      SOFTWARE,
      player,
      `media bound to helper ${peerid} on board ${label}`,
    )
  }
  if (helperdatalinkup(peerid)) {
    mediaqueuecopynowplayingtoboard(player, peerid, boardid)
    mediaqueueconnectifonboard(peerid, boardid)
    return
  }
  if (ismediapipepeerid(peerid)) {
    if (!mediapipeisbound() || mediapipereadboundpeerid() !== peerid) {
      apierror(
        SOFTWARE,
        player,
        'queue',
        'use #media <peerid> first to bind mediapipe',
      )
      mediaqueueclearboardhelper(boardid)
      syncboardhelperlayer(player, boardid, undefined)
      if (!mediaqueuehasanybind()) {
        mediaqueueclearlistenstate()
      }
      return
    }
    apilog(SOFTWARE, player, 'waiting for mediapipe DataConnection')
    ensurehelperconnection(peerid)
    if (helperdatalinkup(peerid)) {
      mediaqueueconnectifonboard(peerid, boardid)
    }
    return
  }
  apilog(
    SOFTWARE,
    player,
    'waiting for Media Queue app to accept the connection',
  )
  const conn = ensurehelperconnection(peerid)
  if (ispresent(conn)) {
    mediaqueueconnectifonboard(peerid, boardid)
  } else {
    apierror(SOFTWARE, player, 'media', 'could not open helper data connection')
    mediaqueueclearboardhelper(boardid)
    syncboardhelperlayer(player, boardid, undefined)
    if (!mediaqueuehasanybind()) {
      mediaqueueclearlistenstate()
    }
  }
}

/**
 * Bind a desktop helper Peer id to a board. Same helper may bind many boards;
 * a different helper replaces that board only. Multiple helpers can stay open.
 */
export function mediaqueuelisten(
  player: string,
  peerid: string,
  boardid: string,
  boardname?: string,
): void {
  mediaqueuebootstrap()
  const trimmed = peerid.trim()
  if (!trimmed) {
    apierror(
      SOFTWARE,
      player,
      'queue',
      'use #media <peerid> first to bind mediapipe',
    )
    return
  }
  if (!ismediapipepeerid(trimmed)) {
    apierror(
      SOFTWARE,
      player,
      'queue',
      'use #media <mp_peerid> first; board TV uses the bound mediapipe peer',
    )
    return
  }

  const boundboardid = boardid.trim()
  if (!boundboardid) {
    apierror(
      SOFTWARE,
      player,
      'media',
      'need an active player on a board to bind media',
    )
    return
  }

  mediaqueuesetlistenplayer(player)
  const previous = mediaqueuereadhelperforboard(boundboardid)
  const label = boardname ?? boundboardid

  if (previous === trimmed) {
    if (helperdatalinkup(trimmed)) {
      apilog(
        SOFTWARE,
        player,
        `media already listening to helper ${trimmed} on board ${label}`,
      )
      return
    }
    apilog(
      SOFTWARE,
      player,
      `media reconnecting to helper ${trimmed} on board ${label}`,
    )
    openorreusehelper(player, trimmed, boundboardid, label, false)
    return
  }

  if (previous && previous !== trimmed) {
    mediaqueuesetboardhelper(boundboardid, trimmed)
    mediaqueuesyncnowplayingboard(player, boundboardid, undefined)
    if (mediaqueuereadboardsforhelper(previous).length === 0) {
      mediaqueueclearnowplayingforhelper(previous)
      closehelperconnection(previous)
    }
    openorreusehelper(player, trimmed, boundboardid, label, true)
    return
  }

  mediaqueuesetboardhelper(boundboardid, trimmed)
  openorreusehelper(player, trimmed, boundboardid, label, false)
}

/**
 * Unbind the given board. When it was the last bound board, tear down helpers
 * and the local MediaConnection.
 */
export function mediaqueuestop(player: string, boardid: string): void {
  mediaqueuesetlistenplayer(player)
  const boundboardid = boardid.trim()
  if (!boundboardid) {
    apierror(SOFTWARE, player, 'media', 'need an active board to stop')
    return
  }
  const helper = mediaqueueclearboardhelper(boundboardid)
  syncboardhelperlayer(player, boundboardid, undefined)
  mediaqueuesyncnowplayingboard(player, boundboardid, undefined)
  mediaqueuedisconnect()

  if (helper && mediaqueuereadboardsforhelper(helper).length === 0) {
    closehelperconnection(helper)
  }

  if (!mediaqueuehasanybind()) {
    clearhelperreconnecttimer()
    for (const peer of Array.from(helperconnections.keys())) {
      closehelperconnection(peer)
    }
    mediaqueueclearlistenstate()
    apilog(SOFTWARE, player, 'media stopped')
    return
  }

  apilog(
    SOFTWARE,
    player,
    `media unbound from board ${mediaqueuereadboundboardlabel(boundboardid)}`,
  )
}
