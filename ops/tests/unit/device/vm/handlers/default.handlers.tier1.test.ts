import type { DEVICE } from 'zss/device'
import type { MESSAGE } from 'zss/device/api'
import { handledefault } from 'zss/device/vm/handlers/default'
import { fetchrefscrolltext } from 'zss/feature/fetchrefscrolltext'
import { parsezipfilelist } from 'zss/feature/parse/file'
import { scrollwritemarkdownlines } from 'zss/feature/parse/markdownscroll'
import { scrollwritelines } from 'zss/gadget/data/scrollwritelines'
import { memoryadminmenu } from 'zss/memory/utilities'
import { romread } from 'zss/rom'
jest.mock('zss/memory/playerboard', () => ({
  memoryreadplayerboard: jest.fn(),
}))

jest.mock('zss/config', () => ({
  RUNTIME: {
    YIELD_AT_COUNT: 512,
    DRAW_CHAR_SCALE: 2,
    DRAW_CHAR_WIDTH: () => 8,
    DRAW_CHAR_HEIGHT: () => 16,
  },
  LANG_DEV: false,
  LANG_TYPES: false,
  DEBUG_SHOW_CODE: false,
  TRACE_CODE: '',
  DEBUG_LOG: false,
}))

jest.mock('zss/feature/parse/file', () => ({
  parsezipfilelist: jest.fn(() => Promise.resolve()),
}))

jest.mock('zss/feature/parse/markdownscroll', () => ({
  scrollwritemarkdownlines: jest.fn(),
}))

jest.mock('zss/gadget/data/scrollwritelines', () => ({
  scrollwritelines: jest.fn(),
  scrolllinkescapefrag: (s: string) => s.replaceAll(';', '$59'),
}))

jest.mock('zss/feature/fetchrefscrolltext', () => ({
  fetchrefscrolltext: jest.fn(() => ''),
}))

jest.mock('zss/gadget/data/api', () => ({
  gadgetstate: jest.fn(() => ({ scrollname: '', scroll: [] })),
  gadgethyperlink: jest.fn(),
  gadgetcheckqueue: jest.fn(() => []),
  registerhyperlinksharedbridge: jest.fn(),
}))

jest.mock('zss/device/api', () => ({
  registercopy: jest.fn(),
  apitoast: jest.fn(),
  vmcli: jest.fn(),
  vmloader: jest.fn(),
}))

jest.mock('zss/memory/utilities', () => ({
  memoryadminmenu: jest.fn(),
}))

jest.mock('zss/memory/session', () => ({
  memoryreadmainbook: jest.fn(),
  memoryreadoperator: jest.fn(() => ''),
  memoryreadroot: jest.fn(() => ({})),
}))

jest.mock('zss/memory/playermanagement', () => ({
  memoryreadbookplayerboards: jest.fn(() => []),
  memorymoveplayertoboard: jest.fn(),
}))

jest.mock('zss/memory/gamesend', () => ({
  memorysendtoboards: jest.fn(),
}))

jest.mock('zss/memory/runtime', () => ({
  memorymessagechip: jest.fn(),
}))

jest.mock('zss/memory/inspection', () => ({
  memoryinspectcommand: jest.fn(),
}))

jest.mock('zss/memory/inspectionbatch', () => ({
  memoryinspectbatchcommand: jest.fn(() => Promise.resolve()),
}))

jest.mock('zss/memory/inspectionfind', () => ({
  memoryfindany: jest.fn(() => Promise.resolve()),
}))

jest.mock('zss/memory/inspectionmakeit', () => ({
  memorymakeitcommand: jest.fn(),
}))

jest.mock('zss/memory/inspectionremix', () => ({
  memoryinspectremixcommand: jest.fn(() => Promise.resolve()),
}))

jest.mock('zss/rom', () => ({
  romread: jest.fn(() => undefined),
}))

jest.mock('zss/device/vm/handlers/bookmarkscroll', () => ({
  handlebookmarkscrollpanel: jest.fn(),
}))

jest.mock('zss/device/vm/handlers/editorbookmarkscroll', () => ({
  handleeditorbookmarkscrollpanel: jest.fn(),
}))

jest.mock('zss/device/vm/handlers/zzt', () => ({
  handlezztbridge: jest.fn(),
}))

jest.mock('zss/device/vm/state', () => ({
  lastinputtime: 0,
}))

describe('handledefault zipfilelist', () => {
  const vm = {} as DEVICE

  beforeEach(() => {
    jest.mocked(parsezipfilelist).mockClear()
  })

  it('invokes parsezipfilelist for zipfilelist:importfiles', async () => {
    const message: MESSAGE = {
      session: '',
      player: 'p1',
      id: 'id',
      sender: '',
      target: 'zipfilelist:importfiles',
      data: undefined,
    }
    handledefault(vm, message)
    await Promise.resolve()
    await Promise.resolve()
    expect(jest.mocked(parsezipfilelist)).toHaveBeenCalledWith('p1')
  })
})

describe('handledefault refscroll', () => {
  const vm = {} as DEVICE

  beforeEach(() => {
    jest.mocked(scrollwritelines).mockClear()
    jest.mocked(scrollwritemarkdownlines).mockClear()
    jest.mocked(fetchrefscrolltext).mockReset().mockReturnValue('')
    jest.mocked(romread).mockReset()
    jest.mocked(romread).mockReturnValue(undefined)
    jest.mocked(memoryadminmenu).mockClear()
  })

  it.each(['charscroll', 'colorscroll', 'bgscroll'] as const)(
    'refscroll:%s no longer opens a dedicated editor scroll',
    (name) => {
      handledefault(vm, {
        session: '',
        player: 'p1',
        id: 'id',
        sender: '',
        target: `refscroll:${name}`,
        data: undefined,
      })
      expect(scrollwritelines).not.toHaveBeenCalledWith(
        'p1',
        expect.stringMatching(/^(chars|colors|bgs)$/),
        expect.anything(),
        'refscroll',
      )
    },
  )

  it('refscroll:adminscroll opens admin menu', () => {
    handledefault(vm, {
      session: '',
      player: 'p1',
      id: 'id',
      sender: '',
      target: 'refscroll:adminscroll',
      data: undefined,
    })
    expect(memoryadminmenu).toHaveBeenCalledWith('p1', 0)
  })

  it('refscroll:notesscroll uses parsemarkdownforscroll when fetch returns content', async () => {
    jest
      .mocked(fetchrefscrolltext)
      .mockReturnValue('$ltgrey intro\n\n[Major](<notescalesmajor>)\n')
    handledefault(vm, {
      session: '',
      player: 'p1',
      id: 'id',
      sender: '',
      target: 'refscroll:notesscroll',
      data: undefined,
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(scrollwritelines).toHaveBeenCalledWith(
      'p1',
      '$7$7$7 please wait',
      'loading $7$7$7',
      'refscroll',
    )
    expect(scrollwritemarkdownlines).toHaveBeenCalledWith(
      'p1',
      expect.stringContaining('notescalesmajor'),
      'notesscroll',
    )
  })

  it('refscroll:notescalesmajor uses parsemarkdownforscroll when fetch returns content', async () => {
    jest
      .mocked(fetchrefscrolltext)
      .mockReturnValue(
        '!notescalesscroll hk b " B " next;$ltgreyBack\n!istargetless copyit #play cdefgab+c;$greenC major',
      )
    handledefault(vm, {
      session: '',
      player: 'p1',
      id: 'id',
      sender: '',
      target: 'refscroll:notescalesmajor',
      data: undefined,
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(scrollwritemarkdownlines).toHaveBeenCalledWith(
      'p1',
      expect.stringContaining('!istargetless copyit'),
      'notescalesmajor',
    )
  })
})
