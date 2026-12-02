import {
  registereditoropen,
  vmclearscroll,
  vmcodeaddress,
} from 'zss/device/api'
import { modemwriteinitstring } from 'zss/device/modem'
import { SOFTWARE } from 'zss/device/session'
import { MAYBE, isnumber, ispresent, isstring } from 'zss/mapping/types'
import { READ_LAYER, memoryreadelement } from 'zss/memory/boardaccess'
import { memoryreadcodepage } from 'zss/memory/bookoperations'
import {
  memoryreadcodepagedata,
  memoryreadcodepagename,
  memoryreadcodepagetypeasstring,
} from 'zss/memory/codepageoperations'
import {
  memorycodepagetoprefix,
  memoryelementtodisplayprefix,
} from 'zss/memory/rendering'
import { memoryreadbooklist } from 'zss/memory/session'
import {
  BOARD_ELEMENT,
  BOOK,
  CODE_PAGE,
  CODE_PAGE_TYPE,
} from 'zss/memory/types'

export type MEMORY_OPEN_CODEPAGE_EDITOR_OPTS = {
  /** Board object id when editing object code on a board page. */
  objectid?: string
  /** Initial editor scroll line. */
  scrollto?: number
  /** Clear the gadget scroll after editor open (makeit create ordering). */
  clearscroll?: boolean
}

/**
 * Resolve a code page, seed modem text, and open the tape editor.
 * Same sequence as CLI `#pageopen` / inspect code — no nested `vmcli`.
 */
export function memoryopencodepageeditor(
  player: string,
  page: string,
  opts: MEMORY_OPEN_CODEPAGE_EDITOR_OPTS = {},
): boolean {
  let codepage: MAYBE<CODE_PAGE> = undefined
  let codepagebook: MAYBE<BOOK> = undefined
  const booklist = memoryreadbooklist()
  for (let i = 0; i < booklist.length; ++i) {
    codepagebook = booklist[i]
    codepage = memoryreadcodepage(codepagebook, page)
    if (ispresent(codepage)) {
      break
    }
  }

  if (!ispresent(codepage) || !ispresent(codepagebook)) {
    return false
  }

  const objectid = isstring(opts.objectid) ? opts.objectid : undefined
  const path = [codepage.id, objectid]
  let type = memoryreadcodepagetypeasstring(codepage)

  let element: MAYBE<BOARD_ELEMENT> = undefined
  if (ispresent(objectid) && type === 'board') {
    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(codepage)
    element = memoryreadelement(board, objectid, READ_LAYER.OBJECT)
    if (ispresent(element)) {
      type = 'object'
    }
  }

  const code = ispresent(element) ? (element.code ?? '') : codepage.code
  modemwriteinitstring(vmcodeaddress(codepagebook.id, path), code)

  const name = memoryreadcodepagename(codepage)
  const title = ispresent(element)
    ? `${memoryelementtodisplayprefix(element)}$ONCLEAR$GREEN ${element.name ?? element.kind ?? '??'} - ${codepagebook.name}`
    : `${memorycodepagetoprefix(codepage)}$ONCLEAR$GREEN ${name} - ${codepagebook.name}`
  const scrollline = isnumber(opts.scrollto) ? opts.scrollto : 0

  registereditoropen(
    SOFTWARE,
    player,
    codepagebook.id,
    path,
    type,
    title,
    scrollline,
  )

  if (opts.clearscroll) {
    vmclearscroll(SOFTWARE, player)
  }

  return true
}
