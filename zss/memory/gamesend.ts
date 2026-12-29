import { CHIP } from 'zss/chip'
import { apilog } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { pttoindex } from 'zss/mapping/2d'
import { createsid, ispid } from 'zss/mapping/guid'
import { MAYBE, ispresent } from 'zss/mapping/types'
import { maptostring } from 'zss/mapping/value'
import { ispt } from 'zss/words/dir'
import { READ_CONTEXT } from 'zss/words/reader'
import { SEND_META } from 'zss/words/send'
import { NAME, PT, WORD } from 'zss/words/types'

import { READ_LAYER, memorylistelement, memoryreadelement } from './boardaccess'
import { memoryelementdrawreadid } from './boarddrawtickqueue'
import { memoryboardelementisobject } from './boardelement'
import { memorysafedeleteelement } from './boardlifecycle'
import { memoryreadelementkind, memoryreadelementstat } from './boards'
import { memorycodehaslabel } from './codehaslabel'
import {
  memorybootobjectchip,
  memorychipispresent,
  memorymessagechip,
  memorytickonce,
} from './runtime'
import { memoryreadmainbook } from './session'
import { BOARD, BOARD_ELEMENT, BOARD_WIDTH } from './types'

// Game Message Functions

function playerpartyinteraction(
  fromelement: BOARD_ELEMENT,
  toelement: BOARD_ELEMENT,
) {
  const fromelementisplayer = ispid(fromelement.id)
  const fromelementisobjectorscroll =
    fromelement.kind === 'object' || fromelement.kind === 'scroll'

  const toelementisplayer = ispid(toelement.id)
  const toelementisobjectorscroll =
    toelement.kind === 'object' || toelement.kind === 'scroll'

  const frompartyisplayer = ispid(fromelement.party) || fromelementisplayer
  const topartyisplayer = ispid(toelement.party) || toelementisplayer

  let fromelementplayer = ''
  if (fromelementisplayer && fromelement.party) {
    fromelementplayer = fromelement.party
  }
  if (fromelementisplayer) {
    fromelementplayer = fromelement.id ?? ''
  }

  const sameparty =
    frompartyisplayer === topartyisplayer &&
    !toelementisobjectorscroll &&
    !fromelementisobjectorscroll

  return { sameparty, fromelementplayer }
}

export function memorysendtoboards(
  player: string,
  target: string | PT,
  label: string,
  boards: BOARD[],
) {
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return
  }

  function sendtoelements(elements: BOARD_ELEMENT[]) {
    for (let i = 0; i < elements.length; ++i) {
      const element = elements[i]
      if (ispresent(element.id)) {
        memorymessagechip({
          id: createsid(),
          session: SOFTWARE.session(),
          player,
          sender: player,
          target: `${element.id}:${label}`,
          data: undefined,
        })
      }
    }
  }

  if (ispt(target)) {
    for (let b = 0; b < boards.length; ++b) {
      const board = boards[b]
      const element = memoryreadelement(board, target, READ_LAYER.ANY)
      if (ispresent(element)) {
        sendtoelements([element])
      }
    }
    return
  }

  for (let b = 0; b < boards.length; ++b) {
    const board = boards[b]

    // the intent here is to gather a list of target chip ids
    const ltarget = NAME(target)
    switch (ltarget) {
      case 'all':
      case 'self':
      case 'others': {
        sendtoelements(Object.values(board.objects))
        break
      }
      default: {
        // check named elements first
        sendtoelements(memorylistelement(board, { ids: [target] }))
        break
      }
    }
  }
}

function memorytouchtickelement(
  board: MAYBE<BOARD>,
  element: BOARD_ELEMENT,
  withlabel: string,
  senderidorindex: string,
  withplayer: string,
) {
  memoryreadelementkind(element)
  const code = `${element.kinddata?.code ?? ''}\n${element.code ?? ''}`
  if (!code.trim() || !memorycodehaslabel(code, withlabel)) {
    return
  }
  const chipid = `${memoryelementdrawreadid(element)}_touch`
  memorytickonce(READ_CONTEXT.book, board, element, code, chipid, withlabel, {
    sender: senderidorindex,
    player: withplayer,
  })
}

/** Join `#send` trailing words into chip `arg`. Empty args leave `arg` unchanged. */
function memorysendargdata(args: WORD[]): MAYBE<string> {
  if (args.length === 0) {
    return undefined
  }
  return args.map((word) => maptostring(word)).join(' ')
}

export function memorysendtoelement(
  fromelement: MAYBE<BOARD_ELEMENT>,
  toelement: BOARD_ELEMENT,
  label: string,
  board: MAYBE<BOARD> = READ_CONTEXT.board,
  data?: unknown,
) {
  if (!ispresent(board) || !ispresent(fromelement)) {
    return
  }

  const isfromplayer = ispid(fromelement.id)
  const istoplayer = ispid(toelement.id)

  let withlabel = label
  // if a player is sending a message, dest elements get aggro if they are not a player
  let withplayer = isfromplayer && !istoplayer ? (fromelement.id ?? '') : ''

  switch (label) {
    case 'shot': {
      const { sameparty, fromelementplayer } = playerpartyinteraction(
        fromelement,
        toelement,
      )
      const playerbulletatplayer =
        ispid(fromelement.party ?? fromelement.id) && istoplayer
      if (
        (sameparty || playerbulletatplayer) &&
        memoryboardelementisobject(toelement)
      ) {
        withlabel = 'partyshot'
      } else {
        withplayer = fromelementplayer
      }
      // Player #shoot stamps party with the shooter id. The bullet is the sender,
      // so copy that id into focus when the target is not itself a player.
      if (!withplayer && !istoplayer && ispid(fromelement.party)) {
        withplayer = fromelement.party
      }
      break
    }
    case 'touch': {
      const { sameparty, fromelementplayer } = playerpartyinteraction(
        fromelement,
        toelement,
      )
      if (sameparty) {
        withlabel = 'partytouch'
      } else {
        withplayer = fromelementplayer
      }
      break
    }
  }

  // delete breakable elements if shot
  if (withlabel === 'shot' && memoryreadelementstat(toelement, 'breakable')) {
    memorysafedeleteelement(board, toelement, READ_CONTEXT.timestamp)
  }

  let senderidorindex = ''
  if (ispresent(fromelement?.id)) {
    senderidorindex = fromelement.id
  } else {
    senderidorindex = `${pttoindex(
      { x: fromelement.x ?? 0, y: fromelement.y ?? 0 },
      BOARD_WIDTH,
    )}`
  }

  const isterraintouch = withlabel === 'touch' || withlabel === 'partytouch'
  // @isitem objects (keys/doors): sync once-shot so #die clears before place recheck
  if (
    isterraintouch &&
    ispresent(toelement?.id) &&
    !!memoryreadelementstat(toelement, 'item') &&
    ispresent(READ_CONTEXT.book)
  ) {
    memorytouchtickelement(
      board,
      toelement,
      withlabel,
      senderidorindex,
      withplayer,
    )
    return
  }

  // send message to object chips
  if (ispresent(toelement?.id)) {
    if (!memorychipispresent(toelement.id)) {
      memorybootobjectchip(toelement)
    }
    memorymessagechip({
      id: createsid(),
      session: SOFTWARE.session(),
      player: withplayer,
      sender: senderidorindex,
      target: `${toelement.id}:${withlabel}`,
      data,
    })
    return
  }

  // Terrain has no persistent chip id: sync once-shot for bump :touch only
  if (
    !isterraintouch ||
    !ispresent(READ_CONTEXT.book) ||
    !ispresent(toelement.x) ||
    !ispresent(toelement.y)
  ) {
    return
  }
  memorytouchtickelement(
    board,
    toelement,
    withlabel,
    senderidorindex,
    withplayer,
  )
}

export function memorysendtoelements(
  chip: CHIP,
  fromelement: MAYBE<BOARD_ELEMENT>,
  send: SEND_META,
) {
  if (ispresent(send.targetname)) {
    const objectids = Object.keys(READ_CONTEXT.board?.objects ?? {})
    const data = memorysendargdata(send.args)

    switch (send.targetname) {
      case 'all':
        for (let i = 0; i < objectids.length; ++i) {
          const id = objectids[i]
          const object = memoryreadelement(
            READ_CONTEXT.board,
            id,
            READ_LAYER.OBJECT,
          )
          if (ispresent(object)) {
            memorysendtoelement(
              fromelement,
              object,
              send.label,
              READ_CONTEXT.board,
              data,
            )
          }
        }
        break
      case 'others':
        for (let i = 0; i < objectids.length; ++i) {
          const id = objectids[i]
          const object = memoryreadelement(
            READ_CONTEXT.board,
            id,
            READ_LAYER.OBJECT,
          )
          if (id !== chip.id() && ispresent(object)) {
            memorysendtoelement(
              fromelement,
              object,
              send.label,
              READ_CONTEXT.board,
              data,
            )
          }
        }
        break
      case 'sender': {
        // sender info
        const sender = memoryreadelement(
          READ_CONTEXT.board,
          READ_CONTEXT.element?.sender ?? '',
          READ_LAYER.ANY,
        )
        if (ispresent(sender) && memoryboardelementisobject(sender)) {
          memorysendtoelement(
            fromelement,
            sender,
            send.label,
            READ_CONTEXT.board,
            data,
          )
        }
        break
      }
      case 'self':
        // Terrain once-shots have no persistent object chip to message
        if (
          ispresent(READ_CONTEXT.element) &&
          !memoryboardelementisobject(READ_CONTEXT.element)
        ) {
          chip.set('didfail', 1)
          apilog(
            SOFTWARE,
            READ_CONTEXT.elementfocus,
            'send self needs an object',
          )
          break
        }
        // check if we are sending shot / bombed to a breakable
        if (READ_CONTEXT.elementid !== chip.id()) {
          // detect messages from run & runwith
          chip.send(
            READ_CONTEXT.elementfocus,
            READ_CONTEXT.elementid,
            send.label,
            data,
          )
        } else if (ispresent(READ_CONTEXT.element)) {
          memorysendtoelement(
            fromelement,
            READ_CONTEXT.element,
            send.label,
            READ_CONTEXT.board,
            data,
          )
        }
        break
      default: {
        // target named elements
        const elements = memorylistelement(READ_CONTEXT.board, {
          ids: [send.targetname],
        })
        for (let i = 0; i < elements.length; ++i) {
          const element = elements[i]
          if (ispresent(element)) {
            memorysendtoelement(
              fromelement,
              element,
              send.label,
              READ_CONTEXT.board,
              data,
            )
          }
        }
        break
      }
    }
  } else if (ispresent(send.targetdir)) {
    const pts =
      send.targetdir.targets.length > 0
        ? send.targetdir.targets
        : [send.targetdir.destpt]
    const data = memorysendargdata(send.args)
    for (let i = 0; i < pts.length; ++i) {
      const pt = pts[i]
      if (!ispt(pt)) {
        continue
      }
      memorysendtolabelatpt(fromelement, pt, send.label, data)
    }
  }
}

/** Directional #send at a cell. Label shot hits object and terrain layers. */
function memorysendtolabelatpt(
  fromelement: MAYBE<BOARD_ELEMENT>,
  pt: PT,
  label: string,
  data?: unknown,
) {
  const board = READ_CONTEXT.board
  if (NAME(label) === 'shot') {
    const object = memoryreadelement(board, pt, READ_LAYER.OBJECT)
    if (ispresent(object)) {
      memorysendtoelement(fromelement, object, label, board, data)
    }
    const terrain = memoryreadelement(board, pt, READ_LAYER.TERRAIN)
    if (ispresent(terrain)) {
      // Ensure x/y for softdelete / sender index when terrain lacks them
      if (!ispresent(terrain.x)) {
        terrain.x = pt.x
      }
      if (!ispresent(terrain.y)) {
        terrain.y = pt.y
      }
      memorysendtoelement(fromelement, terrain, label, board, data)
    }
    return
  }
  const element = memoryreadelement(board, pt, READ_LAYER.ANY)
  if (ispresent(element)) {
    memorysendtoelement(fromelement, element, label, board, data)
  }
}
