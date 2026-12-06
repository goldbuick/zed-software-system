import {
  memoryelementtologprefix,
  memoryelementtotickerprefix,
} from 'zss/memory/rendering'
import { BOARD_ELEMENT } from 'zss/memory/types'
import { COLOR } from 'zss/words/types'

const mockedmemoryreadflags = jest.fn()

jest.mock('zss/memory/session', () => ({
  ...jest.requireActual('zss/memory/session'),
  memoryreadmainbook: () => ({ id: 'main' }),
}))

jest.mock('zss/memory/bookoperations', () => ({
  ...jest.requireActual('zss/memory/bookoperations'),
  memoryreadflags: (...args: unknown[]) => mockedmemoryreadflags(...args),
}))

function baseelement(over: Partial<BOARD_ELEMENT> = {}): BOARD_ELEMENT {
  const element: BOARD_ELEMENT = {
    id: 'oid',
    kind: 'chest',
    name: 'logical',
    char: 2,
    color: COLOR.WHITE,
    bg: COLOR.BLACK,
    ...over,
  }
  Object.assign(element, {
    kinddata: {
      id: 'chest',
      name: 'chest',
    } as BOARD_ELEMENT,
  })
  return element
}

describe('memoryelementtotickerprefix', () => {
  beforeEach(() => {
    mockedmemoryreadflags.mockReturnValue({})
  })

  it('returns empty string for player without id', () => {
    const el = baseelement({ id: undefined, kind: 'player' })
    expect(memoryelementtotickerprefix(el)).toBe('')
  })

  it('still prefixes terrain without id (board-index tickers)', () => {
    const el = baseelement({
      id: undefined,
      kind: 'fake',
      name: 'fake',
      char: 178,
    })
    Object.assign(el, {
      kinddata: { id: 'fake', name: 'fake', char: 178 },
    })
    const prefix = memoryelementtotickerprefix(el)
    expect(prefix).toContain('$CYAN fake:$WHITE ')
    expect(prefix).toMatch(/\$\d+/)
  })

  it('uses element displayname when non-empty', () => {
    const el = baseelement({ displayname: 'Shown' })
    expect(memoryelementtotickerprefix(el)).toContain('$CYAN shown:$WHITE ')
  })

  it('falls back to kind displayname when element displayname unset', () => {
    const el = baseelement()
    Object.assign(el, {
      kinddata: { id: 'chest', name: 'chest', displayname: 'FromKind' },
    })
    expect(memoryelementtotickerprefix(el)).toContain('$CYAN fromkind:$WHITE ')
  })

  it('falls back to logical name when displayname unset', () => {
    const el = baseelement()
    expect(memoryelementtotickerprefix(el)).toContain('$CYAN logical:$WHITE ')
  })

  it('uses user flag for player like log prefix', () => {
    mockedmemoryreadflags.mockReturnValue({ user: 'Pat' })
    const el = baseelement({
      kind: 'player',
      displayname: 'ignored for player',
    })
    expect(memoryelementtotickerprefix(el)).toContain('$CYAN Pat:$WHITE ')
    expect(memoryelementtologprefix(el)).toEqual(
      memoryelementtotickerprefix(el),
    )
  })

  it('differs from log prefix when object has displayname', () => {
    const el = baseelement({ displayname: 'TickerOnly' })
    expect(memoryelementtotickerprefix(el)).toContain(
      '$CYAN tickeronly:$WHITE ',
    )
    expect(memoryelementtologprefix(el)).toContain('$CYAN logical:$WHITE ')
  })
})
